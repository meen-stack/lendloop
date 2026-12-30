import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "../_generated/api";
import { sign, verify } from "../lib/hmac";
import { setup, TODAY, day } from "../test.setup";

const OUT = "out-secret-for-tests";
const IN = "in-secret-for-tests";
const drill = { name: "Cordless drill", category: "power_tools", condition: "good", description: "" } as const;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("N8N_REQUEST_WEBHOOK_URL", "https://n8n.test/webhook/lendloop-request");
  vi.stubEnv("N8N_OUTBOUND_SECRET", OUT);
  vi.stubEnv("N8N_INBOUND_SECRET", IN);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function events(t: ReturnType<typeof setup>["t"]) {
  return await t.run((ctx) => ctx.db.query("automationEvents").collect());
}

describe("Convex -> n8n request webhook", () => {
  test("sends a signed, minimal payload once and clears it after delivery", async () => {
    const calls: { headers: Headers; body: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      calls.push({ headers: new Headers(init.headers), body: String(init.body) });
      return new Response("ok", { status: 200 });
    }));
    const { t, as } = setup();
    const ada = await as("Ada Lovelace", "ada@lendloop.test");
    const bo = await as("Bo Peep", "bo@lendloop.test");
    const toolId = await ada.mutation(api.tools.create, { ...drill, description: "Private note" });
    await bo.mutation(api.loans.request, { toolId, startDate: TODAY, endDate: day(2) });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(calls).toHaveLength(1);
    const payload = JSON.parse(calls[0].body);
    expect(payload).toMatchObject({
      type: "request.created",
      tool: { name: "Cordless drill" },
      recipient: { firstName: "Ada", email: "ada@lendloop.test" },
      counterpartFirstName: "Bo",
    });
    expect(calls[0].body).not.toContain("Private note");
    expect(calls[0].body).not.toContain("bo@lendloop.test");
    expect(calls[0].headers.get("Idempotency-Key")).toBe(payload.eventId);

    const check = await verify(OUT, calls[0].headers.get("X-LendLoop-Signature"), "POST", "/webhook/lendloop-request", calls[0].body);
    expect(check).toEqual({ ok: true });

    const [event] = await events(t);
    expect(event).toMatchObject({ status: "delivered", attempts: 1 });
    expect(event.body).toBeUndefined();
  });

  test("retries with backoff, then marks the event failed so it is visible", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 502 })));
    const { t, as } = setup();
    const ada = await as("Ada", "ada@lendloop.test");
    const bo = await as("Bo", "bo@lendloop.test");
    const admin = await as("Root", "root@lendloop.test");
    await t.run(async (ctx) => ctx.db.patch("users", admin.id, { role: "admin" }));
    const toolId = await ada.mutation(api.tools.create, drill);
    await bo.mutation(api.loans.request, { toolId, startDate: TODAY, endDate: day(2) });
    await t.finishAllScheduledFunctions(vi.runAllTimers);

    expect(fetch).toHaveBeenCalledTimes(5);
    const [event] = await events(t);
    expect(event).toMatchObject({ status: "failed", attempts: 5, lastError: "n8n answered 502" });
    expect(await admin.query(api.admin.automationHealth, {})).toHaveLength(1);
    const [mine] = await bo.query(api.loans.myRequests, {});
    expect(mine.activity[0]).toMatchObject({ status: "failed" });
  });

  test("is skipped, not lost, when n8n is not configured", async () => {
    vi.stubEnv("N8N_REQUEST_WEBHOOK_URL", "");
    vi.stubGlobal("fetch", vi.fn());
    const { t, as } = setup();
    const ada = await as("Ada", "ada@lendloop.test");
    const bo = await as("Bo", "bo@lendloop.test");
    const toolId = await ada.mutation(api.tools.create, drill);
    await bo.mutation(api.loans.request, { toolId, startDate: TODAY, endDate: day(2) });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(fetch).not.toHaveBeenCalled();
    expect((await events(t))[0].status).toBe("skipped");
  });
});

