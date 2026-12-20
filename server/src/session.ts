/**
 * Anonymous guest sessions: an HMAC-signed random id in an HttpOnly cookie.
 * Used only to meter AI credits; no personal data.
 */

const COOKIE = "beyond_guest";
const enc = new TextEncoder();

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
  return btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function constantEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Returns the verified guest id from the request, or a fresh one plus the Set-Cookie header to send. */
export async function guestSession(req: Request, secret: string): Promise<{ id: string; setCookie?: string }> {
  const raw = (req.headers.get("cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (raw) {
    const [id, sig] = raw.split(".");
    if (id && sig && /^[a-f0-9-]{36}$/.test(id) && constantEq(sig, await hmac(secret, id))) return { id };
  }
  const id = crypto.randomUUID();
  const value = `${id}.${await hmac(secret, id)}`;
  return { id, setCookie: `${COOKIE}=${value}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000` };
}

/** Hashes the client IP so the ledger never stores raw addresses. */
export async function ipBucket(req: Request, secret: string): Promise<string> {
  const ip = req.headers.get("cf-connecting-ip") ?? "unknown";
  return `ip:${(await hmac(secret, `ip:${ip}`)).slice(0, 22)}`;
}
