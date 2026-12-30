import { defineApp } from "convex/server";
import { v } from "convex/values";

// Every secret lives in the deployment's environment, never in code.
// `npx convex env set NAME value` sets them. Optional ones let the app run
// before n8n is wired up: automation calls are then recorded as "skipped".
const app = defineApp({
  env: {
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    // Convex -> n8n: where request events are posted, and the key that signs them.
    N8N_REQUEST_WEBHOOK_URL: v.optional(v.string()),
    N8N_OUTBOUND_SECRET: v.optional(v.string()),
    // n8n -> Convex: the key n8n signs its calls with. Different from the one above,
    // so a leak in one direction does not let anyone forge the other.
    N8N_INBOUND_SECRET: v.optional(v.string()),
    // Comma separated, verified emails that become admins on first sign in.
    ADMIN_EMAILS: v.optional(v.string()),
  },
});

export default app;
