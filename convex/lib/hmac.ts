/**
 * Signed requests, both directions (Convex -> n8n and n8n -> Convex).
 *
 * Header:  X-LendLoop-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256>
 * Signed:  `${t}.${METHOD} ${path}.${rawBody}`
 *
 * Binding the method and path stops a signature for one endpoint being
 * replayed against another; the timestamp bounds replays in time, and
 * write-backs are idempotent on top of that.
 */

export const SIGNATURE_HEADER = "X-LendLoop-Signature";
export const TOLERANCE_SECONDS = 300;

const encoder = new TextEncoder();

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function signedString(t: number, method: string, path: string, body: string) {
  return `${t}.${method.toUpperCase()} ${path}.${body}`;
}

export async function sign(
  secret: string,
  method: string,
  path: string,
  body: string,
  now = Date.now(),
) {
  const t = Math.floor(now / 1000);
  const v1 = await hmacHex(secret, signedString(t, method, path, body));
  return `t=${t},v1=${v1}`;
}

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type VerifyResult = { ok: true } | { ok: false; reason: string };

export async function verify(
  secret: string | undefined,
  header: string | null,
  method: string,
  path: string,
  body: string,
  now = Date.now(),
): Promise<VerifyResult> {
  if (!secret) return { ok: false, reason: "not_configured" };
  if (!header) return { ok: false, reason: "missing_signature" };
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !/^[0-9a-f]{64}$/.test(parts.v1 ?? "")) {
    return { ok: false, reason: "malformed_signature" };
  }
  if (Math.abs(Math.floor(now / 1000) - t) > TOLERANCE_SECONDS) {
    return { ok: false, reason: "stale_signature" };
  }
  const expected = await hmacHex(secret, signedString(t, method, path, body));
  return constantTimeEqual(expected, parts.v1)
    ? { ok: true }
    : { ok: false, reason: "bad_signature" };
}
