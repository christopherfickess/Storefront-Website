// The site's server code. Cloudflare sends /api/* here (see run_worker_first in wrangler.jsonc),
// serves every other path from public/, and runs scheduled() once a day.
import { json, sameOrigin, tooMany } from "./http.js";
import { deleteOldOrders, paymentNotice, placeOrder, showOrder } from "./orders.js";
import { paymentsOn } from "./stripe.js";

// limit: the rate limit a visitor counts toward. ownPages: only this site's own pages may call it.
const ROUTES = {
  "GET /api/shop": { answer: (request, env) => json(200, { payments: paymentsOn(env) }) },
  "GET /api/orders": { answer: showOrder, limit: "LOOKUP_RATE_LIMIT" },
  "POST /api/orders": { answer: placeOrder, limit: "ORDER_RATE_LIMIT", ownPages: true },
  "POST /api/stripe-webhook": { answer: paymentNotice },
};

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const name = `${request.method} ${pathname}`;
    const route = Object.hasOwn(ROUTES, name) ? ROUTES[name] : null;
    if (!route) return json(404, { error: "not-found" });
    if (route.ownPages && !sameOrigin(request)) return json(403, { error: "wrong-origin" });
    if (route.limit && (await tooMany(env[route.limit], request))) return json(429, { error: "slow-down" });
    try {
      return await route.answer(request, env);
    } catch (error) {
      console.error(name, error);
      return json(500, { error: "server-error" });
    }
  },

  async scheduled(event, env) {
    await deleteOldOrders(env);
  },
};
