// Tests of the products in the database (worker/shop.js) and the admin page's rules (worker/admin/) against a real local D1 database.
// admin.mjs tests the page itself in a browser.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { getPlatformProxy } from "wrangler";
import { sha256 } from "../../worker/account/http.js";
import { PROTECTED_PATHS } from "../../worker/admin/index.js";
import worker from "../../worker/index.js";
import { deleteOldOrders } from "../../worker/orders.js";
import { deleteLoosePhotos } from "../../worker/shop.js";
import { amazonLink, asinFrom } from "../../worker/selling.js";
import { dayOf, deleteOldVisits } from "../../worker/visits.js";
import { pages } from "../../worker/pages.js";
import { customersOf, fillReply, matches, spreadsheet } from "../../public/js/admin/admin-data.js";

const SITE = "https://shop.example";
const folder = mkdtempSync(join(tmpdir(), "admin-"));
let platform, env;

// Plays Cloudflare's file server: every file has a header of its own, and the wrong address gets a 404.
const ASSETS = {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    try {
      return new Response(readFileSync(`public${pathname}${pathname.endsWith("/") ? "index.html" : ""}`), { headers: { "x-from": "file", etag: "old", "content-type": "text/html" } });
    } catch {
      return new Response("missing", { status: 404 });
    }
  },
};

async function migrate(file) {
  const statements = readFileSync(join("migrations", file), "utf8").replace(/^--.*$/gm, "").split(";").map((text) => text.trim()).filter(Boolean);
  await platform.env.DB.batch(statements.map((text) => platform.env.DB.prepare(text)));
}

before(async () => {
  platform = await getPlatformProxy({ persist: { path: folder }, remoteBindings: false });
  for (const file of readdirSync("migrations").sort()) await migrate(file);
});
after(async () => {
  await platform.dispose();
  rmSync(folder, { recursive: true });
});

const always = { limit: async () => ({ success: true }) };
// Every test starts with an empty shop database and two accounts: Gwen is an admin, and Pat isn't.
beforeEach(async () => {
  env = { DB: platform.env.DB, ASSETS, ACCOUNT_RATE_LIMIT: always, ORDER_RATE_LIMIT: always, LOOKUP_RATE_LIMIT: always, VISIT_RATE_LIMIT: always };
  const now = Math.floor(Date.now() / 1000);
  const run = (sql) => env.DB.prepare(sql);
  await env.DB.batch([
    ...["users", "orders", "products", "product_photos", "admin_activity", "visits", "saved_replies", "messages", "settings", "discounts"].map((table) => run(`DELETE FROM ${table}`)),
    run("INSERT INTO users (id, name, created_at) VALUES ('gwen', 'Gwen', 1), ('pat', 'Pat', 1)"),
    run("INSERT INTO admins (user_id, since) VALUES ('gwen', 1)"),
    ...(await Promise.all(["gwen", "pat"].map(async (id) => env.DB.prepare("INSERT INTO sessions (token_hash, user_id, device, created_at, last_seen_at, verified_at, expires_at) VALUES (?, ?, '', ?3, ?3, ?3, ?3 + 9999)").bind(await sha256(id), id, now)))),
  ]);
});

const send = (method, path, { as = "", body, origin = SITE } = {}) =>
  worker.fetch(new Request(SITE + path, { method, headers: { cookie: as && `__Host-session=${as}`, ...(method === "POST" && { origin }) }, body: method === "POST" ? (body instanceof FormData ? body : JSON.stringify(body ?? {})) : undefined }), env, { waitUntil() {} });
const admin = (path, body) => send("POST", `/api/account/admin${path}`, { as: "gwen", body });
const page = async (path) => (await send("GET", path)).text();
const overview = async () => (await send("GET", "/api/account/admin", { as: "gwen" })).json();

const NEW = {
  name: "Kindle Paperwhite", maker: "Amazon", category: "Home and desk", price: "$149.5", description: "A reader <b>for the bath</b>.", details: "Battery: 12 weeks\n\n Water:  IPX8 ",
  stars: "4.7", count: "10,000+ ratings", source: "The Verge", link: "https://example.com/report", date: "June 2026", alt: "A black reader", by: "", page: "", license: "",
};
function photo(start = "RIFF____WEBP") {
  const form = new FormData();
  for (const size of ["small", "large"]) form.append(size, new Blob([`${start}${size}`]));
  return form;
}
const addPhoto = async () => (await (await admin("/products/photo", photo())).json()).id;
const order = (lines, total, code) => send("POST", "/api/orders", { body: { email: "sam@example.com", name: "Sam", street: "1 Street", city: "Tulsa", state: "OK", zip: "74103", lines, total, code } });

