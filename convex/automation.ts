import { v } from "convex/values";
import { env, internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { publicName } from "./lib/auth";
import { SIGNATURE_HEADER, sign } from "./lib/hmac";

/** Backoff for webhook delivery: 10s, 1m, 5m, 30m, then give up and show it. */
const BACKOFF_MS = [10_000, 60_000, 300_000, 1_800_000];
const MAX_ATTEMPTS = BACKOFF_MS.length + 1;

export const getEvent = internalQuery({
  args: { eventId: v.id("automationEvents") },
  handler: (ctx, { eventId }) => ctx.db.get("automationEvents", eventId),
});

export const settle = internalMutation({
  args: {
    eventId: v.id("automationEvents"),
    outcome: v.union(v.literal("delivered"), v.literal("skipped"), v.literal("error")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { eventId, outcome, error }) => {
    const event = await ctx.db.get("automationEvents", eventId);
    if (!event || event.status === "delivered") return;
    const attempts = event.attempts + 1;
    const now = Date.now();

    if (outcome !== "error") {
      // Delivered or deliberately skipped: drop the stored body, it has done its job.
      await ctx.db.patch("automationEvents", eventId, {
        status: outcome,
        attempts,
        body: undefined,
        lastError: outcome === "skipped" ? error : undefined,
        updatedAt: now,
      });
      return;
    }

    if (attempts >= MAX_ATTEMPTS) {
      await ctx.db.patch("automationEvents", eventId, {
        status: "failed",
        attempts,
        body: undefined,
        lastError: error?.slice(0, 300),
        updatedAt: now,
      });
      return;
    }
    await ctx.db.patch("automationEvents", eventId, {
      status: "retrying",
      attempts,
      lastError: error?.slice(0, 300),
      updatedAt: now,
    });
    await ctx.scheduler.runAfter(BACKOFF_MS[attempts - 1], internal.automation.deliver, { eventId });
  },
});

/** Posts one signed event to the n8n request webhook. Safe to run twice. */
export const deliver = internalAction({
  args: { eventId: v.id("automationEvents") },
  handler: async (ctx, { eventId }) => {
    const event = await ctx.runQuery(internal.automation.getEvent, { eventId });
    if (!event || !event.body || event.status === "delivered" || event.status === "failed") return;

    const url = env.N8N_REQUEST_WEBHOOK_URL;
    const secret = env.N8N_OUTBOUND_SECRET;
    if (!url || !secret) {
      await ctx.runMutation(internal.automation.settle, {
        eventId,
        outcome: "skipped",
        error: "n8n is not configured on this deployment",
      });
      return;
    }

    let error: string | undefined;
    try {
      const path = new URL(url).pathname;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [SIGNATURE_HEADER]: await sign(secret, "POST", path, event.body),
          "Idempotency-Key": event.key,
        },
        body: event.body,
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) error = `n8n answered ${res.status}`;
    } catch (e) {
      error = e instanceof Error ? e.message : "network error";
    }
    await ctx.runMutation(internal.automation.settle, {
      eventId,
      outcome: error ? "error" : "delivered",
      error,
    });
  },
});

// ---------- Called by the n8n -> Convex HTTP endpoints (see http.ts) ----------

export const reminderKey = (loanId: string, day: string) => `remind:${loanId}:${day}`;

/** Approved loans past their return date that have not had today's reminder. */
export const overdueLoans = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", today))
      .take(100);
    const rows = await Promise.all(
      loans.map(async (loan) => {
        const key = reminderKey(loan._id, today);
        const done = await ctx.db
          .query("automationEvents")
          .withIndex("by_key", (q) => q.eq("key", key))
          .unique();
        if (done?.status === "sent") return null;
        const [tool, borrower] = await Promise.all([
          ctx.db.get("tools", loan.toolId),
          ctx.db.get("users", loan.borrowerId),
        ]);
        const daysOverdue = Math.round(
          (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${loan.endDate}T00:00:00Z`)) / 86_400_000,
        );
        // Only what the reminder needs.
        return {
          reminderKey: key,
          loanId: loan._id,
          toolName: tool?.name ?? "the tool",
          endDate: loan.endDate,
          daysOverdue,
          borrower: { firstName: publicName(borrower), email: borrower?.email ?? null },
        };
      }),
    );
    return rows.filter((r) => r !== null);
  },
});

/** Idempotent: the same reminderKey always lands on the same row. */
export const recordReminder = internalMutation({
  args: {
    reminderKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { reminderKey: key, status, error }) => {
    const match = /^remind:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(key);
    if (!match) return { ok: false as const, reason: "bad_key" };
    const loanId = ctx.db.normalizeId("loans", match[1]);
    if (!loanId || !(await ctx.db.get("loans", loanId))) {
      return { ok: false as const, reason: "unknown_loan" };
    }
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    const now = Date.now();
    const summary = status === "sent" ? "Overdue reminder sent" : "Overdue reminder failed";

    if (existing) {
      // A retry after success changes nothing.
      if (existing.status === "sent") return { ok: true as const, duplicate: true };
      await ctx.db.patch("automationEvents", existing._id, {
        status,
        summary,
        attempts: existing.attempts + 1,
        lastError: error?.slice(0, 300),
        updatedAt: now,
      });
      return { ok: true as const, duplicate: false };
    }
    await ctx.db.insert("automationEvents", {
      key,
      kind: "overdue_reminder",
      status,
      loanId,
      attempts: 1,
      summary,
      lastError: error?.slice(0, 300),
      updatedAt: now,
    });
    return { ok: true as const, duplicate: false };
  },
});

/** Written by the n8n error workflow, once per failed execution. */
export const recordWorkflowError = internalMutation({
  args: {
    executionId: v.string(),
    workflowName: v.string(),
    nodeName: v.optional(v.string()),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const key = `n8n-error:${args.executionId}`;
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();
    if (existing) return { ok: true as const, duplicate: true };
    await ctx.db.insert("automationEvents", {
      key,
      kind: "workflow_error",
      status: "failed",
      attempts: 1,
      summary: `${args.workflowName.slice(0, 80)} failed${args.nodeName ? ` at ${args.nodeName.slice(0, 60)}` : ""}`,
      lastError: args.message.slice(0, 300),
      updatedAt: Date.now(),
    });
    return { ok: true as const, duplicate: false };
  },
});
