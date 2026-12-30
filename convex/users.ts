import { mutation, query, env } from "./_generated/server";
import { getViewer } from "./lib/auth";

/** Called by the client after Clerk sign in. Creates or refreshes the user row. */
export const sync = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;

    const name = (identity.name ?? identity.givenName ?? "Neighbour").slice(0, 80);
    const email = identity.email?.toLowerCase();
    const adminEmails = (env.ADMIN_EMAILS ?? "")
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    // Only a verified email can grant admin, so nobody can sign up with an
    // admin's address and inherit the role.
    const bootstrapAdmin = !!email && identity.emailVerified === true && adminEmails.includes(email);

    const existing = await getViewer(ctx);
    if (existing) {
      const patch: Partial<typeof existing> = {};
      if (existing.name !== name) patch.name = name;
      if (existing.email !== email) patch.email = email;
      if (bootstrapAdmin && existing.role !== "admin") patch.role = "admin";
      if (Object.keys(patch).length) await ctx.db.patch("users", existing._id, patch);
      return existing._id;
    }
    return await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      name,
      email,
      role: bootstrapAdmin ? "admin" : "user",
      trustedLender: false,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await getViewer(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      name: user.name,
      role: user.role,
      trustedLender: user.trustedLender,
    };
  },
});
