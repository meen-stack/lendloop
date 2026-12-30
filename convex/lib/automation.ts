import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { publicName } from "./auth";

export type RequestEventType =
  | "request.created"
  | "request.approved"
  | "request.declined"
  | "request.cancelled"
  | "loan.returned";

const SUMMARY: Record<RequestEventType, string> = {
  "request.created": "Lender notified of the request",
  "request.approved": "Borrower told it was approved",
  "request.declined": "Borrower told it was declined",
  "request.cancelled": "Lender told it was cancelled",
  "loan.returned": "Borrower thanked for the return",
};

/**
 * Queue a signed webhook to n8n for a loan event, in the same transaction as
 * the status change. If the mutation rolls back, nothing is sent.
 *
 * The idempotency key is the loan plus the event type. Each transition can
 * only happen once per loan, so a retried mutation or a retried delivery maps
 * to the same row and n8n sees the same `eventId` every time.
 */
export async function queueRequestEvent(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  type: RequestEventType,
) {
  const key = `notify:${loan._id}:${type}`;
  const existing = await ctx.db
    .query("automationEvents")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (existing) return existing._id;

  const tool = await ctx.db.get("tools", loan.toolId);
  // Lenders hear about new and cancelled requests; borrowers hear the rest.
  const recipientId: Id<"users"> =
    type === "request.created" || type === "request.cancelled" ? loan.lenderId : loan.borrowerId;
  const otherId = recipientId === loan.lenderId ? loan.borrowerId : loan.lenderId;
  const [recipient, other] = await Promise.all([
    ctx.db.get("users", recipientId),
    ctx.db.get("users", otherId),
  ]);

  // Data minimisation: n8n gets exactly what a notification needs. No tool
  // description, no ids of other users, and only the recipient's own email.
  const body = JSON.stringify({
    eventId: key,
    type,
    occurredAt: new Date().toISOString(),
    loan: {
      id: loan._id,
      status: loan.status,
      startDate: loan.startDate,
      endDate: loan.endDate,
    },
    tool: { name: tool?.name ?? "A tool" },
    recipient: {
      firstName: publicName(recipient),
      email: recipient?.email ?? null,
    },
    counterpartFirstName: publicName(other),
  });

  const id = await ctx.db.insert("automationEvents", {
    key,
    kind: "request_notification",
    status: "queued",
    loanId: loan._id,
    body,
    attempts: 0,
    summary: SUMMARY[type],
    updatedAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.automation.deliver, { eventId: id });
  return id;
}
