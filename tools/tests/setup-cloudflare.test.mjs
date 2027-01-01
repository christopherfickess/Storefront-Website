// Tests for tools/setup-cloudflare.mjs against a fake Cloudflare and Stripe. Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkStripeKey, setUpCloudflare, setUpStripe } from "../setup-cloudflare.mjs";

const BOT_CHECK = { sitekey: "site-key", secret: "bot-secret" };

function fakeCloudflare({ widgetsWork = true, emailWorks = true, inbox = "owner@inbox.example", zones = [{ id: "zone1", account: { id: "account1" } }], secrets } = {}) {
  const senders = [], inboxes = [], databases = [], widgets = [], warnings = [];
  const call = async (path, body) => {
    const { pathname } = new URL(path, "https://fake");
    if (pathname === "/zones") return zones;
    if (pathname.endsWith("/d1/database")) return body ? databases.push(body) : databases;
    if (pathname.includes("/challenges/widgets")) {
      if (!widgetsWork) throw new Error("no permission");
      if (body) widgets.push({ ...body, sitekey: "site-key" });
      return body || pathname.endsWith("/site-key") ? BOT_CHECK : widgets;
    }
    if (pathname.includes("/email/")) {
      if (!emailWorks) throw new Error("no permission");
      const list = pathname.endsWith("/subdomains") ? senders : inboxes;
      if (!body) return list;
      list.push({ ...body, enabled: true });
      return list.at(-1);
    }
    if (secrets) return secrets;
    throw Object.assign(new Error("not found"), { status: 404 }); // the site was never deployed
  };
  return { senders, inboxes, databases, widgets, warnings, run: () => setUpCloudflare({ call, domain: "site.example", host: "shop.site.example", worker: "site", database: "site-db", inbox, log: () => {}, warn: (text) => warnings.push(text) }) };
}

test("setup: the database and the bot check are created once", async () => {
  const { databases, widgets, run } = fakeCloudflare();
  assert.deepEqual(await run(), { accountId: "account1", siteSecrets: [], botCheck: BOT_CHECK });
  assert.deepEqual((await run()).botCheck, BOT_CHECK);
  assert.deepEqual(widgets.map(({ domains }) => domains), [["shop.site.example"]]);
  assert.deepEqual(databases, [{ name: "site-db" }]);
});

test("setup: it finds the secrets a deployed site has, and stops without the domain", async () => {
  assert.deepEqual((await fakeCloudflare({ secrets: [{ name: "A" }] }).run()).siteSecrets, ["A"]);
  await assert.rejects(fakeCloudflare({ zones: [] }).run(), /can't see site\.example/);
});

test("setup: without the permission for the bot check the deploy goes on with a warning", async () => {
  const { warnings, run } = fakeCloudflare({ widgetsWork: false });
  assert.equal((await run()).botCheck, undefined);
  assert.match(warnings.join(), /Turnstile/);
});

test("setup: email is set up once, never prints the inbox, and its problems don't stop the deploy", async () => {
  const { senders, inboxes, warnings, run } = fakeCloudflare();
  await run();
  await run();
  assert.deepEqual([senders.length, senders[0].name, inboxes.length], [1, "site.example", 1]);
  assert.match(warnings[0], /One click left/);
  assert.ok(!warnings.join().includes("owner@inbox"));
  for (const options of [{ inbox: undefined }, { emailWorks: false }]) {
    const site = fakeCloudflare(options);
    assert.equal((await site.run()).accountId, "account1");
    assert.equal(site.warnings.length, 1);
  }
});

test("setup: only Stripe's test keys are accepted", () => {
  for (const key of [undefined, "", "sk_test_1", "rk_test_1"]) checkStripeKey(key);
  for (const key of ["sk_live_1", "rk_live_1", "something"]) assert.throws(() => checkStripeKey(key), /not a test key/);
});

test("setup: Stripe is told where to send notices once, and again if the secret was lost", async () => {
  const url = "https://shop.site.example/api/stripe-webhook";
  const run = async (data, siteHasSecret) => {
    const calls = [];
    const call = async (method, path) => { calls.push(`${method} ${path.split("?")[0]}`); return method === "GET" ? { data } : { secret: "whsec" }; };
    return { secret: await setUpStripe({ call, host: "shop.site.example", siteHasSecret, log: () => {} }), calls };
  };
  assert.deepEqual(await run([], false), { secret: "whsec", calls: ["GET /webhook_endpoints", "POST /webhook_endpoints"] });
  assert.deepEqual(await run([{ id: "we_1", url }], true), { secret: undefined, calls: ["GET /webhook_endpoints"] });
  assert.deepEqual((await run([{ id: "we_1", url }], false)).calls, ["GET /webhook_endpoints", "DELETE /webhook_endpoints/we_1", "POST /webhook_endpoints"]);
});
