import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { fail, isAdmin, publicName, requireUser } from "./lib/auth";
import { assertDay } from "./lib/dates";
import { category, condition } from "./lib/validators";
import { queueRequestEvent } from "./lib/automation";

const PAGE = 200;

function clean(text: string, label: string, min: number, max: number) {
  const value = text.trim().replace(/\s+/g, " ");
  if (value.length < min || value.length > max) {
    fail("BAD_INPUT", `${label} should be ${min} to ${max} characters.`);
  }
  return value;
}

async function approvedLoans(ctx: QueryCtx, toolId: Id<"tools">) {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .take(20);
}

/**
 * `today` comes from the client because queries must stay deterministic.
 * It only changes how availability is labelled, never who can do what.
 */
function availability(loans: Doc<"loans">[], today: string) {
  const sorted = [...loans].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const current = sorted.find((l) => l.startDate <= today);
  if (current) {
    return { state: "on_loan" as const, until: current.endDate, overdue: current.endDate < today };
  }
  const next = sorted[0];
  if (next) return { state: "booked" as const, from: next.startDate, until: next.endDate };
  return { state: "available" as const };
}

/** Public page: name and category only. No owners, no descriptions, no ids. */
export const publicList = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    assertDay(today, "Today");
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_removed_category", (q) => q.eq("removed", false))
      .order("desc")
      .take(PAGE);
    const rows = await Promise.all(
      tools.map(async (t) => {
        const a = availability(await approvedLoans(ctx, t._id), today);
        return a.state === "on_loan" ? null : { name: t.name, category: t.category };
      }),
    );
    return rows.filter((r) => r !== null);
  },
});

export const browse = query({
  args: { today: v.string(), category: v.optional(category) },
  handler: async (ctx, args) => {
    const viewer = await requireUser(ctx);
    assertDay(args.today, "Today");
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_removed_category", (q) =>
        args.category ? q.eq("removed", false).eq("category", args.category) : q.eq("removed", false),
      )
      .order("desc")
      .take(PAGE);

    return await Promise.all(
      tools.map(async (t) => {
        const [owner, loans, mine] = await Promise.all([
          ctx.db.get("users", t.ownerId),
          approvedLoans(ctx, t._id),
          ctx.db
            .query("loans")
            .withIndex("by_tool_status", (q) => q.eq("toolId", t._id).eq("status", "pending"))
            .take(50),
        ]);
        return {
          _id: t._id,
          _creationTime: t._creationTime,
          name: t.name,
          category: t.category,
          condition: t.condition,
          description: t.description,
          isMine: t.ownerId === viewer._id,
          lender: { firstName: publicName(owner), trusted: owner?.trustedLender ?? false },
          availability: availability(loans, args.today),
          // Booked ranges let a borrower pick free dates without seeing who booked them.
          booked: loans
            .filter((l) => l.endDate >= args.today)
            .map((l) => ({ startDate: l.startDate, endDate: l.endDate })),
          iHaveAPendingRequest: mine.some((l) => l.borrowerId === viewer._id),
        };
      }),
    );
  },
});

export const mine = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const viewer = await requireUser(ctx);
    assertDay(today, "Today");
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", viewer._id).eq("removed", false))
      .order("desc")
      .take(PAGE);
    return await Promise.all(
      tools.map(async (t) => {
        const pending = await ctx.db
          .query("loans")
          .withIndex("by_tool_status", (q) => q.eq("toolId", t._id).eq("status", "pending"))
          .take(50);
        return {
          _id: t._id,
          name: t.name,
          category: t.category,
          condition: t.condition,
          description: t.description,
          availability: availability(await approvedLoans(ctx, t._id), today),
          pendingRequests: pending.length,
        };
      }),
    );
  },
});

const toolFields = {
  name: v.string(),
  category,
  condition,
  description: v.string(),
};

export const create = mutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const viewer = await requireUser(ctx);
    const recent = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", viewer._id).eq("removed", false))
      .take(51);
    if (recent.length > 50) fail("LIMIT", "You can list up to 50 tools.");
    return await ctx.db.insert("tools", {
      ownerId: viewer._id,
      name: clean(args.name, "Name", 2, 60),
      category: args.category,
      condition: args.condition,
      description: clean(args.description, "Description", 0, 280),
      removed: false,
    });
  },
});

async function loadTool(ctx: MutationCtx, toolId: Id<"tools">) {
  const tool = await ctx.db.get("tools", toolId);
  if (!tool || tool.removed) fail("NOT_FOUND", "That tool is no longer listed.");
  return tool;
}

/** Owners only. Admins moderate by removing, not by rewriting someone's listing. */
export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...args }) => {
    const viewer = await requireUser(ctx);
    const tool = await loadTool(ctx, toolId);
    if (tool.ownerId !== viewer._id) fail("FORBIDDEN", "You can only edit your own listings.");
    await ctx.db.patch("tools", toolId, {
      name: clean(args.name, "Name", 2, 60),
      category: args.category,
      condition: args.condition,
      description: clean(args.description, "Description", 0, 280),
    });
  },
});

/** Owners delete their own listings; admins can remove any listing. */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const viewer = await requireUser(ctx);
    const tool = await loadTool(ctx, toolId);
    const owner = tool.ownerId === viewer._id;
    if (!owner && !isAdmin(viewer)) fail("FORBIDDEN", "You can only delete your own listings.");

    const out = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
      .take(1);
    // An owner must close the loan first. An admin can still take the listing
    // down; the open loan stays so it can be marked returned.
    if (out.length && owner && !isAdmin(viewer)) {
      fail("ON_LOAN", "Mark the loan as returned before deleting this tool.");
    }

    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
      .take(100);
    for (const loan of pending) {
      await ctx.db.patch("loans", loan._id, { status: "declined", decidedAt: Date.now() });
      await queueRequestEvent(ctx, { ...loan, status: "declined" }, "request.declined");
    }
    await ctx.db.patch("tools", toolId, { removed: true, removedBy: viewer._id });
  },
});
