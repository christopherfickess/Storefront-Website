// Shopping from the first page to a paid demo order: a real browser against the real Worker and a throwaway local database.
// Stripe is played by a small server here. Nothing leaves this machine.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const PORT = 4534, BASE = `http://localhost:${PORT}`, STRIPE_PORT = 4535;
const SIGNING_SECRET = "pretend-signing-secret";
const folder = mkdtempSync(join(tmpdir(), "shopping-"));
const wrangler = "node_modules/wrangler/bin/wrangler.js";
const migrated = spawnSync(process.execPath, [wrangler, "d1", "migrations", "apply", "DB", "--local", "--persist-to", folder], { encoding: "utf8" });
assert.equal(migrated.status, 0, migrated.stderr);

let checkout; // what the site last sent to Stripe
let stripeWorks = true;
const stripe = createServer((request, response) => {
  let body = "";
  request.on("data", (part) => (body += part)).on("end", () => {
    checkout = new URLSearchParams(body);
    response.writeHead(stripeWorks ? 200 : 500, { "Content-Type": "application/json" }).end(JSON.stringify(stripeWorks ? { url: checkout.get("success_url") } : { error: { message: "pretend problem" } }));
  });
}).listen(STRIPE_PORT);

let server, log = "";
async function startSite(settings) {
  const values = Object.entries(settings).flatMap(([name, value]) => ["--var", `${name}:${value}`]);
  server = spawn(process.execPath, [wrangler, "dev", "--port", String(PORT), "--host", `localhost:${PORT}`, "--upstream-protocol", "http", "--persist-to", folder, "--show-interactive-dev-session=false", ...values], { stdio: ["ignore", "pipe", "pipe"] });
  for (const output of [server.stdout, server.stderr]) output.on("data", (part) => (log += part));
  for (let tries = 0; tries < 120; tries++) {
    if (await fetch(`${BASE}/api/shop`).then((response) => response.ok, () => false)) return;
    await new Promise((done) => setTimeout(done, 500));
  }
  throw new Error(`wrangler dev did not start\n${log}`);
}
async function stopSite() {
  const stopped = new Promise((done) => server.once("exit", done));
  server.kill();
  await stopped;
}
process.on("exit", () => { server?.kill(); rmSync(folder, { recursive: true, force: true }); });

const ok = (message) => console.log("ok " + message);
const getOrder = async (key) => (await fetch(`${BASE}/api/orders?key=${key}`)).json();
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
const errors = [];
const page = await browser.newPage();
page.setDefaultTimeout(10000);
page.on("pageerror", (error) => errors.push(error.message));
const keyInAddress = () => new URL(page.url()).searchParams.get("key");
const heading = (text) => page.locator("h1", { hasText: text }).waitFor();

async function addToBag(id) {
  await page.goto(`${BASE}/shop/${id}/`);
  await page.click("text=Add to bag");
  await page.locator("#added", { hasText: /bag/i }).waitFor();
}

