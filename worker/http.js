export const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

// Only this site's own pages may send forms. Browsers always name the page's site on a POST.
export function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return origin === new URL(request.url).origin;
}

// True when one visitor sends too much (see ratelimits in wrangler.jsonc). Their address is not stored.
export async function tooMany(limiter, request) {
  const { success } = await limiter.limit({ key: request.headers.get("cf-connecting-ip") || "unknown" });
  return !success;
}

// The body as JSON, or null if it is too long or isn't JSON.
export async function readJson(request, maxLength = 10_000) {
  const text = await request.text();
  if (text.length > maxLength) return null;
  try { return JSON.parse(text); } catch { return null; }
}
