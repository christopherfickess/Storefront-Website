// Products on the admin page: adding, changing, hiding, ordering and deleting them, and their photos.
import { ApiError, base64Url, FieldError, inField, json, now, optionalText, tidyText } from "../account/http.js";
import { asinFrom, readSelling } from "../selling.js";
import { insertProduct } from "../shop.js";

const MOST = 200;
const MAX_BYTES = { small: 300_000, large: 1_200_000 }; // the page makes them smaller than this
const STATES = ["selling", "sold-out", "hidden"];
const LOWEST_STARS = 4.5; // what the shop promises, also in tools/lib/check-content.mjs

const line = (body, field, maxLength, what) => inField(field, () => tidyText(body[field], maxLength, what));
const maybe = (body, field, maxLength, what) => inField(field, () => optionalText(body[field], maxLength, what));

function link(field, text) {
  if (text && !(/^https?:\/\/\S+$/.test(text) && URL.canParse(text))) throw new FieldError(field, "Paste the whole address, starting with https://.");
  return text;
}

function readPrice(value) {
  const text = String(value ?? "").trim().replace(/^\$/, "").replaceAll(",", "");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(text) || Number(text) === 0) throw new FieldError("price", "Enter a price in dollars, like 79.99.");
  return Number(text);
}

function readStars(value) {
  const stars = Number(value);
  if (!(stars >= LOWEST_STARS && stars <= 5)) throw new FieldError("stars", "The shop only lists ratings from 4.5 to 5.");
  return Math.round(stars * 10) / 10;
}

// One fact on each line, like "Battery: About 40 hours".
function readDetails(value) {
  const lines = String(value ?? "").split("\n").map((text) => text.replace(/[\s\p{C}]+/gu, " ").trim()).filter(Boolean);
  if (lines.length > 12) throw new FieldError("details", "Use up to 12 lines.");
  return lines.map((text) => {
    const [, name, fact] = text.match(/^([^:]{1,40}):\s*(.{1,200})$/) || [];
    if (!fact) throw new FieldError("details", `Write a short name, a colon and the fact, like "Battery: About 40 hours". This line isn't like that: ${text.slice(0, 60)}`);
    return { name: name.trim(), value: fact };
  });
}

// Empty means nobody counts it. The page leaves stock out when it wasn't changed, because orders may have taken some since.
function readStock(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (!/^\d{1,5}$/.test(text)) throw new FieldError("stock", "Enter a whole number, or leave it empty.");
  return Number(text);
}

// Empty is fine: the button searches Amazon then.
function readAsin(value) {
  const text = String(value ?? "").trim();
  const asin = text && asinFrom(text);
  if (asin === null) throw new FieldError("amazon", "Open the product on amazon.com and copy the address from there. It has /dp/ and ten letters and digits in it.");
  return asin;
}

const addressFor = (name) => name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "");

const find = async (env, id) => {
  const row = await env.DB.prepare("SELECT id, photo FROM products WHERE id = ?").bind(String(id)).first();
  if (!row) throw new ApiError(404, "That product isn't there any more.");
  return row;
};

