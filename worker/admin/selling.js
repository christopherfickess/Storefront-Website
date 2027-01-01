// Switching between the demo checkout and Amazon links.
import { ApiError, FieldError, json } from "../account/http.js";
import { isTag } from "../selling.js";

export async function saveSelling(request, env, body) {
  if (!["demo", "affiliate"].includes(body.way)) throw new ApiError(400, "Choose one of the two.");
  const tag = String(body.tag ?? "").trim();
  if (tag && !isTag(tag)) throw new FieldError("tag", "An Associates ID ends in a dash and two digits, like yourname-20.");
  const save = (name, value) => env.DB.prepare("INSERT INTO settings (name, value) VALUES (?1, ?2) ON CONFLICT DO UPDATE SET value = ?2").bind(name, value);
  await env.DB.batch([save("selling", body.way), save("tag", tag)]);
  return json({ ok: true });
}
