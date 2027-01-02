// The admin API, under /api/account/admin. account/index.js runs it, with the
// same checks on where a request comes from and how many there are.
import { ApiError, json } from "../account/http.js";
import { photoPath } from "../catalog.js";
import { readProducts } from "../shop.js";
import { canReply, sendReply } from "../conversation/index.js";
import { adminOnly, findAdmin } from "./access.js";
import { latestActivity, listActivity, noteExport } from "./activity.js";
import { addDiscount, deleteDiscount, listDiscounts, pauseDiscount } from "./discounts.js";
import { deleteMessage, listMessages, markMessage } from "./messages.js";
import { deleteOrder, listOrders, markOrder } from "./orders.js";
import { deleteReply, listReplies, saveReply } from "./replies.js";
import { showVisitors, viewsInLast } from "./visitors.js";
import { saveSelling } from "./selling.js";
import { readSelling } from "../selling.js";
import { addPhoto, deleteProduct, moveProduct, saveProduct, setState } from "./products.js";

// Everything the page starts with. An admin without a second step is told to turn it on.
async function overview(request, env) {
  const admin = await findAdmin(request, env);
  if (!admin) throw new ApiError(404, "Not found.");
  if (!admin.ready) return json({ state: "needs-two-steps" });
  const [messages, orders, products, replies, views, selling, discounts, latest] = await Promise.all([listMessages(env), listOrders(env), readProducts(env), listReplies(env), viewsInLast(env, 30), readSelling(env), listDiscounts(env), latestActivity(env, 5)]);
  return json({ state: "ok", canReply: canReply(env), messages, orders, products: products.map((product) => ({ ...product, picture: photoPath(product) })), replies, views, selling, discounts, latest });
}

// What each one does, and its name in the activity list if it changes something.
const PROTECTED_ROUTES = {
  "GET /api/account/admin/activity": [listActivity],
  "GET /api/account/admin/visitors": [showVisitors],
  "POST /api/account/admin/selling": [saveSelling, ({ way }) => `shop-${way}`],
  "POST /api/account/admin/exported": [noteExport, "list-downloaded"],
  "POST /api/account/admin/messages/mark": [markMessage, ({ status }) => `message-${status}`],
  "POST /api/account/admin/messages/reply": [sendReply, "message-replied"],
  "POST /api/account/admin/messages/delete": [deleteMessage, "message-deleted"],
  "POST /api/account/admin/orders/mark": [markOrder, ({ status }) => `order-${status}`],
  "POST /api/account/admin/orders/delete": [deleteOrder, "order-deleted"],
  "POST /api/account/admin/products/save": [saveProduct, ({ id }) => (id ? "product-changed" : "product-added")],
  "POST /api/account/admin/products/state": [setState, ({ state }) => `product-${state}`],
  "POST /api/account/admin/products/move": [moveProduct, "product-moved"],
  "POST /api/account/admin/products/delete": [deleteProduct, "product-deleted"],
  "POST /api/account/admin/discounts/add": [addDiscount, "discount-added"],
  "POST /api/account/admin/discounts/pause": [pauseDiscount, ({ paused }) => (paused ? "discount-paused" : "discount-started")],
  "POST /api/account/admin/discounts/delete": [deleteDiscount, "discount-deleted"],
  "POST /api/account/admin/replies/save": [saveReply, ({ id }) => (id ? "reply-changed" : "reply-added")],
  "POST /api/account/admin/replies/delete": [deleteReply, "reply-deleted"],
};
export const PROTECTED_PATHS = Object.keys(PROTECTED_ROUTES);

export const ADMIN_ROUTES = {
  "GET /api/account/admin": overview,
  ...Object.fromEntries(Object.entries(PROTECTED_ROUTES).map(([name, [work, action]]) => [name, adminOnly(work, action)])),
};

// Not JSON, so the request is read there. The photo shows up in the activity list with the product it is for.
export const ADMIN_UPLOADS = { "POST /api/account/admin/products/photo": adminOnly(addPhoto) };
