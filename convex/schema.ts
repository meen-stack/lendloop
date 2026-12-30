import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  category,
  condition,
  eventKind,
  eventStatus,
  loanStatus,
  role,
} from "./lib/validators";

export default defineSchema({
  // One row per Clerk identity. Only what the app needs: a display name,
  // the email used for notifications, a role and the trusted badge.
  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.optional(v.string()),
    role,
    trustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category,
    condition,
    description: v.string(),
    // Removed tools are kept so loan history still makes sense.
    removed: v.boolean(),
    removedBy: v.optional(v.id("users")),
  })
    .index("by_removed_category", ["removed", "category"])
    .index("by_owner", ["ownerId", "removed"]),

  loans: defineTable({
    toolId: v.id("tools"),
    lenderId: v.id("users"),
    borrowerId: v.id("users"),
    // Calendar days as YYYY-MM-DD, inclusive.
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatus,
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_lender", ["lenderId"])
    .index("by_status_end", ["status", "endDate"]),

  // Every automation touchpoint: outgoing webhooks, reminders written back by
  // n8n, and failed workflow runs. `key` is the idempotency key, so retries
  // update one row instead of creating new ones.
  automationEvents: defineTable({
    key: v.string(),
    kind: eventKind,
    status: eventStatus,
    loanId: v.optional(v.id("loans")),
    // Signed body, kept only until it is delivered, then cleared.
    body: v.optional(v.string()),
    attempts: v.number(),
    summary: v.string(),
    lastError: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_key", ["key"])
    .index("by_loan", ["loanId"])
    .index("by_status", ["status"]),
});
