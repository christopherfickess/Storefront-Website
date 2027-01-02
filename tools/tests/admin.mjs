// The admin page from start to finish in a real browser: adding an admin, adding a product with a photo, changing and
// hiding one, following an order until it is delivered, and answering a message. Runs against the real Worker and a throwaway local
// database, and nothing leaves this machine. SHOTS=folder saves screenshots.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const PORT = 4538, BASE = `http://localhost:${PORT}`;
const folder = mkdtempSync(join(tmpdir(), "admin-"));
const wrangler = "node_modules/wrangler/bin/wrangler.js";
const migrated = spawnSync(process.execPath, [wrangler, "d1", "migrations", "apply", "DB", "--local", "--persist-to", folder], { encoding: "utf8" });
assert.equal(migrated.status, 0, migrated.stderr);
const until = async (what, check) => {
  for (let i = 0; i < 240; i++) { const found = await check(); if (found) return found; await new Promise((r) => setTimeout(r, 250)); }
  throw new Error(`Waited too long for ${what}`);
};
// Stands in for Resend, which sends the emails about accounts.
const clientEmails = [];
const resend = createServer((request, response) => {
  let body = "";
  request.on("data", (part) => (body += part)).on("end", () => { clientEmails.push(JSON.parse(body)); response.setHeader("content-type", "application/json"); response.end('{"id":"1"}'); });
}).listen(4539);
const pinFor = (address) => until(`a PIN for ${address}`, () => clientEmails.find(({ to, subject }) => to[0] === address && subject.includes("is your PIN"))?.subject.slice(0, 6));

const server = spawn(process.execPath, [wrangler, "dev", "--port", String(PORT), "--host", `localhost:${PORT}`, "--upstream-protocol", "http", "--persist-to", folder, "--var", "CONTACT_TO:inbox@example.com", "--var", "REPLIES_ON:yes", "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:http://localhost:4539/", "--show-interactive-dev-session=false"], { stdio: "ignore" });
process.on("exit", () => { server.kill(); rmSync(folder, { recursive: true, force: true }); });
await until("wrangler dev", async () => { try { return (await fetch(`${BASE}/api/account`)).ok; } catch { return false; } });

const ok = (message) => console.log("ok " + message);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
let addresses = 0;