describe("n8n -> Convex endpoints", () => {
  async function signed(path: string, method: "GET" | "POST", body = "", secret = IN, now = Date.now()) {
    return {
      method,
      headers: { "X-LendLoop-Signature": await sign(secret, method, path, body, now), "Content-Type": "application/json" },
      ...(method === "POST" ? { body } : {}),
    };
  }

  async function overdueLoan() {
    vi.stubEnv("N8N_REQUEST_WEBHOOK_URL", "");
    const ctx = setup();
    const ada = await ctx.as("Ada", "ada@lendloop.test");
    const bo = await ctx.as("Bo Peep", "bo@lendloop.test");
    const toolId = await ada.mutation(api.tools.create, drill);
    const loanId = await bo.mutation(api.loans.request, { toolId, startDate: TODAY, endDate: day(1) });
    await ada.mutation(api.loans.decide, { loanId, decision: "approve" });
    // Move the loan into the past so it is overdue.
    await ctx.t.run((c) => c.db.patch("loans", loanId, { startDate: day(-6), endDate: day(-3) }));
    return { ...ctx, loanId };
  }

  test("rejects unsigned, tampered, wrong key and stale requests", async () => {
    const { t } = await overdueLoan();
    const path = "/automation/overdue-loans";
    expect((await t.fetch(path, { method: "GET" })).status).toBe(401);
    expect((await t.fetch(path, await signed(path, "GET", "", "wrong-key"))).status).toBe(401);
    expect((await t.fetch(path, await signed(path, "GET", "", IN, Date.now() - 10 * 60_000))).status).toBe(401);
    // A signature for one endpoint can't be replayed on another.
    expect((await t.fetch(path, await signed("/automation/reminders", "GET"))).status).toBe(401);

    const body = JSON.stringify({ reminderKey: "remind:x:2027-01-01", status: "sent" });
    const req = await signed("/automation/reminders", "POST", body);
    expect((await t.fetch("/automation/reminders", { ...req, body: body.replace("sent", "failed") })).status).toBe(401);
  });

  test("lists overdue loans, and reminder write-backs are idempotent", async () => {
    const { t, loanId, as } = await overdueLoan();
    const path = "/automation/overdue-loans";
    const res = await t.fetch(path, await signed(path, "GET"));
    expect(res.status).toBe(200);
    const { loans } = await res.json();
    expect(loans).toEqual([
      {
        reminderKey: `remind:${loanId}:${TODAY}`,
        loanId,
        toolName: "Cordless drill",
        endDate: day(-3),
        daysOverdue: 3,
        borrower: { firstName: "Bo", email: "bo@lendloop.test" },
      },
    ]);

    const body = JSON.stringify({ reminderKey: loans[0].reminderKey, status: "sent" });
    for (let i = 0; i < 3; i++) {
      const r = await t.fetch("/automation/reminders", await signed("/automation/reminders", "POST", body));
      expect(r.status).toBe(200);
      expect((await r.json()).duplicate).toBe(i > 0);
    }
    const reminders = (await events(t)).filter((e) => e.kind === "overdue_reminder");
    expect(reminders).toHaveLength(1);

    // Already reminded today, so the next run skips it.
    const again = await (await t.fetch(path, await signed(path, "GET"))).json();
    expect(again.loans).toEqual([]);

    const bo = await as("Bo Peep", "bo@lendloop.test");
    const [loan] = await bo.query(api.loans.myRequests, {});
    expect(loan.activity[0]).toMatchObject({ kind: "overdue_reminder", status: "sent" });
  });

  test("records each failed n8n execution once", async () => {
    const { t } = setup();
    const path = "/automation/workflow-errors";
    const body = JSON.stringify({ executionId: "991", workflowName: "LendLoop overdue reminders", nodeName: "Fetch overdue loans", message: "timeout" });
    for (let i = 0; i < 2; i++) {
      expect((await t.fetch(path, await signed(path, "POST", body))).status).toBe(200);
    }
    const errors = (await events(t)).filter((e) => e.kind === "workflow_error");
    expect(errors).toHaveLength(1);
    expect(errors[0].summary).toBe("LendLoop overdue reminders failed at Fetch overdue loans");
  });

  test("fails closed when the inbound secret is missing", async () => {
    vi.stubEnv("N8N_INBOUND_SECRET", "");
    const { t } = setup();
    const res = await t.fetch("/automation/overdue-loans", await signed("/automation/overdue-loans", "GET"));
    expect(res.status).toBe(503);
  });
});
