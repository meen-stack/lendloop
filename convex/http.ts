import { httpRouter } from "convex/server";
import { env, httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { SIGNATURE_HEADER, verify } from "./lib/hmac";
import { todayUtc } from "./lib/dates";

/**
 * Endpoints n8n calls. Every request must carry a valid HMAC signature made
 * with N8N_INBOUND_SECRET; anything else gets a bare 401 and no detail.
 */
const http = httpRouter();
const MAX_BODY = 16_384;

function json(status: number, data: unknown) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function authorise(request: Request, method: string, path: string) {
  const body = await request.text();
  if (body.length > MAX_BODY) return { error: json(413, { error: "too_large" }) };
  const result = await verify(
    env.N8N_INBOUND_SECRET,
    request.headers.get(SIGNATURE_HEADER),
    method,
    path,
    body,
  );
  if (!result.ok) {
    if (result.reason === "not_configured") return { error: json(503, { error: "not_configured" }) };
    console.warn(`Rejected ${method} ${path}: ${result.reason}`);
    return { error: json(401, { error: "unauthorised" }) };
  }
  return { body };
}

function parse<T>(body: string): T | null {
  try {
    return JSON.parse(body) as T;
  } catch {
    return null;
  }
}

const OVERDUE = "/automation/overdue-loans";
http.route({
  path: OVERDUE,
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const auth = await authorise(request, "GET", OVERDUE);
    if (auth.error) return auth.error;
    const today = todayUtc();
    const loans = await ctx.runQuery(internal.automation.overdueLoans, { today });
    return json(200, { today, loans });
  }),
});

const REMINDERS = "/automation/reminders";
http.route({
  path: REMINDERS,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authorise(request, "POST", REMINDERS);
    if (auth.error) return auth.error;
    const data = parse<{ reminderKey?: unknown; status?: unknown; error?: unknown }>(auth.body);
    if (
      !data ||
      typeof data.reminderKey !== "string" ||
      (data.status !== "sent" && data.status !== "failed")
    ) {
      return json(400, { error: "bad_request" });
    }
    const result = await ctx.runMutation(internal.automation.recordReminder, {
      reminderKey: data.reminderKey,
      status: data.status,
      error: typeof data.error === "string" ? data.error : undefined,
    });
    return json(result.ok ? 200 : 422, result);
  }),
});

const ERRORS = "/automation/workflow-errors";
http.route({
  path: ERRORS,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await authorise(request, "POST", ERRORS);
    if (auth.error) return auth.error;
    const data = parse<Record<string, unknown>>(auth.body);
    if (!data || typeof data.executionId !== "string" || typeof data.workflowName !== "string") {
      return json(400, { error: "bad_request" });
    }
    const result = await ctx.runMutation(internal.automation.recordWorkflowError, {
      executionId: data.executionId,
      workflowName: data.workflowName,
      nodeName: typeof data.nodeName === "string" ? data.nodeName : undefined,
      message: typeof data.message === "string" ? data.message : "Unknown error",
    });
    return json(200, result);
  }),
});

export default http;
