import { ConvexError } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

/**
 * Every access check in LendLoop goes through these helpers. The client never
 * sends a user id or a role: both come from the verified Clerk token and the
 * users table, so hiding a button in the UI is never the only guard.
 */

export function fail(code: string, message: string): never {
  throw new ConvexError({ code, message });
}

export async function getViewer(ctx: QueryCtx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export async function requireUser(ctx: QueryCtx): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) fail("UNAUTHENTICATED", "Sign in to continue.");
  const user = await getViewer(ctx);
  // The client calls users.sync right after sign in; until then there is no row.
  if (!user) fail("NOT_SYNCED", "Your account is still being set up. Try again.");
  return user;
}

export async function requireAdmin(ctx: QueryCtx): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  if (user.role !== "admin") fail("FORBIDDEN", "Admins only.");
  return user;
}

export function isAdmin(user: Doc<"users">) {
  return user.role === "admin";
}

/** First name only: other people never see a full name or an email. */
export function publicName(user: Doc<"users"> | null) {
  if (!user) return "A neighbour";
  return user.name.trim().split(/\s+/)[0] || "A neighbour";
}

export type Ctx = QueryCtx | MutationCtx;
