// Prepares Cloudflare, and Stripe if there is a key for it, before a deploy. Run by .github/workflows/deploy.yml.
//   1. Finds the account that holds the site's domain, for the deploy step.
//   2. Creates the free database for orders and accounts.
//   3. Creates the free bot check for sign-up.
//   4. Tells Stripe where to send payment notices, once. Only test keys are accepted.
// It reads first and only adds what is missing, so running it again is safe.
// A problem with the bot check is only a warning. Any other problem stops the deploy, and the site stays as it was.
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const API = "https://api.cloudflare.com/client/v4";
const STRIPE_EVENTS = ["checkout.session.completed"];

// A call with a body creates something, unless method says otherwise.
export function cloudflareClient(token) {
  return async function call(path, body, method = body ? "POST" : "GET") {
    const response = await fetch(API + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
    });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok || answer.success === false) {
      const reasons = (answer.errors || []).map((error) => error.message).join("; ");
      throw Object.assign(new Error(`Cloudflare refused ${path.split("?")[0]} (HTTP ${response.status}) ${reasons}`.trim()), { status: response.status });
    }
    return answer.result;
  };
}

async function setUpDatabase(call, accountId, name, log) {
  const databasesPath = `/accounts/${accountId}/d1/database`;
  try {
    const databases = (await call(`${databasesPath}?name=${name}`)) || [];
    if (databases.some((candidate) => candidate.name === name)) {
      log(`The ${name} database is there.`);
      return;
    }
    await call(databasesPath, { name });
    log(`Created the ${name} database.`);
  } catch (error) {
    throw new Error(`The database can't be set up, so nothing was deployed. Add the permission Account > D1 > Edit to the API token at https://dash.cloudflare.com/profile/api-tokens, then run this again. ${error.message}`);
  }
}

// Returns the keys of the bot check. The secret is never printed.
async function setUpBotCheck(call, accountId, name, host, log) {
  const widgetsPath = `/accounts/${accountId}/challenges/widgets`;
  const existing = ((await call(`${widgetsPath}?per_page=50`)) || []).find((candidate) => candidate.name === name);
  const { sitekey, secret } = existing ? await call(`${widgetsPath}/${existing.sitekey}`) : await call(widgetsPath, { name, domains: [host], mode: "managed" });
  log(existing ? "The bot check is there." : `Created the bot check for ${host}.`);
  return { sitekey, secret };
}

// The names of the secrets the site already has. Cloudflare never shows their values.
async function existingSecrets(call, accountId, worker) {
  try {
    const secrets = (await call(`/accounts/${accountId}/workers/scripts/${worker}/secrets`)) || [];
    return secrets.map((secret) => secret.name);
  } catch (error) {
    if (error.status === 404) return []; // not deployed yet
    throw error;
  }
}

export function stripeClient(key) {
  return async function call(method, path, fields) {
    const response = await fetch(`https://api.stripe.com/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: fields && new URLSearchParams(fields),
    });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`Stripe refused ${path} (HTTP ${response.status}) ${answer.error?.message || ""}`.trim());
    return answer;
  };
}

// Returns the secret that signs Stripe's notices when it is new, or nothing when the site has it.
export async function setUpStripe({ call, host, siteHasSecret, log }) {
  const url = `https://${host}/api/stripe-webhook`;
  const { data } = await call("GET", "/webhook_endpoints?limit=100");
  const existing = data.find((endpoint) => endpoint.url === url);
  if (existing && siteHasSecret) {
    log("Stripe sends payment notices to the site.");
    return undefined;
  }
  // Stripe shows the secret only when it creates an endpoint, so one whose secret was lost is replaced.
  if (existing) await call("DELETE", `/webhook_endpoints/${existing.id}`);
  const events = STRIPE_EVENTS.map((name, index) => [`enabled_events[${index}]`, name]);
  const { secret } = await call("POST", "/webhook_endpoints", [["url", url], ["description", "Demo orders (made by the deploy pipeline)"], ...events]);
  log(`Told Stripe to send payment notices to ${url}.`);
  return secret;
}

// Returns the account's id, the names of the secrets the site already has and, if it could be set up, the bot check's keys.
export async function setUpCloudflare({ call, domain, host, worker, database, log, warn }) {
  const [zone] = (await call(`/zones?name=${domain}`)) || [];
  if (!zone) throw new Error(`The API token can't see ${domain}. Check that the token's zone and account settings include it.`);
  await setUpDatabase(call, zone.account.id, database, log);
  let botCheck;
  try {
    botCheck = await setUpBotCheck(call, zone.account.id, `${database} sign-up`, host, log);
  } catch (error) {
    warn(`Sign-up has no bot check from this run. Add the permission Account > Turnstile > Edit to the API token at https://dash.cloudflare.com/profile/api-tokens, then run this again. ${error.message}`);
  }
  return { accountId: zone.account.id, siteSecrets: await existingSecrets(call, zone.account.id, worker), botCheck };
}

// This is a demo, so a key that takes real money stops the deploy.
export function checkStripeKey(key) {
  if (key && !/^[sr]k_test_/.test(key)) throw new Error("STRIPE_SECRET_KEY is not a test key. This demo only accepts keys that start with sk_test_ or rk_test_. Nothing was deployed.");
}

async function main() {
  const { CLOUDFLARE_API_TOKEN, STRIPE_SECRET_KEY, GITHUB_ENV } = process.env;
  if (!CLOUDFLARE_API_TOKEN) throw new Error("The CLOUDFLARE_API_TOKEN secret is not set. README.md explains how to create it.");
  const stripeKey = STRIPE_SECRET_KEY?.trim();
  checkStripeKey(stripeKey);
  const { unstable_readConfig: readConfig } = await import("wrangler");
  const config = readConfig({ config: "wrangler.jsonc" });
  const host = config.routes[0].pattern;
  const { accountId, siteSecrets, botCheck } = await setUpCloudflare({
    call: cloudflareClient(CLOUDFLARE_API_TOKEN),
    domain: host.split(".").slice(-2).join("."),
    host,
    worker: config.name,
    database: config.d1_databases[0].database_name,
    log: console.log,
    warn: (message) => console.log(`::warning::${message}`),
  });
  if (!GITHUB_ENV) return;

  const made = botCheck?.secret ? { TURNSTILE_SITE_KEY: botCheck.sitekey, TURNSTILE_SECRET: botCheck.secret } : {};
  if (stripeKey) made.STRIPE_WEBHOOK_SECRET = await setUpStripe({ call: stripeClient(stripeKey), host, siteHasSecret: siteSecrets.includes("STRIPE_WEBHOOK_SECRET"), log: console.log });

  // Later steps in the workflow read these.
  appendFileSync(GITHUB_ENV, `CLOUDFLARE_ACCOUNT_ID=${accountId}\n`);
  for (const [name, value] of Object.entries(made)) {
    if (!value) continue;
    console.log(`::add-mask::${value}`); // GitHub hides it from the log from here on
    appendFileSync(GITHUB_ENV, `${name}=${value}\n`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch((error) => {
    console.log(`::error::${error.message}`);
    process.exit(1);
  });
}