test("the admin API and page don't exist for anyone else", async () => {
  for (const as of ["", "pat"]) {
    for (const name of [...PROTECTED_PATHS, "GET /api/account/admin", "POST /api/account/admin/products/photo"]) assert.equal((await send(...name.split(" "), { as })).status, 404, `${as} ${name}`);
    for (const path of ["/admin", "/admin/", "/admin/index.html"]) assert.equal((await send("GET", path, { as })).status, 404, path);
  }
  const shown = await send("GET", "/admin/", { as: "gwen" });
  assert.equal(shown.status, 200);
  assert.equal(shown.headers.get("cache-control"), "private, no-store");
  assert.equal((await send("POST", "/api/account/admin/orders/delete", { as: "gwen", origin: "https://evil.example" })).status, 403);
});

test("an admin with only a password is told to add a second step", async () => {
  await env.DB.prepare("INSERT INTO passwords (user_id, hash, changed_at) VALUES ('gwen', 'x', 1)").run();
  assert.deepEqual(await overview(), { state: "needs-two-steps" });
  assert.equal((await admin("/products/move", { id: "airtag", up: true })).status, 403);
});

test("a new database starts with the products in content/, and the pages come out the same as the build's", async () => {
  for (const path of ["/", "/shop/", "/shop/airtag/", "/credits/"]) {
    const response = await send("GET", path);
    assert.equal(response.headers.get("x-from"), "file", "the file's headers stay");
    assert.equal(response.headers.get("etag"), null);
    const built = readFileSync(`public${path}index.html`, "utf8").replaceAll("https://shop.starlight-dogfood.me", SITE);
    assert.equal(await response.text(), built, path);
    assert.equal(await page(path), built, `${path} once the products are in the database`);
  }
  assert.equal(await page("/js/catalog.js"), readFileSync("public/js/catalog.js", "utf8"));
  assert.equal((await send("GET", "/shop/gold/")).status, 404);
});

test("when the database is down, visitors get the pages from the last build", async (context) => {
  context.mock.method(console, "error", () => {});
  env.DB = { prepare: () => { throw new Error("D1_ERROR"); } };
  assert.match(await page("/shop/airtag/"), /AirTag/);
});

test("a changed price is on the pages at once, and an order with the old one is stopped", async () => {
  const [airtag] = (await overview()).products.filter(({ id }) => id === "airtag");
  const body = { id: "airtag", name: airtag.name, maker: airtag.maker, category: airtag.category, price: "19.99", description: airtag.description, amazon: airtag.asin, details: airtag.details.map(({ name, value }) => `${name}: ${value}`).join("\n"), ...airtag.rating, ...airtag.photo };
  assert.equal((await admin("/products/save", body)).status, 200);
  assert.match(await page("/shop/airtag/"), /\$19\.99/);
  assert.match(await page("/js/catalog.js"), /"price": 1999/);
  const changed = (await overview()).products.find(({ id }) => id === "airtag");
  assert.deepEqual(changed, { ...airtag, price: 19.99 }, "nothing else changed");
  const old = await order([{ id: "airtag", quantity: 1 }], 3499);
  assert.deepEqual([old.status, (await old.json()).error], [409, "price-changed"]);
  assert.equal((await order([{ id: "airtag", quantity: 1 }], 1999 + 599)).status, 200);
});