export async function saveProduct(request, env, body) {
  const old = body.id ? await find(env, body.id) : null;
  // The price and the rating aren't shown next to links to Amazon, so they can be left empty there.
  const { way } = await readSelling(env);
  const canSkip = (...fields) => way === "affiliate" && fields.every((field) => !String(body[field] ?? "").trim());
  const product = {
    state: "selling",
    asin: readAsin(body.amazon),
    why: maybe(body, "why", 600, "reason"),
    name: line(body, "name", 60, "a name"),
    maker: line(body, "maker", 60, "who makes it"),
    category: line(body, "category", 40, "a category"),
    price: canSkip("price") ? 0 : readPrice(body.price),
    description: line(body, "description", 400, "a description"),
    details: readDetails(body.details),
    rating: canSkip("stars", "count", "source", "link", "date") ? { stars: 0, count: "", source: "", link: "", date: "" } : {
      stars: readStars(body.stars),
      count: line(body, "count", 40, "how many ratings there are"),
      source: line(body, "source", 60, "who reported the rating"),
      link: link("link", line(body, "link", 500, "the address of the report")),
      date: line(body, "date", 30, "when it was reported"),
    },
    photo: { alt: line(body, "alt", 200, "what the photo shows"), by: maybe(body, "by", 80, "name"), page: link("page", maybe(body, "page", 500, "address")), license: maybe(body, "license", 60, "license") },
  };
  // A new photo, or the one it has. One of the first products has no path, because its photo is a file.
  let path = old ? JSON.parse(old.photo).path : undefined;
  if (body.newPhoto) {
    if (!(await env.DB.prepare("SELECT 1 FROM product_photos WHERE id = ?").bind(String(body.newPhoto)).first())) throw new ApiError(400, "The photo is gone. Pick it again.");
    path = `/api/photos/${body.newPhoto}`;
  }
  if (!old && !path) throw new ApiError(400, "Pick a photo first.");
  if (path) product.photo.path = path;

  if (old) {
    const { name, maker, category, price, description, details, photo, rating, asin, why } = product;
    const stock = body.stock === undefined ? [] : [env.DB.prepare("UPDATE products SET stock = ? WHERE id = ?").bind(readStock(body.stock), old.id)];
    await env.DB.batch([env.DB.prepare("UPDATE products SET name = ?, maker = ?, category = ?, price = ?, description = ?, details = ?, photo = ?, rating = ?, asin = ?, why = ? WHERE id = ?")
      .bind(name, maker, category, Math.round(price * 100), description, JSON.stringify(details), JSON.stringify(photo), JSON.stringify(rating), asin, why, old.id), ...stock]);
    return json({ id: old.id });
  }

  product.stock = readStock(body.stock ?? "");
  product.id = addressFor(product.name);
  if (!product.id) throw new FieldError("name", "Use some letters or numbers, because the name becomes the page's address.");
  const { count, last } = await env.DB.prepare("SELECT COUNT(*) AS count, MAX(position) AS last FROM products").first();
  if (count >= MOST) throw new ApiError(400, `The shop holds up to ${MOST} products.`);
  const { meta } = await insertProduct(env, product, last + 1).run();
  if (!meta.changes) throw new FieldError("name", "Another product has this name already.");
  return json({ id: product.id });
}

export async function setState(request, env, body) {
  if (!STATES.includes(body.state)) throw new ApiError(400, "That can't be done with a product.");
  await find(env, body.id);
  await env.DB.prepare("UPDATE products SET state = ? WHERE id = ?").bind(body.state, body.id).run();
  return json({ ok: true });
}

// Trades places with the product above or below it.
export async function moveProduct(request, env, body) {
  const { results } = await env.DB.prepare("SELECT id FROM products ORDER BY position, id").all();
  const from = results.findIndex(({ id }) => id === body.id);
  const to = from + (body.up ? -1 : 1);
  if (from < 0 || !results[to]) throw new ApiError(400, "It can't move further.");
  [results[from], results[to]] = [results[to], results[from]];
  await env.DB.batch(results.map(({ id }, index) => env.DB.prepare("UPDATE products SET position = ? WHERE id = ?").bind(index + 1, id)));
  return json({ ok: true });
}

// Orders keep the names and prices they were placed with. An empty list would bring the first products back.
export async function deleteProduct(request, env, body) {
  await find(env, body.id);
  const { meta } = await env.DB.prepare("DELETE FROM products WHERE id = ? AND (SELECT COUNT(*) FROM products) > 1").bind(body.id).run();
  if (!meta.changes) throw new ApiError(400, "The last product can't be deleted. Hide it instead.");
  return json({ ok: true });
}

// Tells a WebP from a JPEG by how it starts, whatever the browser says it is.
function typeOf(data) {
  const text = (from, to) => String.fromCharCode(...data.subarray(from, to));
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  return null;
}

// The page sends both sizes in one form.
export async function addPhoto(request, env) {
  const tooLarge = () => new ApiError(413, "That photo is too large.");
  if (Number(request.headers.get("content-length")) > MAX_BYTES.small + MAX_BYTES.large + 2000) throw tooLarge();
  const form = await request.formData().catch(() => new FormData());
  const [small, large] = await Promise.all(["small", "large"].map(async (name) => {
    const file = form.get(name);
    if (!(file instanceof File)) throw new ApiError(400, "Pick a photo first.");
    if (file.size > MAX_BYTES[name]) throw tooLarge();
    return new Uint8Array(await file.arrayBuffer());
  }));
  const type = typeOf(small);
  if (!type || typeOf(large) !== type) throw new ApiError(400, "That file isn't a photo this site can use.");
  const id = base64Url(crypto.getRandomValues(new Uint8Array(12)));
  await env.DB.prepare("INSERT INTO product_photos (id, type, small, large, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, type, small, large, now()).run();
  return json({ id });
}
