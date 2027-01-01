// Answers the admins send often.
import { ApiError, FieldError, inField, json, tidyText } from "../account/http.js";

const MOST = 100;
const MOST_LETTERS = 2000; // also in public/js/admin/admin-replies.js

export async function listReplies(env) {
  const { results } = await env.DB.prepare("SELECT id, name, text FROM saved_replies ORDER BY name COLLATE NOCASE, id").all();
  return results;
}

// Without an id it is a new one.
export async function saveReply(request, env, body) {
  const name = inField("name", () => tidyText(body.name, 100, "a name"));
  const text = String(body.text ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text) throw new FieldError("text", "Write the reply first.");
  if (text.length > MOST_LETTERS) throw new FieldError("text", `Keep a reply to ${MOST_LETTERS.toLocaleString("en-US")} characters.`);
  const saved = body.id
    ? await env.DB.prepare("UPDATE saved_replies SET name = ?, text = ? WHERE id = ? RETURNING id").bind(name, text, Number(body.id) || 0).first()
    : await env.DB.prepare("INSERT INTO saved_replies (name, text) SELECT ?, ? WHERE (SELECT COUNT(*) FROM saved_replies) < ? RETURNING id").bind(name, text, MOST).first();
  if (!saved) throw body.id ? new ApiError(404, "That reply isn't there any more.") : new ApiError(400, `There is room for ${MOST} replies. Delete one first.`);
  return json({ id: saved.id });
}

export async function deleteReply(request, env, body) {
  await env.DB.prepare("DELETE FROM saved_replies WHERE id = ?").bind(Number(body.id) || 0).run();
  return json({ ok: true });
}
