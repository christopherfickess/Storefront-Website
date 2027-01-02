// Orders on the admin page: following them until they are delivered.
import { STEPS } from "../../public/js/html.js";
import { ApiError, json } from "../account/http.js";
import { removeUnpaid } from "../orders.js";

const SHOWN = 500; // the page says so

export async function listOrders(env) {
  const { results } = await env.DB.prepare(
    `SELECT orders.id, users.name AS account, status, payment, email, orders.name, street, city, state, zip, lines, items, code, discount, delivery, total, orders.created_at AS createdAt
      FROM orders LEFT JOIN users ON users.id = user_id ORDER BY orders.id DESC LIMIT ?`
  ).bind(SHOWN).all();
  return results.map(({ lines, ...order }) => ({ ...order, number: 1000 + order.id, lines: JSON.parse(lines) }));
}

export async function markOrder(request, env, body) {
  if (!Object.hasOwn(STEPS, body.status)) throw new ApiError(400, "That can't be done with an order.");
  const { meta } = await env.DB.prepare("UPDATE orders SET status = ? WHERE id = ? AND payment <> 'waiting'").bind(body.status, Number(body.id) || 0).run();
  if (!meta.changes) throw new ApiError(404, "That order is gone, or it isn't paid yet.");
  return json({ ok: true });
}

export async function deleteOrder(request, env, body) {
  const id = Number(body.id) || 0;
  await env.DB.batch([...removeUnpaid(env, "orders.id = ?", id), env.DB.prepare("DELETE FROM orders WHERE id = ?").bind(id)]);
  return json({ ok: true });
}
