// Tests for tools/setup-cloudflare.mjs against a fake Cloudflare and Stripe. Run: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkStripeKey, setUpCloudflare, setUpStripe } from "../setup-cloudflare.mjs";

function fakeCloudflare({ zones = [{ id: "zone1", account: { id: "account1" } }], secrets } = {}) {
  const databases = [];
  const call = async (path, body) => {
    const { pathname } = new URL(path, "https://fake");
    if (pathname === "/zones") return zones;
    if (pathname.endsWith("/d1/database")) return body ? databases.push(body) : databases;
    if (secrets) return secrets;
    throw Object.assign(new Error("not found"), { status: 404 }); // the site was never deployed
  };
  return { databases, run: () => setUpCloudflare({ call, domain: "site.example", worker: "site", database: "site-db", log: () => {} }) };
}

test("setup: the database is created once", async () => {
  const { databases, run } = fakeCloudflare();
  assert.deepEqual(await run(), { accountId: "account1", siteSecrets: [] });
  await run();
  assert.deepEqual(databases, [{ name: "site-db" }]);
});

test("setup: it finds the secrets a deployed site has, and stops without the domain", async () => {
  assert.deepEqual((await fakeCloudflare({ secrets: [{ name: "A" }] }).run()).siteSecrets, ["A"]);
  await assert.rejects(fakeCloudflare({ zones: [] }).run(), /can't see site\.example/);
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
