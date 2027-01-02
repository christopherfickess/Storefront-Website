// Tests for prices, orders and payment notices. Run: npm test
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { totals, readLine } from "../../public/js/pricing.js";
import worker from "../../worker/index.js";
import { deleteOldOrders, readOrder } from "../../worker/orders.js";
import { isFromStripe, paymentsOn, shared } from "../../worker/stripe.js";

const details = { email: "sam@example.com", name: "Sam  Sample ", street: "12 Example Street", city: "Tulsa", state: "ok", zip: "74103" };
const airtag = { id: "airtag", quantity: 1 };

test("prices: delivery is added below $50 and free from there", () => {
  assert.deepEqual(totals([airtag]), { items: 2900, delivery: 599, total: 3499 });
  assert.deepEqual(totals([{ id: "airtag", quantity: 2 }]), { items: 5800, delivery: 0, total: 5800 });
  assert.deepEqual(totals([]), { items: 0, delivery: 0, total: 0 });
});

test("prices: a discount comes off the products, needs the smallest order, and always leaves a dollar", () => {
  const two = [{ id: "airtag", quantity: 2 }]; // $58
  assert.deepEqual(totals(two, { percent: 15, amount: 0, least: 5800 }), { items: 5800, discount: 870, delivery: 0, total: 4930 });
  assert.deepEqual(totals(two, { percent: 15, amount: 0, least: 5801 }), totals(two));
  assert.deepEqual(totals([airtag], { percent: 0, amount: 9900, least: 0 }), { items: 2900, discount: 2800, delivery: 599, total: 699 });
});

test("Stripe: the lines with a discount add up to the total, to the cent", () => {
  const lines = [{ name: "A", quantity: 3, price: 1000 }, { name: "B", quantity: 1, price: 999 }, { name: "C", quantity: 1, price: 1 }];
  for (const discount of [1, 333, 1900]) {
    const charges = shared(lines, discount);
    assert.equal(charges.reduce((sum, { each, quantity }) => sum + each * quantity, 0), 2000 - discount);
    assert.ok(charges.every(({ each }) => Number.isInteger(each) && each >= 0));
  }
  assert.equal(shared(lines, 1)[0].name, "3 × A, with discount");
});

test("bag: only real products in whole, sensible numbers", () => {
  assert.deepEqual(readLine({ id: "airtag", quantity: 2, price: 1 }), { id: "airtag", quantity: 2 });
  for (const bad of [null, "airtag", { id: "gold", quantity: 1 }, { id: "airtag" }, ...[0, -1, 1.5, 10, "1"].map((quantity) => ({ id: "airtag", quantity }))]) assert.equal(readLine(bad), null);
});

test("order: details are tidied, and the first wrong one is named", () => {
  assert.deepEqual(readOrder({ ...details, lines: [airtag] }, readLine).details, { ...details, name: "Sam Sample", state: "OK" });
  for (const [field, value] of [["email", "sam"], ["name", " "], ["street", "x".repeat(201)], ["city", 5], ["state", "Oklahoma"], ["zip", "7410"]]) {
    assert.deepEqual(readOrder({ ...details, lines: [airtag], [field]: value }, readLine).problem, { error: "check-field", field });
  }
  for (const lines of [undefined, [], [airtag, airtag], [{ id: "gold", quantity: 1 }]]) assert.deepEqual(readOrder({ ...details, lines }, readLine).problem, { error: "check-bag" });
  assert.ok(readOrder(null, readLine).problem);
});

test("Stripe: only test keys switch payments on", () => {
  assert.equal(paymentsOn({ STRIPE_SECRET_KEY: "sk_test_1" }), true);
  for (const key of [undefined, "", "sk_live_1", "rk_live_1"]) assert.equal(paymentsOn({ STRIPE_SECRET_KEY: key }), false);
});

test("Stripe: a notice counts only with a fresh signature made with the secret", () => {
  const sign = (text, time, secret = "secret") => `t=${time},v1=${createHmac("sha256", secret).update(`${time}.${text}`).digest("hex")}`;
  assert.equal(isFromStripe("{}", sign("{}", 1000), "secret", 1100), true);
  assert.equal(isFromStripe("{}", sign("{ }", 1000), "secret", 1100), false);
  assert.equal(isFromStripe("{}", sign("{}", 1000, "other"), "secret", 1100), false);
  assert.equal(isFromStripe("{}", sign("{}", 1000), "secret", 1301), false);
  assert.equal(isFromStripe("{}", sign("{}", 1000, ""), "", 1000), false);
  for (const header of [null, "", "t=1000", "t=1000,v1=zz"]) assert.equal(isFromStripe("{}", header, "secret", 1000), false);
});

test("orders: other sites, other addresses and too many tries are refused", async () => {
  const DB = { prepare: () => ({ all: async () => ({ results: [] }), bind() {} }), batch: async () => {} };
  const env = (success) => ({ DB, ORDER_RATE_LIMIT: { limit: async () => ({ success }) } });
  const send = (path, headers, success = true) => worker.fetch(new Request(`https://shop.example${path}`, { method: "POST", headers, body: "{}" }), env(success));
  const own = { origin: "https://shop.example" };
  assert.equal((await send("/api/orders", { origin: "https://elsewhere.example" })).status, 403);
  assert.equal((await send("/api/orders", {})).status, 403);
  assert.equal((await send("/api/orders", own, false)).status, 429);
  assert.equal((await send("/api/orders", own)).status, 400);
  assert.equal((await send("/api/constructor", own)).status, 404);
});

test("orders: old ones are deleted, and unpaid ones after three days", async () => {
  const database = new DatabaseSync(":memory:");
  for (const file of readdirSync("migrations").sort()) database.exec(readFileSync(`migrations/${file}`, "utf8"));
  const now = Math.floor(Date.now() / 1000), day = 86400;
  const add = (key, payment, daysOld) => database.exec(`INSERT INTO orders (order_key, payment, email, name, street, city, state, zip, lines, items, delivery, total, created_at) VALUES ('${key}', '${payment}', '', '', '', '', '', '', '[]', 0, 0, 0, ${now - daysOld * day})`);
  add("paid", "paid", 364);
  add("old", "paid", 366);
  add("demo", "none", 4);
  add("waiting", "waiting", 2);
  add("left", "waiting", 4);
  const DB = { prepare: (sql) => ({ bind: (...values) => () => database.prepare(sql).run(...values) }), batch: async (statements) => statements.forEach((run) => run()) };
  await deleteOldOrders({ DB });
  assert.deepEqual(database.prepare("SELECT order_key FROM orders ORDER BY id").all().map((row) => row.order_key), ["paid", "demo", "waiting"]);
});
