// Discount codes at the demo checkout. The owner makes them on the admin page (worker/admin/discounts.js).
import { json, readJson } from "./http.js";
import { readSelling } from "./selling.js";

// People type codes in any case, and with spaces around them.
export const tidyCode = (value) => String(value ?? "").trim().toUpperCase().slice(0, 30);

const WORKS = "paused = 0 AND (ends_at IS NULL OR ends_at > ?) AND (most IS NULL OR used < most)";
const now = () => Math.floor(Date.now() / 1000);

// null when there is no such code, or it doesn't work any more.
export const findDiscount = (env, code) => env.DB.prepare(`SELECT code, percent, amount, least FROM discounts WHERE code = ? AND ${WORKS}`).bind(tidyCode(code), now()).first();

export async function checkDiscount(request, env) {
  const discount = await findDiscount(env, (await readJson(request))?.code);
  return discount ? json(200, discount) : json(404, { error: "no-such-code" });
}

// Whether the checkout has to ask for a code at all.
export async function anyDiscounts(env) {
  const [{ way }, found] = await Promise.all([readSelling(env), env.DB.prepare(`SELECT 1 FROM discounts WHERE ${WORKS} LIMIT 1`).bind(now()).first()]);
  return way === "demo" && Boolean(found);
}