test("sold out products can be seen but not bought, and hidden ones are gone", async () => {
  await page("/");
  assert.equal((await admin("/products/state", { id: "airtag", state: "sold-out" })).status, 200);
  const shown = await page("/shop/airtag/");
  assert.match(shown, /Sold out right now/);
  assert.doesNotMatch(shown, /Add to bag/);
  assert.equal((await order([{ id: "airtag", quantity: 1 }], 3499)).status, 400);
  await admin("/products/state", { id: "airtag", state: "hidden" });
  assert.equal((await send("GET", "/shop/airtag/")).status, 404);
  for (const path of ["/", "/shop/", "/sitemap.xml", "/js/catalog.js", "/shop/dualsense/"]) assert.doesNotMatch(await page(path), /airtag/, path);
  await admin("/products/state", { id: "switch-pro-controller", state: "hidden" });
  assert.match(await page("/"), /<figcaption><a href="\/shop\/mx-master-3s\/">/, "another product takes the big photo's place");
  assert.equal((await admin("/products/state", { id: "airtag", state: "gone" })).status, 400);
});

test("a product can be added with a photo, and is escaped", async () => {
  await page("/");
  assert.equal((await admin("/products/save", NEW)).status, 400, "it needs a photo");
  const newPhoto = await addPhoto();
  const saved = await admin("/products/save", { ...NEW, newPhoto });
  assert.deepEqual(await saved.json(), { id: "kindle-paperwhite" });
  const shown = await send("GET", "/shop/kindle-paperwhite/");
  assert.equal(shown.headers.get("x-from"), "file", "with the same headers as the others");
  const text = await shown.text();
  for (const part of ["$149.50", "&#60;b&#62;for the bath", "<dt>Water</dt><dd>IPX8</dd>", `/api/photos/${newPhoto}-900.webp`]) assert.ok(text.includes(part), part);
  assert.equal((await send("GET", "/shop/kindle-paperwhite")).headers.get("location"), `${SITE}/shop/kindle-paperwhite/`);
  const large = await send("GET", `/api/photos/${newPhoto}-900.webp`);
  assert.deepEqual([large.status, large.headers.get("content-type"), await large.text()], [200, "image/webp", "RIFF____WEBPlarge"]);
  assert.equal((await send("GET", "/api/photos/aaaaaaaaaaaaaaaa-900.webp")).status, 404);
  assert.equal((await (await admin("/products/save", { ...NEW, newPhoto })).json()).field, "name", "the name is taken");
});

test("the form's mistakes are named", async () => {
  await page("/");
  const wrong = { name: ["", "x".repeat(61), "!!!"], price: ["", "free", "0", "-1", "1.999"], stars: ["4.4", "5.1", ""], link: ["javascript:alert(1)", "example.com", ""], page: ["ftp://x"], details: ["no colon"], alt: [""] };
  const newPhoto = await addPhoto();
  for (const [field, values] of Object.entries(wrong)) {
    for (const value of values) {
      const response = await admin("/products/save", { ...NEW, newPhoto, [field]: value });
      assert.deepEqual([response.status, (await response.json()).field], [400, field], `${field}: ${value}`);
    }
  }
  assert.equal((await admin("/products/photo", photo("<svg>"))).status, 400);
  assert.equal((await admin("/products/photo", photo("RIFF____WEBP".padEnd(1_300_000, "x")))).status, 413);
});

test("products move and are deleted, but never the last one", async () => {
  const ids = async () => (await overview()).products.map(({ id }) => id);
  const [first, second, ...rest] = await ids();
  assert.equal((await admin("/products/move", { id: second, up: true })).status, 200);
  assert.deepEqual(await ids(), [second, first, ...rest]);
  assert.equal((await admin("/products/move", { id: second, up: true })).status, 400);
  for (const id of [first, ...rest]) assert.equal((await admin("/products/delete", { id })).status, 200);
  assert.equal((await admin("/products/delete", { id: second })).status, 400);
  assert.deepEqual(await ids(), [second]);
});

test("orders move along, except unpaid ones, and what was done is listed", async () => {
  await order([{ id: "airtag", quantity: 1 }], 3499);
  const [{ id, number }] = (await overview()).orders;
  assert.equal((await admin("/orders/mark", { id, status: "shipped" })).status, 200);
  assert.equal((await admin("/orders/mark", { id, status: "lost" })).status, 400);
  assert.equal((await overview()).orders[0].status, "shipped");
  const { activity } = await (await send("GET", "/api/account/admin/activity", { as: "gwen" })).json();
  assert.deepEqual(activity.map(({ who, action, title }) => [who, action, title]), [["Gwen", "order-shipped", `order ${number}`]]);
  await env.DB.prepare("UPDATE orders SET payment = 'waiting'").run();
  assert.equal((await admin("/orders/mark", { id, status: "delivered" })).status, 404);
  assert.equal((await admin("/orders/delete", { id })).status, 200);
  assert.equal((await overview()).orders.length, 0);
});

