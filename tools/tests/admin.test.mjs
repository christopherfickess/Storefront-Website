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
import { deleteLoosePhotos } from "../../worker/shop.js";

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

before(async () => {
  platform = await getPlatformProxy({ persist: { path: folder }, remoteBindings: false });
  for (const file of readdirSync("migrations").sort()) {
    const statements = readFileSync(join("migrations", file), "utf8").replace(/^--.*$/gm, "").split(";").map((text) => text.trim()).filter(Boolean);
    await platform.env.DB.batch(statements.map((text) => platform.env.DB.prepare(text)));
  }
});
after(async () => {
  await platform.dispose();
  rmSync(folder, { recursive: true });
});

const always = { limit: async () => ({ success: true }) };
// Every test starts with an empty shop database and two accounts: Gwen is an admin, and Pat isn't.
beforeEach(async () => {
  env = { DB: platform.env.DB, ASSETS, ACCOUNT_RATE_LIMIT: always, ORDER_RATE_LIMIT: always, LOOKUP_RATE_LIMIT: always };
  const now = Math.floor(Date.now() / 1000);
  const run = (sql) => env.DB.prepare(sql);
  await env.DB.batch([
    ...["users", "orders", "products", "product_photos", "admin_activity"].map((table) => run(`DELETE FROM ${table}`)),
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
const order = (lines, total) => send("POST", "/api/orders", { body: { email: "sam@example.com", name: "Sam", street: "1 Street", city: "Tulsa", state: "OK", zip: "74103", lines, total } });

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
  const body = { id: "airtag", name: airtag.name, maker: airtag.maker, category: airtag.category, price: "19.99", description: airtag.description, details: airtag.details.map(({ name, value }) => `${name}: ${value}`).join("\n"), ...airtag.rating, ...airtag.photo };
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
