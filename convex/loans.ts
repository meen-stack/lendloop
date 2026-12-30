import { v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { fail, publicName, requireUser } from "./lib/auth";
import { assertDay, daysBetween, MAX_LOAN_DAYS, overlaps, todayUtc } from "./lib/dates";
import { queueRequestEvent } from "./lib/automation";

/**
 * Loan lifecycle:
 *   pending  -> approved | declined   (lender)
 *   pending  -> cancelled             (borrower)
 *   approved -> returned              (lender)
 * Each transition is checked here, in the mutation, against the caller's
 * own relationship to the loan.
 */

async function loadLoan(ctx: MutationCtx, loanId: Id<"loans">) {
  const loan = await ctx.db.get("loans", loanId);
  if (!loan) fail("NOT_FOUND", "That request no longer exists.");
  return loan;
}

async function approvedClash(ctx: MutationCtx, loan: Pick<Doc<"loans">, "toolId" | "startDate" | "endDate">, ignore?: Id<"loans">) {
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", loan.toolId).eq("status", "approved"))
    .take(50);
  return approved.find(
    (l) => l._id !== ignore && overlaps(l.startDate, l.endDate, loan.startDate, loan.endDate),
  );
}

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const viewer = await requireUser(ctx);
    assertDay(startDate, "Start date");
    assertDay(endDate, "End date");
    if (endDate < startDate) fail("BAD_DATE", "The return date is before the start date.");
    // One day of slack either side of UTC, so a borrower late in their day is not blocked.
    if (daysBetween(todayUtc(), startDate) < -1) fail("BAD_DATE", "Pick a start date from today on.");
    if (daysBetween(startDate, endDate) + 1 > MAX_LOAN_DAYS) {
      fail("BAD_DATE", `Loans can be up to ${MAX_LOAN_DAYS} days.`);
    }

    const tool = await ctx.db.get("tools", toolId);
    if (!tool || tool.removed) fail("NOT_FOUND", "That tool is no longer listed.");
    if (tool.ownerId === viewer._id) fail("FORBIDDEN", "You can't borrow your own tool.");

    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
      .take(100);
    if (pending.some((l) => l.borrowerId === viewer._id)) {
      fail("DUPLICATE", "You already have a request waiting on this tool.");
    }
    if (await approvedClash(ctx, { toolId, startDate, endDate })) {
      fail("CLASH", "Those dates are already booked.");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      lenderId: tool.ownerId,
      borrowerId: viewer._id,
      startDate,
      endDate,
      status: "pending",
    });
    const loan = (await ctx.db.get("loans", loanId))!;
    await queueRequestEvent(ctx, loan, "request.created");
    return loanId;
  },
});

export const decide = mutation({
  args: { loanId: v.id("loans"), decision: v.union(v.literal("approve"), v.literal("decline")) },
  handler: async (ctx, { loanId, decision }) => {
    const viewer = await requireUser(ctx);
    const loan = await loadLoan(ctx, loanId);
    if (loan.lenderId !== viewer._id) fail("FORBIDDEN", "Only the lender can answer this request.");
    if (loan.status !== "pending") fail("STALE", "This request has already been answered.");

    if (decision === "decline") {
      await ctx.db.patch("loans", loanId, { status: "declined", decidedAt: Date.now() });
      await queueRequestEvent(ctx, { ...loan, status: "declined" }, "request.declined");
      return;
    }

    const tool = await ctx.db.get("tools", loan.toolId);
    if (!tool || tool.removed) fail("NOT_FOUND", "That tool is no longer listed.");
    if (await approvedClash(ctx, loan, loanId)) fail("CLASH", "Those dates clash with a loan you already approved.");

    await ctx.db.patch("loans", loanId, { status: "approved", decidedAt: Date.now() });
    await queueRequestEvent(ctx, { ...loan, status: "approved" }, "request.approved");

    // Any other request for overlapping days can no longer happen.
    const others = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", loan.toolId).eq("status", "pending"))
      .take(100);
    for (const other of others) {
      if (other._id !== loanId && overlaps(other.startDate, other.endDate, loan.startDate, loan.endDate)) {
        await ctx.db.patch("loans", other._id, { status: "declined", decidedAt: Date.now() });
        await queueRequestEvent(ctx, { ...other, status: "declined" }, "request.declined");
      }
    }
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const viewer = await requireUser(ctx);
    const loan = await loadLoan(ctx, loanId);
    if (loan.borrowerId !== viewer._id) fail("FORBIDDEN", "Only the borrower can cancel this request.");
    if (loan.status !== "pending") fail("STALE", "Only waiting requests can be cancelled.");
    await ctx.db.patch("loans", loanId, { status: "cancelled", decidedAt: Date.now() });
    await queueRequestEvent(ctx, { ...loan, status: "cancelled" }, "request.cancelled");
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const viewer = await requireUser(ctx);
    const loan = await loadLoan(ctx, loanId);
    // The lender confirms the tool is back in their hands.
    if (loan.lenderId !== viewer._id) fail("FORBIDDEN", "Only the lender can mark this as returned.");
    if (loan.status !== "approved") fail("STALE", "Only active loans can be marked returned.");
    await ctx.db.patch("loans", loanId, { status: "returned", returnedAt: Date.now() });
    await queueRequestEvent(ctx, { ...loan, status: "returned" }, "loan.returned");
  },
});

/** Recent automation touchpoints for one loan, for the activity line on each card. */
export async function loanActivity(ctx: QueryCtx, loanId: Id<"loans">) {
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (q) => q.eq("loanId", loanId))
    .order("desc")
    .take(4);
  return events.map((e) => ({
    kind: e.kind,
    status: e.status,
    summary: e.summary,
    at: e.updatedAt,
  }));
}

async function shape(ctx: QueryCtx, loan: Doc<"loans">, viewerId: Id<"users">) {
  const [tool, lender, borrower, activity] = await Promise.all([
    ctx.db.get("tools", loan.toolId),
    ctx.db.get("users", loan.lenderId),
    ctx.db.get("users", loan.borrowerId),
    loanActivity(ctx, loan._id),
  ]);
  return {
    _id: loan._id,
    _creationTime: loan._creationTime,
    status: loan.status,
    startDate: loan.startDate,
    endDate: loan.endDate,
    returnedAt: loan.returnedAt,
    tool: { name: tool?.name ?? "Removed tool", category: tool?.category ?? "other" },
    lender: { firstName: publicName(lender), trusted: lender?.trustedLender ?? false },
    borrower: { firstName: publicName(borrower) },
    role: loan.lenderId === viewerId ? ("lender" as const) : ("borrower" as const),
    activity,
  };
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", viewer._id))
      .order("desc")
      .take(100);
    return await Promise.all(loans.map((l) => shape(ctx, l, viewer._id)));
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const viewer = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", viewer._id))
      .order("desc")
      .take(100);
    return await Promise.all(loans.map((l) => shape(ctx, l, viewer._id)));
  },
});