const stockOf = async (id) => (await overview()).products.find((product) => product.id === id).stock;
const setStock = (id, stock) => env.DB.prepare("UPDATE products SET stock = ? WHERE id = ?").bind(stock, id).run();
const tried = async (response) => [response.status, (await response.json()).error];

test("stock goes down with each order, and never below zero", async () => {
  await page("/");
  await setStock("airtag", 3);
  assert.match(await page("/shop/airtag/"), /Only 3 left/);
  assert.match(await page("/js/catalog.js"), /"left": 3/);
  // Together they want more than there are, at the same moment.
  const both = await Promise.all([order([{ id: "airtag", quantity: 2 }], 5800), order([{ id: "airtag", quantity: 2 }], 5800)]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 409]);
  assert.deepEqual([await stockOf("airtag"), (await overview()).orders.length], [1, 1]);
  // Nothing of an order is taken when one part of it isn't there.
  await setStock("dualsense", 5);
  assert.deepEqual(await tried(await order([{ id: "dualsense", quantity: 1 }, { id: "airtag", quantity: 2 }], 13299)), [409, "not-enough"]);
  assert.equal(await stockOf("dualsense"), 5);
  await order([{ id: "airtag", quantity: 1 }], 3499);
  assert.match(await page("/shop/airtag/"), /Sold out right now/);
  assert.deepEqual(await tried(await order([{ id: "airtag", quantity: 1 }], 3499)), [400, "check-bag"]);
  assert.equal(await stockOf("joy-con"), null, "nobody counts these");
});

test("an order that is never paid gives back its stock and its use of a code", async () => {
  await page("/");
  await setStock("airtag", 5);
  await admin("/discounts/add", { id: "five", kind: "amount", value: "5", most: "2" });
  assert.equal((await order([{ id: "airtag", quantity: 2 }], 5300, "FIVE")).status, 200);
  assert.equal((await order([{ id: "airtag", quantity: 1 }], 2999, "FIVE")).status, 200);
  const used = async () => (await overview()).discounts[0].used;
  assert.deepEqual([await stockOf("airtag"), await used()], [2, 2]);
  const [second, first] = (await overview()).orders;
  await env.DB.prepare("UPDATE orders SET payment = 'waiting', created_at = 1 WHERE id = ?").bind(first.id).run();
  await deleteOldOrders(env);
  assert.deepEqual([await stockOf("airtag"), await used(), (await overview()).orders.length], [4, 1, 1]);
  assert.equal((await admin("/orders/delete", { id: second.id })).status, 200);
  assert.equal((await overview()).orders.length, 0);
  assert.deepEqual([await stockOf("airtag"), await used()], [4, 1], "an order that went through keeps what it took");
});

test("the stock field changes the count only when it was touched", async () => {
  await page("/");
  const newPhoto = await addPhoto();
  const { id } = await (await admin("/products/save", { ...NEW, newPhoto, stock: "7" })).json();
  await setStock(id, 6); // one was ordered meanwhile
  await admin("/products/save", { ...NEW, id });
  assert.equal(await stockOf(id), 6);
  await admin("/products/save", { ...NEW, id, stock: "" });
  assert.equal(await stockOf(id), null);
  assert.equal((await (await admin("/products/save", { ...NEW, id, stock: "-1" })).json()).field, "stock");
});

