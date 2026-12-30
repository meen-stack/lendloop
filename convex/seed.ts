import { internalMutation } from "./_generated/server";

/**
 * Demo data so the board is not empty on first run:
 *   npx convex run seed:demo
 * Internal, so it can only be run from the CLI or dashboard.
 */
const TOOLS = [
  ["Cordless drill", "power_tools", "good", "18V with two batteries and a bit set."],
  ["Extension ladder", "ladders", "fair", "Reaches first floor gutters. Heavy, bring a friend."],
  ["Four person tent", "camping", "like_new", "Pitched twice. Pegs and footprint included."],
  ["Hedge trimmer", "garden", "good", "Electric, 50 cm blade."],
  ["Stand mixer", "kitchen", "well_loved", "Dough hook, whisk and paddle."],
  ["Pressure washer", "cleaning", "good", "Great for driveways and garden chairs."],
] as const;

export const demo = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", "demo|lender")).unique();
    const ownerId =
      existing?._id ??
      (await ctx.db.insert("users", { tokenIdentifier: "demo|lender", name: "Tola Demo", role: "user", trustedLender: true }));
    for (const [name, category, condition, description] of TOOLS) {
      await ctx.db.insert("tools", { ownerId, name, category, condition, description, removed: false });
    }
    return TOOLS.length;
  },
});
