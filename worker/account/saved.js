// Saved products, saved setups and past orders. They live in the account, so every device that signs in sees the same ones.
import { readPrices } from "../shop.js";
import { findGoal, partsOf } from "../setups.js";
import { ApiError, json, now } from "./http.js";
import { findSession, requireSession } from "./sessions.js";

const MAX_ORDERS = 50;
const MAX_SETUPS = 20;

export async function listSaved(env, userId) {
  const [{ findProduct }, [saved, orders, setups]] = await Promise.all([readPrices(env), env.DB.batch([
    env.DB.prepare("SELECT product, created_at AS createdAt FROM saved_products WHERE user_id = ? ORDER BY created_at DESC, product").bind(userId),
    env.DB.prepare("SELECT id, order_key AS key, status, payment, lines, total, created_at AS createdAt FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT ?").bind(userId, MAX_ORDERS),
    env.DB.prepare("SELECT id, goal, parts, created_at AS createdAt FROM saved_setups WHERE user_id = ? ORDER BY id DESC").bind(userId),
  ])]);
  return {
    // A product can leave the shop after somebody saved it.
    savedProducts: saved.results.filter(({ product }) => findProduct(product)),
    savedSetups: setups.results.flatMap(({ goal: goalId, parts, ...rest }) => {
      const goal = findGoal(goalId);
      const left = goal ? partsOf(goal, parts.split(","), findProduct) : [];
      return left.length ? [{ ...rest, goal: goalId, name: goal.name, parts: left }] : [];
    }),
    orders: orders.results.map(({ id, lines, ...order }) => ({ number: 1000 + id, ...order, lines: JSON.parse(lines) })),
  };
}

// Saving a product that is saved already changes nothing.
export async function saveProduct(request, env, body) {
  const session = await requireSession(request, env);
  const product = (await readPrices(env)).findProduct(body.product);
  if (!product) throw new ApiError(400, "That product can't be saved.");
  await env.DB.prepare("INSERT INTO saved_products (user_id, product, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").bind(session.user_id, product.id, now()).run();
  return json({ ok: true });
}

export async function removeProduct(request, env, body) {
  const session = await requireSession(request, env);
  await env.DB.prepare("DELETE FROM saved_products WHERE user_id = ? AND product = ?").bind(session.user_id, String(body.product)).run();
  return json({ ok: true });
}

export async function saveSetup(request, env, body) {
  const session = await requireSession(request, env);
  const goal = findGoal(body.goal);
  const parts = goal ? partsOf(goal, body.parts, (await readPrices(env)).findProduct) : [];
  if (!parts.length) throw new ApiError(400, "That setup can't be saved.");
  // One statement, so two at the same moment can't go over the limit. The same setup again changes nothing.
  const values = [session.user_id, goal.id, parts.join(",")];
  const { meta } = await env.DB.prepare("INSERT INTO saved_setups (user_id, goal, parts, created_at) SELECT ?1, ?2, ?3, ?4 WHERE (SELECT COUNT(*) FROM saved_setups WHERE user_id = ?1) < ?5 ON CONFLICT DO NOTHING").bind(...values, now(), MAX_SETUPS).run();
  if (!meta.changes && !(await env.DB.prepare("SELECT 1 FROM saved_setups WHERE user_id = ? AND goal = ? AND parts = ?").bind(...values).first())) throw new ApiError(400, `You can save up to ${MAX_SETUPS} setups. Remove one in your account first.`);
  return json({ ok: true });
}

export async function removeSetup(request, env, body) {
  const session = await requireSession(request, env);
  await env.DB.prepare("DELETE FROM saved_setups WHERE user_id = ? AND id = ?").bind(session.user_id, Number(body.id) || 0).run();
  return json({ ok: true });
}

// The account an order belongs to, or null. Accounts being down never stops an order.
export async function buyer(request, env) {
  try {
    return (await findSession(request, env))?.user_id ?? null;
  } catch (error) {
    console.error("The order isn't in the account:", error.message);
    return null;
  }
}