test("a discount code works by its rules, and the shop works out the total itself", async () => {
  await page("/");
  const check = async (code) => tried(await send("POST", "/api/discounts", { body: { code } }));
  const asks = async () => (await (await send("GET", "/api/shop")).json()).codes;
  assert.equal(await asks(), false);
  assert.deepEqual(await (await admin("/discounts/add", { id: " welcome10 ", kind: "percent", value: "10%", least: "50", most: "2" })).json(), { id: "WELCOME10" });
  assert.equal(await asks(), true);
  assert.deepEqual(await (await send("POST", "/api/discounts", { body: { code: "Welcome10 " } })).json(), { code: "WELCOME10", percent: 10, amount: 0, least: 5000 });
  const two = [{ id: "airtag", quantity: 2 }], one = [{ id: "airtag", quantity: 1 }];
  assert.deepEqual(await tried(await order(two, 5800, "WELCOME10")), [409, "price-changed"], "the page has to show the discount");
  assert.deepEqual(await tried(await order(two, 5220)), [409, "price-changed"], "no code, no discount");
  assert.deepEqual(await tried(await order(two, 5220, "GUESS")), [409, "code-gone"]);
  assert.equal((await order(one, 3499, "WELCOME10")).status, 200, "too small an order, so it pays in full");
  const placed = await order(two, 5220, "WELCOME10");
  const key = new URL((await placed.json()).url, SITE).searchParams.get("key");
  const shown = await (await send("GET", `/api/orders?key=${key}`)).json();
  assert.deepEqual([shown.items, shown.code, shown.discount, shown.total], [5800, "WELCOME10", 580, 5220]);
  // One use is left, and two people want it.
  const both = await Promise.all([order(two, 5220, "WELCOME10"), order(two, 5220, "WELCOME10")]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [200, 409]);
  assert.deepEqual([await check("WELCOME10"), await asks()], [[404, "no-such-code"], false]);

  await admin("/discounts/add", { id: "PAUSE", kind: "amount", value: "2.50" });
  await admin("/discounts/pause", { id: "PAUSE", paused: true });
  assert.deepEqual(await check("PAUSE"), [404, "no-such-code"]);
  await admin("/discounts/pause", { id: "PAUSE", paused: false });
  await env.DB.prepare("UPDATE discounts SET ends_at = 5 WHERE code = 'PAUSE'").run();
  assert.deepEqual(await check("PAUSE"), [404, "no-such-code"]);
  const { latest } = await overview();
  assert.deepEqual(latest.slice(0, 2).map(({ action, title }) => [action, title]), [["discount-started", "PAUSE"], ["discount-paused", "PAUSE"]]);
  assert.equal((await send("POST", "/api/discounts", { body: {}, origin: "https://evil.example" })).status, 403);
});

test("a discount code's mistakes are named", async () => {
  const good = { id: "GOOD", kind: "percent", value: "10" };
  assert.equal((await admin("/discounts/add", { ...good, ends: "2999-12-31" })).status, 200);
  const wrong = { id: ["", "ab", "two words", "GOOD"], value: ["", "0", "91", "1.5", "ten", "1e1"], least: ["-1", "x"], most: ["0", "1.5"], ends: ["2020-01-01", "soon"] };
  for (const [field, values] of Object.entries(wrong)) for (const value of values) {
    const response = await admin("/discounts/add", { ...good, id: "OTHER", [field]: value });
    assert.deepEqual([response.status, (await response.json()).field], [400, field], `${field}: ${value}`);
  }
});

test("photos no product uses are deleted after a day", async () => {
  await page("/");
  const used = await addPhoto();
  await admin("/products/save", { ...NEW, newPhoto: used });
  await addPhoto();
  const count = async () => (await env.DB.prepare("SELECT id FROM product_photos").all()).results.map(({ id }) => id);
  const now = Math.floor(Date.now() / 1000);
  await deleteLoosePhotos(env, now);
  assert.equal((await count()).length, 2);
  await deleteLoosePhotos(env, now + 2 * 24 * 60 * 60);
  assert.deepEqual(await count(), [used]);
});

const visit = (path, { from = "", headers = {}, origin = SITE } = {}) =>
  worker.fetch(new Request(`${SITE}/api/visits`, { method: "POST", headers: { origin, "user-agent": "Mozilla/5.0", ...headers }, body: JSON.stringify({ path, from }) }), env, {});
const visitors = async (days = 7) => (await send("GET", `/api/account/admin/visitors?days=${days}`, { as: "gwen" })).json();

test("page views are counted by day, page and site, with nothing else kept", async () => {
  await page("/");
  for (const from of ["https://www.example.com/a?q=secret", "http://news.example/", `${SITE}/shop/`, "javascript:alert(1)", ""]) assert.equal((await visit("/shop/airtag/", { from })).status, 204);
  await visit("/help/");
  const { days, pages: seen, sources } = await visitors();
  assert.deepEqual([days.length, days.at(-1)], [7, { day: dayOf(Date.now()), views: 6 }]);
  assert.deepEqual(seen, [{ name: "/shop/airtag/", views: 5 }, { name: "/help/", views: 1 }]);
  assert.deepEqual(sources, [{ name: "example.com", views: 1 }, { name: "news.example", views: 1 }]);
  assert.equal((await overview()).views, 6);
});

