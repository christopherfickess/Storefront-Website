// The contact form: keeping a message, telling the owner, and the sender's own list of what they sent.
// Everything that follows a message is in conversation/.
import { requirePerson } from "./account/bot-check.js";
import { later } from "./account/emails.js";
import { ApiError, EMAIL_PATTERN, FieldError, inField, json, now, optionalText, tidyText } from "./account/http.js";
import { findSession, requireSession } from "./account/sessions.js";
import { exportConversation, withReplies } from "./conversation/index.js";
import { ADMIN_LINK, FROM_NAME } from "./conversation/site.js";
import { tooMany } from "./http.js";

const KEEP_FOR = 365 * 24 * 60 * 60; // the privacy page says so
const MOST = 5000;
const MOST_LETTERS = 5000; // also in public/js/account/contact-form.js
const MOST_IN_ACCOUNT = 50;

const deleteOld = (env) => env.DB.prepare("DELETE FROM messages WHERE created_at <= ?").bind(now() - KEEP_FOR);
export const deleteOldMessages = (env) => deleteOld(env).run();

function readMessage(body) {
  const email = String(body.email ?? "").trim();
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) throw new FieldError("email", "Enter an email address like name@example.com.");
  const order = inField("order", () => optionalText(body.order, 20, "number"));
  if (order && !/^\d{4,10}$/.test(order)) throw new FieldError("order", "An order number has only digits, like 1001.");
  const message = String(body.message ?? "").replace(/\r\n?/g, "\n").trim();
  if (!message) throw new FieldError("message", "Write your message first.");
  if (message.length > MOST_LETTERS) throw new FieldError("message", `Keep a message to ${MOST_LETTERS.toLocaleString("en-US")} characters.`);
  return { name: inField("name", () => tidyText(body.name, 100, "your name")), email, order, message };
}

// The message is saved by now, and shows on the admin page even if this fails.
async function tellOwner(env, id, { name, email, order, message }) {
  if (!env.CONTACT_TO) return console.warn("CONTACT_TO is not set, so the owner got no email about a message.");
  await env.CONTACT_EMAIL.send({
    from: { email: env.CONTACT_FROM, name: FROM_NAME },
    to: env.CONTACT_TO,
    replyTo: { email, name },
    subject: `Message from ${name}`,
    text: [`${name} wrote${order ? ` about order ${order}` : ""}:`, message, `To keep everything in one place, answer on the admin page:\n${ADMIN_LINK}${id}`].join("\n\n"),
  });
}

export async function sendMessage(request, env, body, ctx) {
  if (body.website) throw new ApiError(400, "That can't be sent."); // a field people don't see, so a program filled it in
  const typed = readMessage(body);
  if (await tooMany(env.CONTACT_RATE_LIMIT, request)) throw new ApiError(429, "That was a lot of messages in one minute. Wait a moment, then try again.");
  const session = await findSession(request, env);
  if (!session) await requirePerson(request, env, body.botToken); // an account passed the check when it was made

  const userId = session?.user_id ?? null, time = now();
  const [, added] = await env.DB.batch([
    deleteOld(env),
    env.DB.prepare("INSERT INTO messages (user_id, name, email, order_number, message, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM messages) < ? RETURNING id").bind(userId, typed.name, typed.email, typed.order, typed.message, time, MOST),
  ]);
  const id = added.results[0]?.id;
  if (!id) throw new ApiError(503, "Our inbox is full right now. Please try again another day.");
  if (session) {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO sent_messages (user_id, message, order_number, received_id, created_at) VALUES (?, ?, ?, ?, ?)").bind(userId, typed.message, typed.order, id, time),
      env.DB.prepare("DELETE FROM sent_messages WHERE user_id = ?1 AND id NOT IN (SELECT id FROM sent_messages WHERE user_id = ?1 ORDER BY id DESC LIMIT ?2)").bind(userId, MOST_IN_ACCOUNT),
    ]);
  }
  later(ctx, tellOwner(env, id, typed));
  return json({ ok: true, inAccount: Boolean(session) });
}

// For the account page, with our replies.
export async function listSent(env, userId) {
  const { results } = await env.DB.prepare('SELECT id, message, order_number AS "order", created_at AS createdAt FROM sent_messages WHERE user_id = ? ORDER BY id DESC').bind(userId).all();
  return withReplies(env, userId, results);
}

export async function removeSent(request, env, body) {
  const session = await requireSession(request, env);
  await env.DB.prepare("DELETE FROM sent_messages WHERE id = ? AND user_id = ?").bind(Number(body.id) || 0, session.user_id).run();
  return json({ ok: true });
}

// For the person's own download of their data.
export async function exportMessages(env, userId) {
  const { results } = await env.DB.prepare('SELECT id, name, email, order_number AS "order", message, created_at AS createdAt FROM messages WHERE user_id = ? ORDER BY id').bind(userId).all();
  return Promise.all(results.map(async ({ id, createdAt, ...rest }) => ({ ...rest, sent: new Date(createdAt * 1000).toISOString(), emails: await exportConversation(env, id) })));
}
