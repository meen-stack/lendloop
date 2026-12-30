# LendLoop

**Borrow what you need. Lend what you don't.**

A neighbourhood tool lending board. Neighbours list tools, ask to borrow them for a few days, and n8n handles the notifications and the overdue reminders.

![LendLoop home](docs/home.png)

| The board | Requests, with automation activity |
| --- | --- |
| ![Board](docs/board.png) | ![Requests in night mode](docs/requests-night.png) |

**Stack:** Next.js 16 (App Router) · TypeScript · Clerk · Convex · n8n

---

## Contents

1. [What it does](#what-it-does)
2. [Run it locally](#run-it-locally)
3. [Environment variables](#environment-variables)
4. [Architecture](#architecture)
5. [Roles and access control](#roles-and-access-control)
6. [Automation with n8n](#automation-with-n8n)
7. [Security and data minimisation](#security-and-data-minimisation)
8. [Tests](#tests)
9. [What I would change for production](#what-i-would-change-for-production)

---

## What it does

**Public page** (`/`)
- The LendLoop name, tagline and a ring of what is on the shelf today.
- A read only list of tools that are free today: name and category only. No owners, no descriptions, no ids.
- "Sign in to lend or borrow", wired to Clerk.

**Signed in** (`/board`)
- **All tools:** every listing with its availability (available, booked, out until a date, overdue), filterable by category, with a "free right now" switch.
- **Borrow:** pick a date range of up to 30 days. Dates that clash with an approved loan are refused.
- **My listings:** list, edit and delete your own tools.
- **My requests:** what you asked for, its status, and a cancel button while it is waiting.
- **Incoming:** approve or decline requests for your tools, and mark loans as returned. Approving one request declines any other request for overlapping days.
- **Activity on every loan:** a quiet line under each request such as "Lender notified of the request · 4 min ago" or "Overdue reminder sent · yesterday" (the bonus in the brief).
- **Admin** (`/board/admin`): every loan, every listing with a remove button, a Trusted Lender switch per lender, and a panel of failed or retrying automation.
- Day and night modes.

---

## Run it locally

You need Node 20 or newer, Docker (for n8n), a free Clerk account and a free Convex account.

### 1. App and Convex

```bash
npm install
npx convex dev          # creates a deployment, writes .env.local, keeps functions in sync
```

Leave `npx convex dev` running in its own terminal.

### 2. Clerk

1. Create an application at [dashboard.clerk.com](https://dashboard.clerk.com).
2. Activate the [Convex integration](https://dashboard.clerk.com/apps/setup/convex) and copy the **Frontend API URL**.
3. Tell Convex about it:

   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-app.clerk.accounts.dev
   ```

4. Copy the publishable and secret keys into `.env.local` (see `.env.example`).

### 3. Start the app

```bash
npm run dev             # http://localhost:3000
npm run seed            # optional: six demo tools so the board is not empty
```

### 4. Become an admin

Either list your email before your first sign in:

```bash
npx convex env set ADMIN_EMAILS you@example.com
```

or promote an existing account from the CLI:

```bash
npx convex run admin:grantRole '{"email":"you@example.com","role":"admin"}'
```

Only a **verified** email in `ADMIN_EMAILS` grants the role, so nobody can sign up with an admin's address and inherit it.

### 5. n8n

```bash
cp .env.n8n.example .env.n8n        # fill in the values, see below
docker compose up -d                # n8n on http://localhost:5678
npm run n8n:import                  # imports and publishes the three workflows
```

Open n8n once to create the owner account. Convex runs in the cloud, so it needs a public URL to reach your local n8n. Any tunnel works, for example:

```bash
cloudflared tunnel --url http://localhost:5678
```

Put the tunnel URL in `N8N_WEBHOOK_URL` and `WEBHOOK_URL` in `.env.n8n`, then point Convex at the webhook and share the two secrets:

```bash
OUT=$(openssl rand -hex 32); IN=$(openssl rand -hex 32)
npx convex env set N8N_REQUEST_WEBHOOK_URL https://your-tunnel.example.com/webhook/lendloop-request
npx convex env set N8N_OUTBOUND_SECRET "$OUT"
npx convex env set N8N_INBOUND_SECRET "$IN"
echo "LENDLOOP_OUTBOUND_SECRET=$OUT" >> .env.n8n
echo "LENDLOOP_INBOUND_SECRET=$IN" >> .env.n8n
docker compose up -d --force-recreate
```

Without n8n the app still works. Notifications are recorded as "skipped", so nothing is lost silently.

To try the daily reminder without waiting for 08:00, open **LendLoop · Daily overdue reminders** in n8n and press **Run now (testing)**.

### 6. Deploy to Vercel

`vercel.json` builds with `npx convex deploy --cmd 'npm run build'`, which pushes the Convex functions and passes the deployment URL to the Next.js build.

1. In the Convex dashboard, open the production deployment, set `CLERK_JWT_ISSUER_DOMAIN` (and `ADMIN_EMAILS` if you like) under **Settings → Environment Variables**, and generate a **production deploy key**.
2. Import the repo on Vercel and add three environment variables: `CONVEX_DEPLOY_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
3. Deploy. Run `seed:demo` from the Convex dashboard's **Functions** page if you want demo tools.

---

## Environment variables

Nothing secret is in the code or in the exported workflows.

**Next.js** (`.env.local`)

| Name | Purpose |
| --- | --- |
| `NEXT_PUBLIC_CONVEX_URL` | Convex client URL (written by `npx convex dev`) |
| `CONVEX_DEPLOYMENT` | Which deployment the CLI talks to (written by `npx convex dev`) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Clerk publishable key |
| `CLERK_SECRET_KEY` | Clerk secret key, server only |

**Convex deployment** (`npx convex env set`, declared in `convex/convex.config.ts`)

| Name | Purpose |
| --- | --- |
| `CLERK_JWT_ISSUER_DOMAIN` | Clerk Frontend API URL, used to verify tokens |
| `N8N_REQUEST_WEBHOOK_URL` | Production URL of the request notification webhook |
| `N8N_OUTBOUND_SECRET` | Key Convex signs webhooks with |
| `N8N_INBOUND_SECRET` | Key Convex checks n8n's calls against |
| `ADMIN_EMAILS` | Optional. Comma separated verified emails that become admins |

**n8n** (`.env.n8n`, or **Variables** on n8n Cloud)

| Name | Purpose |
| --- | --- |
| `LENDLOOP_OUTBOUND_SECRET` | Same value as `N8N_OUTBOUND_SECRET` |
| `LENDLOOP_INBOUND_SECRET` | Same value as `N8N_INBOUND_SECRET` |
| `LENDLOOP_CONVEX_SITE_URL` | `https://<deployment>.convex.site` |
| `N8N_WEBHOOK_URL`, `WEBHOOK_URL` | Public base URL of n8n |
| `N8N_ENCRYPTION_KEY` | Encrypts n8n's stored credentials |

There are two secrets, one per direction, so a leak on one side can't be used to forge calls the other way.

---

## Architecture

```
          Browser (Next.js, App Router)
             │  Clerk session
             │  Convex client over WebSocket, Clerk JWT attached
             ▼
   ┌──────────────────────── Convex ─────────────────────────┐
   │ queries / mutations                                     │
   │   tools.ts   loans.ts   admin.ts   users.ts             │
   │   every call: identity from the JWT → role and          │
   │   ownership checks in lib/auth.ts → read or write       │
   │                                                         │
   │ status change ──► automationEvents row (same txn)       │
   │                   └─ scheduler ─► automation.deliver ───┼──► POST signed webhook
   │                                    retries 10s → 30m    │     n8n "Request notifications"
   │                                                         │
   │ http.ts (HMAC verified)                                 │
   │   GET  /automation/overdue-loans   ◄────────────────────┼─── n8n "Daily overdue reminders"
   │   POST /automation/reminders       ◄────────────────────┼─── (writes reminder status back)
   │   POST /automation/workflow-errors ◄────────────────────┼─── n8n "Error handler"
   └─────────────────────────────────────────────────────────┘
```

```
convex/
  schema.ts          users, tools, loans, automationEvents
  lib/auth.ts        getViewer, requireUser, requireAdmin, publicName
  lib/hmac.ts        sign and verify, shared by both directions
  lib/automation.ts  queueRequestEvent: builds the minimal payload
  tools.ts loans.ts admin.ts users.ts
  automation.ts      delivery with backoff, internal functions behind the endpoints
  http.ts            the three signed endpoints
  tests/             access rule and automation tests
n8n/workflows/       exported workflow JSON, no credentials or secrets
src/app/             the public page and /board
```

**Data model**

- `users`: Clerk token identifier, display name, email, `role` (`admin` or `user`), `trustedLender`.
- `tools`: owner, name, category, condition, description, `removed` (a soft delete keeps loan history intact).
- `loans`: tool, lender, borrower, `startDate` and `endDate` as calendar days, `status`.
- `automationEvents`: one row per automation touchpoint, keyed by an idempotency `key`.

**Loan lifecycle**

```
pending ──approve──► approved ──mark returned──► returned
   │  └──decline──► declined
   └──cancel (borrower)──► cancelled
```

Availability comes from approved loans: out if one has started, booked if one is coming up, otherwise available. An approved loan past its end date is overdue.

---

## Roles and access control

The rules live in the Convex functions, not in the UI. Hiding a button is a convenience; the server refuses the call either way.

- The client never sends a user id or a role. `lib/auth.ts` reads the identity from the verified Clerk JWT and looks up the user row, so a forged id means nothing.
- Each mutation checks the caller's relationship to the record it touches:

| Action | Who | Enforced in |
| --- | --- | --- |
| List a tool | any signed in user | `tools.create` |
| Edit a listing | the owner only, not even admins | `tools.update` |
| Delete a listing | the owner, or any admin | `tools.remove` |
| Request to borrow | anyone but the owner | `loans.request` |
| Approve or decline | the lender on that loan | `loans.decide` |
| Cancel | the borrower on that loan, while pending | `loans.cancel` |
| Mark returned | the lender on that loan | `loans.markReturned` |
| See every loan, set Trusted Lender, see failed automation | admins | `admin.*` through `requireAdmin` |
| Grant a role | CLI only (internal function) | `admin.grantRole` |

- Status transitions are checked too: nobody can approve something already answered or return something never lent.
- Admins moderate by removing a listing, not by rewriting someone else's words.
- `/board` is also protected by Clerk in `src/proxy.ts`, which only saves signed out visitors a page of empty states.

`convex/tests/access.test.ts` calls each of these as the wrong person and expects a refusal.

---

## Automation with n8n

Three workflows live in `n8n/workflows/`. They were imported into n8n 2.50 and run end to end against a stand in for the Convex endpoints that uses the same verification code as `convex/lib/hmac.ts`.

### 1. Request notifications (`request-notifications.json`)

```
Webhook (raw body) → Verify signature → valid? ──no──► 401
                                          │
                                         yes
                                          ▼
                       Seen before? ──yes──► 200 duplicate
                                          │
                                          no
                                          ▼
                       Write message → Notify (mock log, 3 tries) → Remember event → 200
```

- Convex queues the event in the **same transaction** as the status change. If the mutation fails, nothing is sent; if it commits, the event is stored and delivered by a scheduled action.
- Delivery retries with backoff (10 s, 1 min, 5 min, 30 min). After the last try the event is marked **failed** and shows on the loan and in the admin panel.
- The event id is `notify:<loanId>:<type>`. Each transition happens once per loan, so retries always carry the same id. n8n remembers an id only **after** the notification went out, so a failed send can still be retried and a finished one is never sent twice.
- The notification is a logged mock, as the brief allows. Swapping in an email, Slack or Discord node means replacing one node and passing `eventId` as its idempotency key.

### 2. Daily overdue reminders (`overdue-reminders.json`)

```
08:00 UTC daily ──┐
Run now (testing) ┴► Sign request → GET /automation/overdue-loans (3 tries)
                     → one item per loan → Send reminder (mock log)
                     → Sign write back → POST /automation/reminders (3 tries)
```

- The endpoint returns only approved loans past their end date that have not had today's reminder.
- Each loan carries a `reminderKey` of `remind:<loanId>:<YYYY-MM-DD>`. Convex upserts on that key, so a retried write back, or the whole workflow running twice in a day, never creates a second reminder.
- A reminder that can't be sent (for example, no email on file) is written back as **failed** instead of stopping the batch.

### 3. Error handler (`error-handler.json`)

Both workflows name it as their error workflow. When a run fails after its retries, it signs a short report (workflow, node, message, execution id) and posts it to `/automation/workflow-errors`, where it is stored once per execution and shown in the admin panel. Failed executions are also kept in n8n for a week.

### Signing, both directions

```
X-LendLoop-Signature: t=<unix seconds>,v1=<hex HMAC SHA256>
signed string:        <t>.<METHOD> <path>.<raw body>
```

- The method and path are part of the signed string, so a signature for one endpoint can't be replayed on another.
- Requests older than five minutes are refused, and the comparison runs in constant time.
- n8n verifies over the **raw bytes** of the request (the webhook's raw body option), not a parsed and rewritten copy.
- Convex answers anything unsigned, stale, tampered or signed with the wrong key with a bare 401, and fails closed with a 503 if its secret is not configured.

---

## Security and data minimisation

**Secrets**
- Only in environment variables: the Convex deployment, `.env.local` and `.env.n8n` (or n8n Variables on Cloud). Every `.env*` file is ignored by git; only the examples are committed.
- The exported workflows contain no credentials, keys or URLs. The Code nodes read secrets at run time.
- A separate key for each direction, and `N8N_ENCRYPTION_KEY` for n8n's own store.

**Access**
- Identity comes from verified JWTs only, roles are stored server side, and every function checks ownership.
- Admin bootstrap needs a verified email. Any other role change is CLI only.
- Input is validated and capped on the server: names, descriptions, dates, loan length and listing count.
- Basic security headers on every page (`nosniff`, frame denial, referrer policy, permissions policy).

**Data minimisation**
- The public list returns name and category only.
- Other members only ever see a **first name**. Emails never reach the browser for anyone, admins included.
- The webhook payload carries exactly what a message needs: event type, loan dates and status, tool name, the recipient's first name and own email, and the other person's first name. No descriptions, no one else's email, no user ids.
- The signed body Convex keeps for retries is deleted as soon as it is delivered or given up on.
- n8n keeps no data from successful runs (`saveDataSuccessExecution: none`). Failed runs are kept for a week for debugging, then pruned. The mock notifier logs a masked address (`a***@example.com`).
- The overdue endpoint returns the borrower's first name and email and nothing else about them.

---

## Tests

```bash
npm test            # 17 tests; Convex functions run in convex-test
npm run typecheck
npm run lint
```

- `convex/tests/access.test.ts`: the public list shape, every role rule above, loan transitions, clash handling, date validation, and admin bootstrap with an unverified email.
- `convex/tests/automation.test.ts`: the webhook is signed, minimal and cleared after delivery; retries end as **failed** and visible; events are **skipped** when n8n is off; the HTTP endpoints refuse unsigned, tampered, wrong key, stale and cross endpoint signatures; reminder write backs are idempotent; workflow errors are stored once.

---

## What I would change for production

- **Real delivery.** Replace the mock nodes with an email provider (Resend, Postmark or SES), pass `eventId` or `reminderKey` as the provider's idempotency key, and add an unsubscribe link and per user notification settings.
- **n8n hosting.** Run n8n in queue mode with Postgres and Redis, an external task runner, and only the `/webhook/` path public. Move secrets from plain env into n8n credentials backed by an external secrets store (Vault or AWS Secrets Manager) so they can be rotated without a restart.
- **Key rotation.** Accept two signing keys during a rotation window (`v1` for the new key, `v0` for the old) so keys can change without downtime.
- **Durable delivery.** Move webhook delivery onto the Convex Workpool or Workflow component for bounded parallelism and a dead letter view, and add an admin "retry now" button.
- **Time zones.** Store each neighbourhood's time zone and send reminders in local time instead of UTC.
- **Audit trail.** Record who did what to which loan (role changes, removals, trusted badges) in an append only table, and ship it to a log platform such as Datadog.
- **Abuse limits.** Rate limit requests per user with the Convex rate limiter, let members report listings, and require a verified email before borrowing.
- **Observability.** Sentry on the client and in Convex actions, alerts on failed automation events, and uptime checks on the n8n webhook.
- **Privacy.** A data export and account deletion flow (remove the user row, anonymise their loans, clear n8n history), and a retention policy for old loans.
- **CI.** Typecheck, lint and tests on every push, plus a Playwright journey through sign in, list, borrow, approve and return against a preview deployment.

---

Built by Damian Olaiya.