test("programs, people who don't want to be counted and made-up pages aren't counted", async () => {
  await page("/");
  for (const headers of [{ dnt: "1" }, { "sec-gpc": "1" }, { "user-agent": "Googlebot/2.1" }]) assert.equal((await visit("/", { headers })).status, 204);
  await admin("/products/state", { id: "airtag", state: "hidden" });
  for (const path of ["/admin/", "/no-such-page/", "/shop/airtag/", "/shop/gold/", "/order/?key=abc", "", null]) assert.equal((await visit(path)).status, 204, path);
  assert.equal((await visit("/", { origin: "https://evil.example" })).status, 403);
  env.VISIT_RATE_LIMIT = { limit: async () => ({ success: false }) };
  assert.equal((await visit("/")).status, 429);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS count FROM visits").first()).count, 0);
});

test("every public page can be counted, a day has room for 100 sites, and counts go after 90 days", async () => {
  await page("/");
  const products = (await overview()).products.slice(0, 1);
  const shop = JSON.parse(readFileSync("content/shop.json", "utf8"));
  const paths = pages({ shop, products }, SITE).map(({ path }) => path).filter((path) => !["/admin/", "/404.html"].includes(path));
  for (const path of paths) await visit(path);
  assert.equal((await visitors()).days.at(-1).views, paths.length);
  for (let i = 0; i < 102; i++) await visit("/", { from: `https://site${i}.example/` });
  await visit("/", { from: "https://site1.example/" });
  const { results } = await env.DB.prepare("SELECT name, count FROM visits WHERE kind = 'source'").all();
  assert.equal(results.length, 100);
  assert.equal(results.find(({ name }) => name === "site1.example").count, 2);
  const add = (days) => env.DB.prepare("INSERT INTO visits VALUES (?, 'page', '/', 5)").bind(dayOf(Date.now() - days * 864e5)).run();
  await add(89);
  await add(90);
  await deleteOldVisits(env);
  assert.deepEqual((await visitors(90)).days[0].views, 5);
  assert.equal((await env.DB.prepare("SELECT COUNT(DISTINCT day) AS days FROM visits").first()).days, 2);
});

test("saved replies are added, changed and deleted, and the list of changes names them", async () => {
  const { id } = await (await admin("/replies/save", { name: " Late ", text: "Hi {name},\r\nsorry." })).json();
  assert.deepEqual((await overview()).replies, [{ id, name: "Late", text: "Hi {name},\nsorry." }]);
  for (const [field, body] of [["name", { name: "", text: "x" }], ["text", { name: "x", text: " " }], ["text", { name: "x", text: "x".repeat(2001) }]]) assert.equal((await (await admin("/replies/save", body)).json()).field, field);
  await admin("/replies/save", { id, name: "Very late", text: "Sorry." });
  assert.equal((await admin("/replies/save", { id: 999, name: "x", text: "x" })).status, 404);
  await admin("/exported");
  assert.deepEqual((await overview()).latest.map(({ action, title }) => [action, title]), [["list-downloaded", null], ["reply-changed", "Very late"], ["reply-added", "Very late"]]);
  await admin("/replies/delete", { id });
  assert.deepEqual((await overview()).replies, []);
});

