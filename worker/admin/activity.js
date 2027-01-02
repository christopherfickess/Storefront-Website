// The list of what admins did. Entries hold ids and no names, so nothing about a customer stays behind here.
import { json, now } from "../account/http.js";

const KEEP_FOR = 365 * 24 * 3600; // also in worker/pages.js
const SHOWN = 300;

// What was done has already happened, so a failure here is only written to the log.
export async function remember(env, userId, action, subject) {
  try {
    const time = now();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM admin_activity WHERE created_at <= ?").bind(time - KEEP_FOR),
      env.DB.prepare("INSERT INTO admin_activity (user_id, action, subject, created_at) VALUES (?, ?, ?, ?)").bind(userId, action, String(subject ?? ""), time),
    ]);
  } catch (error) {
    console.error("The activity list missed something:", error.message);
  }
}

// title is the product's name, the sender's name, the saved reply's name or the order's number, or null once it is deleted.
export async function latestActivity(env, most = SHOWN) {
  const { results } = await env.DB.prepare(
    `SELECT admin_activity.id, users.name AS who, action, subject, admin_activity.created_at AS createdAt,
      CASE WHEN action LIKE 'discount-%' THEN subject WHEN action LIKE 'product-%' THEN (SELECT name FROM products WHERE id = subject)
        WHEN action LIKE 'message-%' THEN (SELECT name FROM messages WHERE id = CAST(subject AS INTEGER))
        WHEN action LIKE 'reply-%' THEN (SELECT name FROM saved_replies WHERE id = CAST(subject AS INTEGER))
        WHEN action LIKE 'order-%' THEN (SELECT 'order ' || (1000 + id) FROM orders WHERE id = CAST(subject AS INTEGER)) END AS title
      FROM admin_activity LEFT JOIN users ON users.id = user_id ORDER BY admin_activity.id DESC LIMIT ?`
  ).bind(most).all();
  return results;
}

// The page makes the spreadsheets itself from what it has. This only gets the download on the list.
export const noteExport = async () => json({ ok: true });

export const listActivity = async (request, env) => json({ activity: await latestActivity(env) });
