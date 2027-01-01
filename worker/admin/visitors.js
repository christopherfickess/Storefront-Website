// The page views that ../visits.js counts, added up for the admin page.
import { json } from "../account/http.js";
import { dayOf, KEEP_DAYS } from "../visits.js";

const SHOWN = 15;
const firstDay = (length) => dayOf(Date.now() - (length - 1) * 864e5);

export async function viewsInLast(env, length) {
  const { views } = await env.DB.prepare("SELECT COALESCE(SUM(count), 0) AS views FROM visits WHERE kind = 'page' AND day >= ?").bind(firstDay(length)).first();
  return views;
}

export async function showVisitors(request, env) {
  const wanted = Math.floor(Number(new URL(request.url).searchParams.get("days"))) || 30;
  const length = Math.min(KEEP_DAYS, Math.max(1, wanted));
  const top = (kind) => env.DB.prepare("SELECT name, SUM(count) AS views FROM visits WHERE kind = ? AND day >= ? GROUP BY name ORDER BY views DESC, name LIMIT ?").bind(kind, firstDay(length), SHOWN);
  const [byDay, pages, sources] = await env.DB.batch([
    env.DB.prepare("SELECT day, SUM(count) AS views FROM visits WHERE kind = 'page' AND day >= ? GROUP BY day").bind(firstDay(length)),
    top("page"),
    top("source"),
  ]);
  // Every day up to today, also the ones without a visit.
  const found = new Map(byDay.results.map(({ day, views }) => [day, views]));
  const days = Array.from({ length }, (_, index) => dayOf(Date.now() - (length - 1 - index) * 864e5)).map((day) => ({ day, views: found.get(day) ?? 0 }));
  return json({ days, pages: pages.results, sources: sources.results });
}