test("the admin page's own sums: search words, first names, customers and spreadsheets", () => {
  assert.ok(matches("jose lee", ["Lee", null, "Jos\u00e9"]));
  assert.ok(!matches("rome", ["Pat Lee"]));
  assert.deepEqual([fillReply("Hi {name}!", " Pat Lee"), fillReply("Hi {name}!", "$& Lee"), fillReply("Hi {name}!", "")], ["Hi Pat!", "Hi $&!", "Hi there!"]);
  const orders = [{ email: "Pat@example.com", name: "Pat L", total: 500, payment: "paid", createdAt: 1 }, { email: "pat@example.com", name: "Pat", total: 300, payment: "none", createdAt: 2 }, { email: "x@example.com", name: "X", total: 900, payment: "waiting", createdAt: 9 }];
  const messages = [{ email: "pat@example.com", name: "Pat Lee", account: "pat", createdAt: 3 }, { email: "new@example.com", name: "New", createdAt: 4 }];
  assert.deepEqual(customersOf({ orders, messages }).map(({ name, account, orders: count, spent, messages: sent }) => [name, account, count, spent, sent]), [["New", "", 0, 0, 1], ["Pat Lee", "pat", 2, 800, 1]]);
  assert.equal(spreadsheet({ a: "A", b: "B" }, [{ a: '=HYPERLINK("x")', b: 'Say "hi"\nthere', c: "left out" }]), '\ufeff"A","B"\r\n"\'=HYPERLINK(""x"")","Say ""hi""\nthere"\r\n');
});

const sell = (way, tag = "") => admin("/selling", { way, tag });
const productForm = (product, more) => ({ ...product, ...product.rating, ...product.photo, details: "", amazon: product.asin, ...more });

