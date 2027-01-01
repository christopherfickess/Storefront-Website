// Messages on the admin page. Answering them is in ../conversation/.
import { ApiError, json } from "../account/http.js";
import { withConversations } from "../conversation/index.js";

const SHOWN = 500; // the page says so
const STATUSES = ["new", "answered", "closed"];

export async function listMessages(env) {
  const { results } = await env.DB.prepare(
    `SELECT messages.id, users.name AS account, messages.name, email, order_number AS "order", message, status, waiting, messages.created_at AS createdAt
      FROM messages LEFT JOIN users ON users.id = user_id ORDER BY waiting DESC, status = 'closed', messages.id DESC LIMIT ?`
  ).bind(SHOWN).all();
  return withConversations(env, results);
}

export async function markMessage(request, env, body) {
  if (!STATUSES.includes(body.status)) throw new ApiError(400, "That can't be done with a message.");
  const { meta } = await env.DB.prepare("UPDATE messages SET status = ?, waiting = 0 WHERE id = ?").bind(body.status, Number(body.id) || 0).run();
  if (!meta.changes) throw new ApiError(404, "That message isn't there any more.");
  return json({ ok: true });
}

export async function deleteMessage(request, env, body) {
  await env.DB.prepare("DELETE FROM messages WHERE id = ?").bind(Number(body.id) || 0).run();
  return json({ ok: true });
}
