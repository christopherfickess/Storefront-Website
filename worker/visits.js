// Counting page views for the admin page. It adds one to a number, and keeps nothing about who asked:
// no address, no cookie, no browser.
import shop from "../content/shop.json" with { type: "json" };
import { readJson } from "./http.js";
import { GUIDE_PATHS } from "./guides.js";
import { pages } from "./pages.js";
import { SETUP_PATHS } from "./setups.js";

export const KEEP_DAYS = 90; // the privacy page says so
const MOST_SOURCES = 100; // a day, because anyone can make up names
const BOTS = /bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget/i;
const PRODUCT = /^\/shop\/([a-z0-9-]{1,80})\/$/;
// Every page but the products', the admin page and the "not found" page.
const PAGES = new Set([...pages({ shop, products: [] }, "").map(({ path }) => path).filter((path) => path.endsWith("/") && path !== "/admin/"), ...SETUP_PATHS, ...GUIDE_PATHS]);

export const dayOf = (milliseconds) => new Date(milliseconds).toISOString().slice(0, 10);

// The other site's name, or "" for none, this site, and anything that isn't a web address.
function sourceOf(referrer, ownHost) {
  const text = String(referrer ?? "").slice(0, 2000);
  if (!/^https?:\/\//.test(text) || !URL.canParse(text)) return "";
  const { hostname } = new URL(text);
  return hostname === ownHost || hostname.length > 100 ? "" : hostname.replace(/^www\./, "");
}

export async function countVisit(request, env) {
  const { headers, url } = request;
  const nothing = new Response(null, { status: 204 });
  if (headers.get("dnt") === "1" || headers.get("sec-gpc") === "1" || BOTS.test(headers.get("user-agent") || "")) return nothing;
  const body = await readJson(request);
  const path = String(body?.path ?? "");
  const [, product] = path.match(PRODUCT) || [];
  if (!product && !PAGES.has(path)) return nothing;

  const day = dayOf(Date.now());
  const addOne = "ON CONFLICT DO UPDATE SET count = count + 1";
  const { meta } = product
    ? await env.DB.prepare(`INSERT INTO visits SELECT ?, 'page', ?, 1 WHERE EXISTS (SELECT 1 FROM products WHERE id = ? AND state <> 'hidden') ${addOne}`).bind(day, path, product).run()
    : await env.DB.prepare(`INSERT INTO visits VALUES (?, 'page', ?, 1) ${addOne}`).bind(day, path).run();
  const source = sourceOf(body.from, new URL(url).hostname);
  if (meta.changes && source) {
    await env.DB.prepare(
      `INSERT INTO visits SELECT ?1, 'source', ?2, 1 WHERE EXISTS (SELECT 1 FROM visits WHERE day = ?1 AND kind = 'source' AND name = ?2)
        OR (SELECT COUNT(*) FROM visits WHERE day = ?1 AND kind = 'source') < ?3 ${addOne}`
    ).bind(day, source, MOST_SOURCES).run();
  }
  return nothing;
}

export const deleteOldVisits = (env) => env.DB.prepare("DELETE FROM visits WHERE day <= ?").bind(dayOf(Date.now() - KEEP_DAYS * 864e5)).run();