test("with Amazon links, no page shows a price, a rating, a bag or a checkout", async () => {
  await page("/");
  assert.equal((await sell("affiliate")).status, 200);
  const content = { shop: JSON.parse(readFileSync("content/shop.json", "utf8")), products: (await overview()).products };
  const paths = pages(content, SITE).map(({ path }) => path).filter((path) => !["/admin/", "/404.html"].includes(path));
  for (const path of paths) {
    const response = await send("GET", path);
    if (["/bag/", "/checkout/"].includes(path)) { assert.equal(response.status, 404, path); continue; }
    const text = (await response.text()).replace(/<script type="application.*?<\/script>/gs, "");
    assert.equal(response.status, 200, path);
    assert.doesNotMatch(text, /\$\d|class="rating"|from [\d,]+\+ ratings|href="\/bag\/"|As an Amazon Associate|4\.5/, path);
  }
  for (const path of ["/sitemap.xml", "/js/catalog.js"]) assert.doesNotMatch(await page(path), /\/bag\/|"price"/, path);
  const shown = await page("/shop/airtag/");
  assert.match(shown, /href="https:\/\/www\.amazon\.com\/dp\/B0933BVK6T" rel="nofollow noopener">View on Amazon</);
  assert.equal((await order([{ id: "airtag", quantity: 1 }], 3499)).status, 404);
  await sell("demo");
  assert.equal(await page("/shop/airtag/"), readFileSync("public/shop/airtag/index.html", "utf8").replaceAll("https://shop.starlight-dogfood.me", SITE), "switching back leaves nothing behind");
  assert.deepEqual((await overview()).latest.map(({ action }) => action), ["shop-demo", "shop-affiliate"]);
});

test("once the owner has an Associates ID, every link carries it and every page says so", async () => {
  await page("/");
  for (const tag of ["shop", "shop-2", "a b-20", '"><b>-20']) assert.equal((await (await sell("affiliate", tag)).json()).field, "tag", tag);
  await sell("affiliate", " myshop-20 ");
  const airtag = (await overview()).products.find(({ id }) => id === "airtag");
  assert.equal((await admin("/products/save", productForm(airtag, { amazon: "https://www.amazon.com/Apple-AirTag/dp/b0abcd1234/ref=x?tag=other-20", why: "Because <i>keys</i>." }))).status, 200);
  const shown = await page("/shop/airtag/");
  assert.match(shown, /href="https:\/\/www\.amazon\.com\/dp\/B0ABCD1234\?tag=myshop-20" rel="sponsored nofollow noopener"/);
  assert.match(shown, /Because &#60;i&#62;keys/);
  for (const path of ["/", "/shop/", "/shop/airtag/", "/help/", "/privacy/", "/contact/"]) assert.match(await page(path), /As an Amazon Associate I earn from qualifying purchases\./, path);
});

test("a product can be added without a price for Amazon links, and stays out of the demo checkout until it has one", async () => {
  await page("/");
  const newPhoto = await addPhoto();
  const bare = { ...NEW, newPhoto, price: "", stars: "", count: "", source: "", link: "", date: "" };
  assert.equal((await (await admin("/products/save", bare)).json()).field, "price");
  await sell("affiliate");
  assert.equal((await (await admin("/products/save", { ...bare, stars: "4.7" })).json()).field, "count", "half a rating is a mistake");
  assert.equal((await admin("/products/save", bare)).status, 200);
  assert.equal((await send("GET", "/shop/kindle-paperwhite/")).status, 200);
  await sell("demo");
  assert.equal((await send("GET", "/shop/kindle-paperwhite/")).status, 404);
  assert.doesNotMatch(await page("/js/catalog.js"), /kindle/);
  assert.equal((await order([{ id: "kindle-paperwhite", quantity: 1 }], 599)).status, 400);
});

test("Amazon addresses are read, and others are refused", async () => {
  for (const text of ["B0ABCD1234", "b0abcd1234", "https://www.amazon.com/dp/B0ABCD1234", "amazon.com/gp/product/B0ABCD1234?th=1", "https://www.amazon.com/Some-Name/dp/B0ABCD1234/ref=sr_1_1"]) assert.equal(asinFrom(text), "B0ABCD1234", text);
  for (const text of ["https://amazon.com.evil.example/dp/B0ABCD1234", "https://evil.example/dp/B0ABCD1234", "https://amzn.to/abc", "https://www.amazon.com/", "javascript:alert(1)", "http://["]) assert.equal(asinFrom(text), null, text);
  assert.equal(amazonLink({ asin: "", maker: "Apple, 1st generation", name: "A&B" }, "x-20"), "https://www.amazon.com/s?k=Apple+A%26B&tag=x-20");
  assert.equal(amazonLink({ asin: "", maker: "Various makers", name: "USB-C cable" }, ""), "https://www.amazon.com/s?k=USB-C+cable");
  const airtag = (await overview()).products.find(({ id }) => id === "airtag");
  assert.equal((await (await admin("/products/save", productForm(airtag, { amazon: "https://amzn.to/abc" }))).json()).field, "amazon");
});

test("more products: the migration adds them to a shop that has products, and leaves a new one alone", async () => {
  const ids = async () => (await env.DB.prepare("SELECT id FROM products ORDER BY position").all()).results.map(({ id }) => id);
  await migrate("0007_more_products.sql");
  assert.deepEqual(await ids(), [], "a new shop fills itself from content/products.json");

  const all = (await overview()).products;
  const isNew = ({ price }) => price === 0;
  const added = all.filter(isNew);
  assert.ok(added.length > 0);
  await env.DB.prepare("DELETE FROM products WHERE price = 0").run();
  await env.DB.prepare("UPDATE products SET position = 50 WHERE id = 'airtag'").run();
  await env.DB.prepare("UPDATE products SET name = 'My own name' WHERE id = 'echo-dot'").run();
  await env.DB.prepare("UPDATE products SET asin = ''").run();
  await env.DB.prepare("UPDATE products SET asin = 'B0MYOWN123' WHERE id = 'dualsense'").run();
  await migrate("0007_more_products.sql");
  for (let times = 0; times < 2; times++) await migrate("0009_amazon_pages.sql");
  for (let times = 0; times < 2; times++) await migrate("0010_desks_and_chairs.sql");
  const now = (await overview()).products;
  assert.equal(now.length, all.length);
  assert.deepEqual(now.filter(isNew), added, "the same as in a new shop");
  assert.equal(now.findLastIndex((product) => !isNew(product)), all.length - added.length - 1, "they come last");
  assert.equal(now.find(({ id }) => id === "echo-dot").name, "My own name");
  const asins = (products) => Object.fromEntries(products.map(({ id, asin }) => [id, asin]));
  assert.deepEqual(asins(now), { ...asins(all), dualsense: "B0MYOWN123" }, "an address the owner saved stays");
});

test("more products: they show with Amazon links only", async () => {
  assert.doesNotMatch(await page("/shop/"), /raspberry-pi-5/);
  assert.equal((await send("GET", "/shop/raspberry-pi-5/")).status, 404);
  await env.DB.prepare("INSERT INTO settings (name, value) VALUES ('selling', 'affiliate')").run();
  assert.match(await page("/shop/"), /raspberry-pi-5/);
  assert.match(await page("/shop/raspberry-pi-5/"), /https:\/\/www\.amazon\.com\/dp\/B0CK2FCG1K"/);
});
