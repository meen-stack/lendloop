import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { fail, publicName, requireAdmin } from "./lib/auth";
import { loanActivity } from "./loans";

export const allLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(200);
    return await Promise.all(
      loans.map(async (loan) => {
        const [tool, lender, borrower, activity] = await Promise.all([
          ctx.db.get("tools", loan.toolId),
          ctx.db.get("users", loan.lenderId),
          ctx.db.get("users", loan.borrowerId),
          loanActivity(ctx, loan._id),
        ]);
        return {
          _id: loan._id,
          status: loan.status,
          startDate: loan.startDate,
          endDate: loan.endDate,
          tool: { name: tool?.name ?? "Removed tool", removed: tool?.removed ?? true },
          lender: { firstName: publicName(lender) },
          borrower: { firstName: publicName(borrower) },
          activity,
        };
      }),
    );
  },
});

/** People who list tools, so an admin can vouch for them. */
export const lenders = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_removed_category", (q) => q.eq("removed", false))
      .take(500);
    const counts = new Map<string, number>();
    for (const t of tools) counts.set(t.ownerId, (counts.get(t.ownerId) ?? 0) + 1);
    const users = await Promise.all([...counts.keys()].map((id) => ctx.db.get("users", id as never)));
    return users
      .filter((u) => u !== null)
      .map((u) => ({
        _id: u._id,
        name: u.name,
        trustedLender: u.trustedLender,
        listings: counts.get(u._id) ?? 0,
      }))
      .sort((a, b) => b.listings - a.listings);
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    const user = await ctx.db.get("users", userId);
    if (!user) fail("NOT_FOUND", "No such user.");
    await ctx.db.patch("users", userId, { trustedLender: trusted });
  },
});

/** Failed or retrying automation, so nothing fails silently. */
export const automationHealth = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const [failed, retrying] = await Promise.all(
      (["failed", "retrying"] as const).map((status) =>
        ctx.db
          .query("automationEvents")
          .withIndex("by_status", (q) => q.eq("status", status))
          .order("desc")
          .take(20),
      ),
    );
    return [...failed, ...retrying]
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((e) => ({
        _id: e._id,
        kind: e.kind,
        status: e.status,
        summary: e.summary,
        lastError: e.lastError,
        attempts: e.attempts,
        at: e.updatedAt,
      }));
  },
});

/**
 * Promote someone from the command line:
 *   npx convex run admin:grantRole '{"email":"you@example.com","role":"admin"}'
 * Internal, so it can't be called from the browser.
 */
export const grantRole = internalMutation({
  args: { email: v.string(), role: v.union(v.literal("admin"), v.literal("user")) },
  handler: async (ctx, { email, role }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email.trim().toLowerCase()))
      .first();
    if (!user) fail("NOT_FOUND", "Sign in once with that email first.");
    await ctx.db.patch("users", user._id, { role });
    return user._id;
  },
});
