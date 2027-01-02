// Test payments. This is a demo shop, so it only ever works with Stripe's test keys, which can't take real money.
import { createHmac, timingSafeEqual } from "node:crypto";

export const paymentsOn = (env) => /^[sr]k_test_/.test(env.STRIPE_SECRET_KEY || "");

// Takes the discount off the lines, each in proportion, so that Stripe's page adds up to the order's total. Prices for
// one piece could need half a cent, so each line becomes a single charge.
export function shared(lines, discount) {
  const items = lines.reduce((sum, { price }) => sum + price, 0);
  let before = 0;
  return lines.map(({ name, quantity, price }) => {
    const off = Math.round((discount * (before + price)) / items) - Math.round((discount * before) / items);
    before += price;
    return { name: `${quantity > 1 ? `${quantity} × ` : ""}${name}, with discount`, quantity: 1, each: price - off };
  });
}

// Opens Stripe's payment page for an order and returns its address.
export async function startPayment(env, { origin, key, email, lines, discount = 0, delivery }) {
  const charges = discount ? shared(lines, discount) : lines.map(({ name, quantity, price }) => ({ name, quantity, each: price / quantity }));
  if (delivery) charges.push({ name: "Delivery", quantity: 1, each: delivery });
  const fields = new URLSearchParams({
    mode: "payment",
    customer_email: email,
    success_url: `${origin}/order/?key=${key}`,
    cancel_url: `${origin}/checkout/`,
    "metadata[order]": key,
  });
  charges.forEach(({ name, quantity, each }, index) => {
    fields.set(`line_items[${index}][quantity]`, quantity);
    fields.set(`line_items[${index}][price_data][currency]`, "usd");
    fields.set(`line_items[${index}][price_data][unit_amount]`, each);
    fields.set(`line_items[${index}][price_data][product_data][name]`, name);
  });
  const response = await fetch(`${env.STRIPE_URL}/checkout/sessions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: fields,
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(`Stripe refused the payment page: ${answer.error?.message || response.status}`);
  return answer.url;
}

// Checks that a payment notice really comes from Stripe, and is less than five minutes old.
export function isFromStripe(text, header, secret, now) {
  if (!header || !secret) return false;
  const parts = header.split(",").map((part) => part.split("="));
  const time = Number(parts.find(([name]) => name === "t")?.[1]);
  if (!time || Math.abs(now - time) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${time}.${text}`).digest();
  return parts.some(([name, value]) => {
    const given = Buffer.from(name === "v1" ? value : "", "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