try {
  await startSite({});
  // The first visit puts the products in the database, so every page after it is drawn from there.
  const [home, missing] = await Promise.all(["/", "/nothing-here/"].map((path) => fetch(BASE + path)));
  assert.match(home.headers.get("content-security-policy"), /script-src 'self';/);
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /isn't on the list/);
  assert.equal((await fetch(`${BASE}/order/`)).headers.get("referrer-policy"), "no-referrer");
  ok("pages carry the security headers, and a wrong address gets the 404 page");

  await page.goto(`${BASE}/shop/`);
  const visible = page.locator("#products .item:visible");
  const all = await visible.count();
  await page.click("button:has-text('Gaming')");
  const gaming = await visible.count();
  assert.ok(gaming > 0 && gaming < all);
  await page.click("button[data-category='']");
  await page.selectOption("#sort", "low");
  assert.match(await visible.first().innerText(), /AirTag/);
  ok("the list can be filtered and sorted");

  assert.equal(await page.locator("input[name=compare][value=airtag]").count(), 0); // nothing else of its kind
  await page.check("input[name=compare][value=dualsense]");
  assert.match(await page.locator("#compare-bar a").getAttribute("href"), /switch-pro-controller/); // one chosen compares with all of its kind
  await page.check("input[name=compare][value=joy-con]");
  await page.click("#compare-bar a");
  const table = page.locator(".compare");
  await table.locator("tr", { hasText: "Price" }).locator("td").nth(1).filter({ hasText: "$89.99" }).waitFor();
  await page.setViewportSize({ width: 320, height: 800 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "only the table scrolls sideways on a phone");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.click("text=Remove DualSense");
  await table.locator("thead th").nth(1).waitFor({ state: "detached" });
  await page.goBack();
  assert.equal(await table.locator("thead th").count(), 2);
  await page.goBack();
  await page.locator("#compare-bar a").waitFor();
  assert.equal(await page.locator("input[name=compare]:checked").count(), 2);
  ok("two products of one kind are compared side by side, and are still ticked after going back");

  await page.goto(`${BASE}/shop/mx-master-3s/`);
  await page.click("section:has-text('Goes well with') .card:has-text('Echo Dot')");
  await heading("Echo Dot");
  await page.locator("#seen .card", { hasText: "MX Master 3S" }).waitFor();
  await page.click(".zoom-button");
  const photo = page.locator(".zoom-photo");
  const width = async () => (await photo.boundingBox()).width;
  const small = await width();
  await photo.click();
  assert.ok((await width()) > small * 1.5);
  await page.keyboard.press("Escape");
  await photo.waitFor({ state: "detached" });
  await page.click("#seen button");
  assert.equal(await page.evaluate(() => localStorage.getItem("shortlist-seen")), null);
  ok("a product shows what goes with it and what was seen before, and its photo zooms");

  await page.keyboard.press("/");
  await page.locator("dialog input").pressSequentially("plasytation");
  await page.locator("dialog li", { hasText: "DualSense" }).waitFor(); // one pair of letters is the wrong way round
  await page.fill("dialog input", "earbuds app");
  await page.keyboard.press("Enter");
  await heading("AirPods Pro 3");
  await page.waitForLoadState("domcontentloaded"); // until the script runs, the link goes to the list
  await page.click("#search-link");
  await page.fill("dialog input", "travel");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await heading("Travel bag");
  await page.waitForLoadState("domcontentloaded");
  await page.click("#search-link");
  await page.click("dialog .chips button:has-text('On the go')");
  await page.locator("dialog [role=status]", { hasText: "products" }).waitFor();
  assert.match(await page.locator("dialog li:visible").allInnerTexts().then((all) => all.join()), /AirTag/);
  await page.click("dialog [aria-label=Close]");
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.goto(`${BASE}/guides/`);
  await page.click("a:has-text('Which controller')");
  await page.click("article a:has-text('DualSense')");
  await heading("DualSense");
  await page.click("text=Read more >> a");
  await heading("Which controller");
  ok("the search finds products and setups while you type, also with a typing mistake");

  await page.goto(`${BASE}/setups/`);
  await page.click("a:has-text('Travel bag')");
  await heading("Travel bag");
  await page.waitForLoadState("domcontentloaded"); // until the script runs, a tick doesn't change the address
  await page.check("input[value=airtag]");
  await page.check("input[value=airpods-pro-3]");
  await page.locator("#chosen", { hasText: "$278.00" }).waitFor();
  const shared = page.url();
  assert.match(shared, /\/setups\/travel-bag\/\?parts=airtag,airpods-pro-3$/);
  const friend = await browser.newPage();
  await friend.goto(`${shared},gold`);
  await friend.locator("#setup-status", { hasText: "One part of this setup" }).waitFor();
  assert.equal(await friend.locator("input:checked").count(), 2);
  await friend.click("#setup-save");
  await friend.locator("#setup-status", { hasText: "Sign in" }).waitFor();
  await friend.click("#setup-bag");
  await friend.goto(`${BASE}/bag/`);
  await friend.locator("#sums", { hasText: "$278.00" }).waitFor();
  await friend.close();
  ok("a setup is shared by its address, and goes into the bag in one go");

  await addToBag("airtag");
  await page.goto(`${BASE}/bag/`);
  await page.locator("#sums", { hasText: "$34.99" }).waitFor();
  await page.click("#lines button[aria-label^='One more']");
  await page.locator("#sums", { hasText: "$58.00" }).waitFor();
  ok("the bag adds up, and delivery is free from $50");

  // On a slow connection the button waits for the page's script. The browser would put the details in the address.
  await page.route("**/js/checkout.js", async (route) => { await new Promise((done) => setTimeout(done, 1000)); await route.continue(); }, { times: 1 });
  await page.click("text=Check out");
  await page.click("#place");
  assert.match(await page.innerText("#email-error"), /email address/);
  await page.click("#sample");
  await Promise.all([page.waitForURL("**/order/?key=*"), page.click("text=Place demo order")]);
  await heading("Thanks, Sam");
  const first = await getOrder(keyInAddress());
  assert.deepEqual([first.number, first.total, first.payment, first.status], [1001, 5800, "none", "ordered"]);
  assert.ok(!JSON.stringify(first).includes("Example"), "the street and email address stay private");
  assert.equal(await page.innerText("#bag-count"), "");
  ok("without Stripe the demo order is saved, and the bag is empty again");
  await stopSite();

  await startSite({ STRIPE_URL: `http://localhost:${STRIPE_PORT}`, STRIPE_SECRET_KEY: "sk_test_pretend", STRIPE_WEBHOOK_SECRET: SIGNING_SECRET });
  await addToBag("airtag");
  await page.goto(`${BASE}/checkout/`);
  await page.click("#sample");
  await Promise.all([page.waitForURL("**/order/?key=*"), page.click("text=Continue to test payment")]);
  await heading("Waiting for the test payment");
  const key = keyInAddress();
  assert.deepEqual([0, 1].map((index) => checkout.get(`line_items[${index}][price_data][unit_amount]`)), ["2900", "599"]);
  assert.equal(checkout.get("metadata[order]"), key);
  ok("a test payment starts at Stripe with the right amounts");

  const notify = (event, secret = SIGNING_SECRET) => {
    const body = JSON.stringify(event), time = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", secret).update(`${time}.${body}`).digest("hex");
    return fetch(`${BASE}/api/stripe-webhook`, { method: "POST", headers: { "stripe-signature": `t=${time},v1=${signature}` }, body });
  };
  const paid = { type: "checkout.session.completed", livemode: false, data: { object: { payment_status: "paid", metadata: { order: key } } } };
  assert.equal((await notify(paid, "someone else's secret")).status, 400);
  assert.equal((await getOrder(key)).payment, "waiting");
  assert.equal((await notify(paid)).status, 200);
  assert.equal((await notify(paid)).status, 200);
  await heading("Thanks, Sam");
  assert.equal((await getOrder(key)).payment, "paid");
  ok("Stripe's signed notice marks the order paid, and a forged one is refused");

  stripeWorks = false;
  await addToBag("dualsense");
  await page.goto(`${BASE}/checkout/`);
  await page.click("#sample");
  await page.click("text=Continue to test payment");
  await page.locator("#message", { hasText: "nothing was ordered" }).waitFor();
  assert.equal((await getOrder(checkout.get("metadata[order]"))).error, "not-found");
  assert.equal(await page.innerText("#bag-count"), "1");
  ok("when Stripe doesn't answer nothing is ordered, and the bag stays full");

  assert.deepEqual(errors, []);
} catch (error) {
  console.error(log.slice(-3000));
  throw error;
} finally {
  await browser.close();
  stripe.close();
  server?.kill();
}
console.log("shopping checks passed");
process.exit(0);