// A person with a browser of their own, signed up with a passkey and a confirmed email address.
async function person(name) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  // Every request counts towards one visitor's limit of 30 a minute, and this run is faster than any person.
  const newAddress = () => context.setExtraHTTPHeaders({ "cf-connecting-ip": `10.1.0.${++addresses}` });
  await newAddress();
  const heading = (text) => page.locator("main h2", { hasText: text }).first().waitFor();
  const status = (text) => page.locator(".account-status, .form-error, .field-error", { hasText: text }).first().waitFor().catch(async () => { throw new Error(`Expected "${text}", but the page says "${(await page.locator(".account-status, .form-error, .field-error").allTextContents()).join(" ")}"`); });
  const email = `${name.toLowerCase()}@example.com`;
  await page.goto(`${BASE}/account/#sign-up`);
  await page.fill("[name=username]", name);
  await page.fill("[name=email]", email);
  await page.click("[data-action=passkey]");
  await heading("Save your backup codes");
  await page.check("[data-form=saved] input");
  await page.click("[data-form=saved] button");
  await page.fill("[name=code]", await pinFor(email));
  await page.click("[data-form=email-pin] [type=submit]");
  await status("address is confirmed");
  return { page, heading, status, newAddress, close: async () => { assert.deepEqual(errors, []); await context.close(); } };
}
async function shot(page, name, { width = 1280 } = {}) {
  if (!process.env.SHOTS) return;
  await page.setViewportSize({ width, height: 900 });
  await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
}
const noSidewaysScroll = async (page) => {
  await page.setViewportSize({ width: 390, height: 800 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "the page fits a phone");
  await page.setViewportSize({ width: 1280, height: 900 });
};
const axeSource = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
async function accessible(page) {
  // A button that lands under the mouse changes color for a moment, and can't be measured then.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(400);
  await page.evaluate(axeSource);
  const { violations } = await page.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }));
  assert.deepEqual(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(", ")}`), []);
}

try {
  const [gwen, pat] = await Promise.all([person("Gwen"), person("Pat")]);
  const { page, heading, status, newAddress } = gwen;
  const look = async (name) => { await accessible(page); await noSidewaysScroll(page); await shot(page, name); await shot(page, `${name}-phone`, { width: 390 }); };
  {
    // To everyone, the page is one that doesn't exist, whether or not they are signed in.
    const open = async ({ request }, path) => { const response = await request.get(BASE + path, { maxRedirects: 0 }); return [response.status(), await response.text(), response.headers()["content-security-policy"]]; };
    const missing = await open(pat.page.context(), "/nothing-here/");
    assert.equal(missing[0], 404);
    assert.ok(missing[2]);
    const stranger = await browser.newContext();
    for (const context of [stranger, pat.page.context(), page.context()]) for (const path of ["/admin", "/admin/", "/admin/index.html"]) assert.deepEqual(await open(context, path), missing, path);
    await stranger.close();
    // The workflow adds admins by username, however it is capitalised.
    const admins = (action, username) => {
      writeFileSync(join(folder, "event.json"), JSON.stringify({ inputs: { action, username } }));
      return spawnSync(process.execPath, ["tools/admins.mjs", "--local", "--persist-to", folder], { encoding: "utf8", env: { ...process.env, GITHUB_EVENT_PATH: join(folder, "event.json") } });
    };
    for (const wrong of ["nobody-here", "x' OR '1'='1", ""]) assert.equal(admins("add", wrong).status, 1, wrong);
    for (const [action, count] of [["add", 1], ["remove", 0], ["add", 1]]) {
      const { status: exit, stdout, stderr } = admins(action, " gwen ");
      assert.equal(exit, 0, stdout + stderr);
      assert.match(stdout, new RegExp(`Admins now: ${count}`));
      assert.ok(!/gwen/i.test(stdout.replace(/::add-mask::.*/g, "") + stderr), "the log doesn't name the admin");
    }
    await pat.page.goto(`${BASE}/account/`);
    await pat.heading("Saved for later");
    assert.equal(await pat.page.locator("text=Admin page").count(), 0);
    await page.goto(`${BASE}/account/`);
    await page.click("text=Admin page");
    await heading("Overview");
    await page.click(".admin-tabs a[href='#orders']");
    await page.locator("text=No orders yet").waitFor();
    ok("only an admin added from the repository gets in");
  }
  let placed; // the page of the first order
  {
    await newAddress();
    await page.click(".admin-tabs a[href='#products']");
    await heading("Products");
    await page.click("text=Add a product");
    await page.click("[data-form=product] [type=submit]");
    await page.locator("#product-name-error").waitFor();
    // A wide picture, made here.
    const picture = await page.evaluate(() => { const canvas = document.createElement("canvas"); canvas.width = 600; canvas.height = 300; const context = canvas.getContext("2d"); context.fillStyle = "#1f6f8b"; context.fillRect(40, 40, 520, 220); return canvas.toDataURL("image/png").split(",")[1]; });
    await page.setInputFiles("[data-photo]", { name: "speaker.png", mimeType: "image/png", buffer: Buffer.from(picture, "base64") });
    await status("Photo ready");
    const values = { name: "Desk Speaker", price: "49.99", maker: "Test Audio", category: "Audio", description: "A small speaker for a desk.", details: "Battery: 10 hours\nWeight: 1 lb", stars: "4.6", count: "2,100+ ratings", source: "Example News", date: "May 2026", link: "https://example.com/report", alt: "A teal speaker" };
    for (const [name, value] of Object.entries(values)) await page.fill(`[data-form=product] [name=${name}]`, value);
    await page.click("[data-form=product] [type=submit]");
    await status("Added.");
    await heading("Desk Speaker");
    await look("product");
    await pat.page.goto(`${BASE}/shop/desk-speaker/`);
    assert.ok(await pat.page.locator(".product .tile img").evaluate(async (image) => { await image.decode(); return image.naturalWidth > 0; }), "the uploaded photo shows");
    await pat.page.click("text=Add to bag");
    await pat.page.goto(`${BASE}/bag/`);
    await pat.page.locator("#sums", { hasText: "$55.98" }).waitFor();
    await shot(pat.page, "bag");
    ok("a product with a photo is added, and can be bought at once");
  }
  {
    await newAddress();
    await pat.page.goto(`${BASE}/checkout/`);
    await pat.page.click("#sample");
    await page.fill("[data-form=product] [name=price]", "59");
    // Leaving with changes needs a second press.
    await page.click(".admin-tabs a[href='#products']");
    await status("changes that aren't saved");
    await page.click("[data-form=product] [type=submit]");
    await status("Saved.");
    await pat.page.click("#place");
    await pat.page.locator("#message", { hasText: "A price in your bag changed" }).waitFor();
    await pat.page.reload();
    await pat.page.locator("#sums", { hasText: "$59.00" }).first().waitFor();
    await pat.page.click("#sample");
    await Promise.all([pat.page.waitForURL("**/order/?key=*"), pat.page.click("#place")]);
    await pat.page.locator("h1", { hasText: "Thanks, Sam" }).waitFor();
    placed = pat.page.url();
    ok("a price that changes during a checkout is shown before the order goes through");
  }
  {
    await Promise.all([newAddress(), pat.newAddress()]);
    await page.click(".admin-tabs a[href='#discounts']");
    await heading("Discount codes");
    for (const [name, value] of Object.entries({ id: "welcome10", value: "10", least: "50", most: "1" })) await page.fill(`[data-form=discount] [name=${name}]`, value);
    await page.click("[data-form=discount] [type=submit]");
    await status("WELCOME10 works now.");
    await look("discounts");
    await page.goto(`${BASE}/admin/#product=desk-speaker`);
    await page.fill("[data-form=product] [name=stock]", "2");
    await page.click("[data-form=product] [type=submit]");
    await status("Saved.");
    await pat.page.goto(`${BASE}/shop/desk-speaker/`);
    await pat.page.locator("text=Only 2 left").waitFor();
    for (let times = 0; times < 4; times++) await pat.page.click("[aria-label='One more']");
    await pat.page.click("text=Add to bag");
    await pat.page.goto(`${BASE}/checkout/`);
    await pat.page.locator("#sums", { hasText: "2 × Desk Speaker" }).waitFor();
    await pat.page.click("#sample");
    await pat.page.fill("#code", "nope");
    await pat.page.click("#place");
    await pat.page.locator("#code-said", { hasText: "doesn't work" }).waitFor();
    await pat.page.fill("#code", "welcome10");
    await pat.page.click("#place");
    await pat.page.locator("#message", { hasText: "in your total now" }).waitFor();
    await pat.page.locator("#sums", { hasText: "$106.20" }).waitFor(); // 10% off 2 × $59
    await accessible(pat.page);
    await noSidewaysScroll(pat.page);
    await shot(pat.page, "checkout");
    await Promise.all([pat.page.waitForURL("**/order/?key=*"), pat.page.click("#place")]);
    await pat.page.locator("#details", { hasText: "Discount WELCOME10" }).waitFor();
    await pat.page.goto(`${BASE}/shop/desk-speaker/`);
    await pat.page.locator("text=Sold out right now").waitFor();
    await page.goto(`${BASE}/admin/#overview`);
    await page.locator(".admin-tiles", { hasText: "running low or sold out" }).waitFor();
    await page.goto(`${BASE}/admin/#orders=2`);
    await page.locator("#order-2", { hasText: "Discount, WELCOME10" }).waitFor();
    await page.click("#order-2 summary");
    await page.click("#order-2 [data-form^=delete] button");
    await status("is deleted");
    await pat.page.goto(placed);
    ok("a discount code takes money off, and the last ones sell out");
  }
  {
    await newAddress();
    await page.click(".admin-tabs a[href='#overview']");
    await heading("Overview");
    await page.locator("li", { hasText: "Added Desk Speaker" }).waitFor();
    await look("overview");
    await page.click("text=Order 1001, Sam Sample");
    await heading("Orders");
    for (const step of ["packed", "shipped", "delivered"]) {
      if (step === "shipped") await look("orders");
      await page.click(`text=Mark as ${step}`);
      await status(`Order 1001 is ${step}.`);
    }
    await pat.page.reload();
    await pat.page.locator(".track [aria-current]", { hasText: "Delivered" }).waitFor();
    ok("an order moves along, and its page follows");
  }
  {
    await Promise.all([newAddress(), pat.newAddress()]);
    await pat.page.click("text=Ask about this order");
    await pat.page.locator("[name=order]").waitFor();
    assert.deepEqual([await pat.page.inputValue("[name=order]"), await pat.page.inputValue("[name=email]")], ["1001", "pat@example.com"]);
    await accessible(pat.page);
    await noSidewaysScroll(pat.page);
    await shot(pat.page, "contact");
    await pat.page.fill("[name=name]", "Pat Lee");
    await pat.page.fill("[name=message]", "Where is <b>my speaker</b>?");
    await pat.page.click("[data-form=contact] [type=submit]");
    await pat.heading("Your message is sent");
    await page.click(".admin-tabs a[href='#messages']");
    await heading("Messages");
    await page.locator(".talk-text", { hasText: "Where is <b>my speaker</b>?" }).waitFor();
    // A saved reply starts the answer, and what is typed stays.
    await page.click(".admin-tabs a[href='#replies']");
    await heading("Saved replies");
    await page.fill("[data-form=new-reply] [name=name]", "Doorstep");
    await page.fill("[data-form=new-reply] [name=text]", "Hi {name}, it is on your doorstep.");
    await page.click("[data-form=new-reply] [type=submit]");
    await status("Reply saved.");
    await page.click("text=Add Order on its way");
    await status("Reply saved.");
    await look("replies");
    await page.click(".admin-tabs a[href='#messages']");
    await heading("Messages");
    await page.click("summary:has-text('Reply')");
    await page.selectOption("[data-form=answer-0] [data-reply]", { label: "Order on its way" });
    await page.selectOption("[data-form=answer-0] [data-reply]", { label: "Doorstep" });
    assert.equal(await page.inputValue("[data-form=answer-0] textarea"), "Hi Pat, it is on your doorstep.");
    await page.click("[data-form=answer-0] [type=submit]");
    await status("Sent to Pat Lee.");
    assert.ok(clientEmails.some(({ to, subject }) => to[0] === "pat@example.com" && subject === "Your message to Shortlist"));
    await pat.page.click("text=See your messages");
    await pat.page.locator(".talk-entry", { hasText: "it is on your doorstep." }).waitFor();
    await shot(pat.page, "account");
    await pat.page.fill("[data-form=talk-0] textarea", "Found it, thanks!");
    await pat.page.click("[data-form=talk-0] [type=submit]");
    await pat.status("Sent.");
    await accessible(pat.page);
    await page.goto(`${BASE}/admin/#overview`);
    await heading("Overview");
    await page.click("text=Message from Pat Lee");
    await page.locator(".talk-entry", { hasText: "Found it, thanks!" }).waitFor();
    await look("messages");
    await page.click("text=Mark as answered");
    await status("Marked as answered.");
    ok("a message about an order is answered from the admin page, read in the account, and answered back");
  }
  {
    await newAddress();
    const visitor = await browser.newContext({ userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36" });
    const visitorPage = await visitor.newPage();
    for (const path of ["/", "/shop/", "/shop/"]) {
      const counted = visitorPage.waitForResponse("**/api/visits");
      await visitorPage.goto(BASE + path);
      assert.equal((await counted).status(), 204);
    }
    await visitor.close();
    await page.click(".admin-tabs a[href='#visitors']");
    await heading("Visitors");
    await page.locator("h3", { hasText: "3 page views in 30 days" }).waitFor();
    await page.locator(".visit-table tr", { hasText: "/shop/" }).first().waitFor();
    await look("visitors");
    await page.click("text=7 days");
    await page.locator("h3", { hasText: "3 page views in 7 days" }).waitFor();
    await page.click(".admin-tabs a[href='#search']");
    await heading("Search");
    await page.fill("[data-search]", "sam delivered");
    await page.locator("[data-count]", { hasText: "1 result." }).waitFor();
    await look("search");
    const [file] = await Promise.all([page.waitForEvent("download"), page.click("[data-action=download-orders]")]);
    assert.match(file.suggestedFilename(), /^shortlist-orders-[\d-]+\.csv$/);
    const text = readFileSync(await file.path(), "utf8");
    assert.ok(text.includes('"1001"') && text.includes("1 x Desk Speaker") && text.includes('"59.00"'), text);
    await status("Downloaded.");
    await page.click("text=Order 1001, Sam Sample");
    await heading("Orders");
    ok("visits are counted, and orders are found and downloaded");
  }
  {
    await Promise.all([newAddress(), pat.newAddress()]);
    await page.goto(`${BASE}/admin/#products`);
    await heading("Products");
    await page.click("text=How the shop sells");
    await heading("How the shop sells");
    await page.check("[value=affiliate]");
    await look("selling");
    await page.click("[data-form=selling] [type=submit]");
    await status("The shop links to Amazon now.");
    await page.goto(`${BASE}/admin/#product=airtag`);
    await heading("AirTag");
    await page.fill("[name=amazon]", "https://www.amazon.com/Some-Name/dp/B0ABCD1234/ref=sr_1_1");
    await page.fill("[name=why]", "It is small enough to forget about, which is the point of it.");
    await page.click("[data-form=product] [type=submit]");
    await status("Saved.");
    const visitor = pat.page;
    for (const [path, name] of [["/", "affiliate-home"], ["/shop/", "affiliate-list"], ["/shop/airtag/", "affiliate-product"], ["/help/"], ["/privacy/"], ["/security/"], ["/contact/"], ["/account/"]]) {
      await visitor.goto(BASE + path);
      await visitor.locator("h1").waitFor();
      await accessible(visitor);
      await noSidewaysScroll(visitor);
      if (name) { await shot(visitor, name); await shot(visitor, `${name}-phone`, { width: 390 }); }
    }
    await visitor.goto(`${BASE}/shop/`);
    await visitor.click("[data-category=Audio]");
    await visitor.locator("#count", { hasText: "products shown" }).waitFor({ state: "attached" });
    await visitor.goto(`${BASE}/shop/airtag/`);
    assert.equal(await visitor.getAttribute(".amazon a", "href"), "https://www.amazon.com/dp/B0ABCD1234");
    await visitor.click("#save");
    await visitor.locator("#saved", { hasText: "Saved." }).waitFor();
    await visitor.goto(`${BASE}/account/`);
    await visitor.locator(".saved-product", { hasText: "AirTag" }).waitFor();
    assert.ok(!(await visitor.textContent(".saved-product")).includes("$"));
    await page.goto(`${BASE}/admin/#selling`);
    await heading("How the shop sells");
    await page.fill("[name=tag]", "myshop-20");
    await page.click("[data-form=selling] [type=submit]");
    await status("Saved.");
    await visitor.goto(`${BASE}/shop/airtag/`);
    assert.equal(await visitor.getAttribute(".amazon a", "href"), "https://www.amazon.com/dp/B0ABCD1234?tag=myshop-20");
    await accessible(visitor);
    await shot(visitor, "affiliate-product-with-id");
    await page.check("[value=demo]");
    await page.click("[data-form=selling] [type=submit]");
    await status("The shop has its demo checkout.");
    ok("the shop switches to Amazon links and back");
  }
  {
    await newAddress();
    await page.goto(`${BASE}/admin/#products`);
    await heading("Products");
    await page.click("[aria-label='Move Desk Speaker up']");
    await status("Desk Speaker moved up.");
    await look("products");
    await page.click("text=Desk Speaker");
    await page.click("text=Hide from the shop");
    await status("hidden");
    assert.equal((await fetch(`${BASE}/shop/desk-speaker/`)).status, 404);
    await page.click("summary:text('Delete this product')");
    await page.click("[data-form=delete] [type=submit]");
    await status("Desk Speaker is deleted.");
    await page.click(".admin-tabs a[href='#activity']");
    await heading("Activity");
    const log = await page.textContent(".admin-wide");
    for (const text of ["Added a product (deleted since)", "Deleted a product", "Delivered order 1001", "An admin was added on GitHub", "Saved the reply Doorstep", "Downloaded a spreadsheet"]) assert.ok(log.includes(text), text);
    await look("activity");
    await page.evaluate(() => fetch("/api/account/sign-out", { method: "POST", body: "{}" })); // in another tab
    await page.click(".admin-tabs a[href='#orders']");
    await heading("You're signed out");
    assert.equal((await page.goto(`${BASE}/admin/`)).status(), 404);
    ok("products are moved, hidden and deleted, changes are listed, and signing out closes the page");
  }
  await Promise.all([gwen.close(), pat.close()]);
} finally { await browser.close(); server.kill(); resend.close(); }
console.log("admin checks passed");
process.exit(0);
