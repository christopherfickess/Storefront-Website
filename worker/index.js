// The site's server code. Cloudflare sends /api/*, /admin/ and the pages with products here (see run_worker_first in wrangler.jsonc),
// serves every other path from public/, runs scheduled() once a day, and email() when a visitor answers an email.
import { anyDiscounts, checkDiscount } from "./discounts.js";
import { handleAccount } from "./account/index.js";
import { adminPage } from "./admin/access.js";
import { json, sameOrigin, tooMany } from "./http.js";
import { receiveAnswer } from "./conversation/index.js";
import { deleteOldMessages } from "./messages.js";
import { deleteOldOrders, paymentNotice, placeOrder, showOrder } from "./orders.js";
import { deleteLoosePhotos, showPhoto, showShop } from "./shop.js";
import { paymentsOn } from "./stripe.js";
import { countVisit, deleteOldVisits } from "./visits.js";

export { PasswordHasher } from "./account/hasher.js";

// limit: the rate limit a visitor counts toward. ownPages: only this site's own pages may call it.
const ROUTES = {
  "GET /api/shop": { answer: async (request, env) => json(200, { payments: paymentsOn(env), codes: await anyDiscounts(env).catch(() => false) }) },
  "POST /api/discounts": { answer: checkDiscount, limit: "LOOKUP_RATE_LIMIT", ownPages: true },
  "GET /api/orders": { answer: showOrder, limit: "LOOKUP_RATE_LIMIT" },
  "POST /api/orders": { answer: placeOrder, limit: "ORDER_RATE_LIMIT", ownPages: true },
  "POST /api/visits": { answer: countVisit, limit: "VISIT_RATE_LIMIT", ownPages: true },
  "POST /api/stripe-webhook": { answer: paymentNotice },
};

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/account" || pathname.startsWith("/api/account/")) return handleAccount(request, env, ctx);
    if (pathname === "/admin" || pathname.startsWith("/admin/")) return adminPage(request, env);
    if (!pathname.startsWith("/api/")) return showShop(request, env);
    if (pathname.startsWith("/api/photos/") && request.method === "GET") return showPhoto(request, env);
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

  // An email to REPLY_ADDRESS (wrangler.jsonc): a visitor answered.
  async email(message, env) {
    await receiveAnswer(message, env);
  },

  async scheduled(event, env) {
    await deleteOldOrders(env);
    await deleteOldMessages(env);
    await deleteOldVisits(env);
    await deleteLoosePhotos(env, Math.floor(Date.now() / 1000));
  },
};
