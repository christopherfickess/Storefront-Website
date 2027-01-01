// Demo orders: placing one, looking one up, and hearing from Stripe that one was paid.
import { buyer } from "./account/saved.js";
import { json, readJson } from "./http.js";
import { pricesFor } from "../public/js/price-rules.js";
import { readCatalog } from "./shop.js";
import { isFromStripe, paymentsOn, startPayment } from "./stripe.js";

const DAY = 24 * 60 * 60;
const KEEP_FOR = 365 * DAY; // the privacy page says so
const KEEP_UNPAID_FOR = 3 * DAY; // Stripe's payment page works for one day
const seconds = () => Math.floor(Date.now() / 1000);

const FIELDS = {
  email: /^(?=.{3,200}$)[^\s@]+@[^\s@]+\.[^\s@]+$/,
  name: /^.{1,100}$/,
  street: /^.{1,200}$/,
  city: /^.{1,100}$/,
  state: /^[A-Z]{2}$/,
  zip: /^\d{5}$/,
};

// Returns the cleaned order, or the first thing that is wrong with it. readLine is from public/js/price-rules.js.
export function readOrder(body, readLine) {
  const details = {};
  for (const [name, pattern] of Object.entries(FIELDS)) {
    const value = typeof body?.[name] === "string" ? body[name].trim().replace(/\s+/g, " ") : "";
    details[name] = name === "state" ? value.toUpperCase() : value;
    if (!pattern.test(details[name])) return { problem: { error: "check-field", field: name } };
  }
  const sent = Array.isArray(body.lines) ? body.lines : [];
  const lines = sent.map(readLine);
  const different = new Set(lines.map((line) => line?.id));
  if (!lines.length || lines.includes(null) || different.size !== lines.length) return { problem: { error: "check-bag" } };
  return { details, lines };
}

export async function placeOrder(request, env) {
  const body = await readJson(request);
  if (body?.website) return json(400, { error: "not-accepted" }); // a field people don't see, so a program filled it in
  const catalog = await readCatalog(env);
  if (catalog.shop.affiliate) return json(404, { error: "no-checkout" }); // it links to Amazon now
  const { findProduct, readLine, priceOfLine, totals } = pricesFor(catalog);
  const { details, lines, problem } = readOrder(body, readLine);
  if (problem) return json(400, problem);

  const key = [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const named = lines.map((line) => ({ ...line, name: findProduct(line.id).name, price: priceOfLine(line) }));
  const { items, delivery, total } = totals(lines);
  // The owner can change a price while somebody is checking out. They get to see the new one first.
  if (body.total !== total) return json(409, { error: "price-changed" });
  const withPayment = paymentsOn(env);
  const row = { order_key: key, user_id: await buyer(request, env), payment: withPayment ? "waiting" : "none", ...details, lines: JSON.stringify(named), items, delivery, total, created_at: seconds() };
  const columns = Object.keys(row);
  await env.DB.prepare(`INSERT INTO orders (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`).bind(...Object.values(row)).run();
  if (!withPayment) return json(200, { url: `/order/?key=${key}` });

  try {
    return json(200, { url: await startPayment(env, { origin: new URL(request.url).origin, key, email: details.email, lines: named, delivery }) });
  } catch (error) {
    console.error(error.message);
    await env.DB.prepare("DELETE FROM orders WHERE order_key = ?").bind(key).run();
    return json(502, { error: "payment-page" });
  }
}

// What the order's page shows. The email address and street are left out, because the link may be passed on.
export async function showOrder(request, env) {
  const key = new URL(request.url).searchParams.get("key") || "";
  const order = await env.DB.prepare("SELECT * FROM orders WHERE order_key = ?").bind(key).first();
  if (!order) return json(404, { error: "not-found" });
  const { status, payment, city, state, items, delivery, total } = order;
  return json(200, { number: 1000 + order.id, status, payment, firstName: order.name.split(" ")[0], city, state, lines: JSON.parse(order.lines), items, delivery, total });
}

export async function paymentNotice(request, env) {
  const text = await request.text();
  if (!isFromStripe(text, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET, seconds())) return json(400, { error: "bad-signature" });
  const { type, livemode, data } = JSON.parse(text);
  if (type === "checkout.session.completed" && !livemode && data.object.payment_status === "paid") {
    await env.DB.prepare("UPDATE orders SET payment = 'paid' WHERE order_key = ? AND payment = 'waiting'").bind(data.object.metadata?.order || "").run();
  }
  return json(200, { received: true });
}

export const deleteOldOrders = (env) =>
  env.DB.prepare("DELETE FROM orders WHERE created_at < ?1 OR (payment = 'waiting' AND created_at < ?2)").bind(seconds() - KEEP_FOR, seconds() - KEEP_UNPAID_FOR).run();
