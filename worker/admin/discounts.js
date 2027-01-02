// Discount codes on the admin page.
import { ApiError, FieldError, json, now } from "../account/http.js";
import { tidyCode } from "../discounts.js";

const MOST = 100;
const DAY = 24 * 60 * 60;

export async function listDiscounts(env) {
  const { results } = await env.DB.prepare("SELECT code, percent, amount, least, ends_at AS endsAt, most, used, paused FROM discounts ORDER BY created_at DESC, code").all();
  return results;
}

// A number that was typed, or empty when the field may be.
function number(body, field, { from, to, decimals = 0, optional, hint }) {
  const text = String(body[field] ?? "").trim().replace(/^\$|%$/g, "");
  if (!text && optional) return null;
  const value = Number(text);
  if (!text || !(value >= from && value <= to) || !new RegExp(`^\\d+(\\.\\d{1,${decimals || 1}})?$`).test(text) || (!decimals && !Number.isInteger(value))) throw new FieldError(field, hint);
  return value;
}

export async function addDiscount(request, env, body) {
  const code = tidyCode(body.id);
  if (!/^[A-Z0-9-]{3,20}$/.test(code)) throw new FieldError("id", "Use 3 to 20 letters, numbers and dashes.");
  const isPercent = body.kind !== "amount";
  const value = isPercent
    ? number(body, "value", { from: 1, to: 90, hint: "Enter a whole number from 1 to 90." })
    : number(body, "value", { from: 0.01, to: 1000, decimals: 2, hint: "Enter an amount in dollars, like 10." });
  const least = number(body, "least", { from: 0, to: 10000, decimals: 2, optional: true, hint: "Enter an amount in dollars, like 50, or leave it empty." });
  const most = number(body, "most", { from: 1, to: 100000, optional: true, hint: "Enter a whole number, or leave it empty." });
  let endsAt = null;
  if (body.ends) {
    // The last day counts until it is over everywhere in the US.
    endsAt = /^\d{4}-\d{2}-\d{2}$/.test(body.ends) ? Date.parse(`${body.ends}T00:00:00Z`) / 1000 + DAY + 10 * 60 * 60 : NaN;
    if (!(endsAt > now())) throw new FieldError("ends", "Pick a day that isn't over, or leave it empty.");
  }
  const cents = (dollars) => Math.round((dollars ?? 0) * 100);
  const { meta } = await env.DB.prepare("INSERT INTO discounts (code, percent, amount, least, ends_at, most, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM discounts) < ? ON CONFLICT DO NOTHING")
    .bind(code, isPercent ? value : 0, isPercent ? 0 : cents(value), cents(least), endsAt, most, now(), MOST).run();
  if (!meta.changes) throw (await env.DB.prepare("SELECT 1 FROM discounts WHERE code = ?").bind(code).first()) ? new FieldError("id", "There is a code like that already.") : new ApiError(400, `There is room for ${MOST} codes. Delete one first.`);
  return json({ id: code });
}

export async function pauseDiscount(request, env, body) {
  const { meta } = await env.DB.prepare("UPDATE discounts SET paused = ? WHERE code = ?").bind(body.paused ? 1 : 0, String(body.id)).run();
  if (!meta.changes) throw new ApiError(404, "That code isn't there any more.");
  return json({ ok: true });
}

// Orders keep the code and what it took off.
export async function deleteDiscount(request, env, body) {
  await env.DB.prepare("DELETE FROM discounts WHERE code = ?").bind(String(body.id)).run();
  return json({ ok: true });
}
