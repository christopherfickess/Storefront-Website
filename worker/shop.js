// The products, in the database, and the pages that show them. The build puts the same pages in public/, drawn from
// content/. Those are what visitors get if the database is down.
import productsFile from "../content/products.json" with { type: "json" };
import { pricesFor } from "../public/js/price-rules.js";
import { catalogOf, catalogScript, cents } from "./catalog.js";
import { FULL_LIST, fullListScript } from "./full-list.js";
import { pages, sitemap } from "./pages.js";
import { readSelling, shopWith } from "./selling.js";

const firstProducts = productsFile.map((product) => ({ state: "selling", asin: "", why: "", stock: null, ...product }));
const COLUMNS = ["id", "position", "state", "name", "maker", "category", "price", "description", "details", "photo", "rating", "asin", "why", "stock"];

export function insertProduct(env, product, position) {
  const { price, details, photo, rating } = product;
  const row = { ...product, position, price: cents(price), details: JSON.stringify(details), photo: JSON.stringify(photo), rating: JSON.stringify(rating) };
  return env.DB.prepare(`INSERT INTO products (${COLUMNS.join(", ")}) VALUES (${COLUMNS.map(() => "?").join(", ")}) ON CONFLICT DO NOTHING`).bind(...COLUMNS.map((name) => row[name]));
}

const fromRow = ({ position, price, details, photo, rating, ...rest }) => ({ ...rest, price: price / 100, details: JSON.parse(details), photo: JSON.parse(photo), rating: JSON.parse(rating) });

// Every product in the shape of content/products.json, hidden ones too. A new database starts with the ones in that file.
export async function readProducts(env) {
  const { results } = await env.DB.prepare("SELECT * FROM products ORDER BY position, id").all();
  if (results.length) return results.map(fromRow);
  await env.DB.batch(firstProducts.map((product, index) => insertProduct(env, product, index + 1)));
  return firstProducts;
}

// The products with the words that go with how the shop sells.
async function readContent(env) {
  const [products, selling] = await Promise.all([readProducts(env), readSelling(env)]);
  return { shop: shopWith(selling), products };
}
export const readCatalog = async (env) => catalogOf(await readContent(env));
export const readPrices = async (env) => pricesFor(await readCatalog(env));

// The site's pages, the visitor's list of prices and the sitemap.
export async function showShop(request, env) {
  const { origin, pathname, href } = new URL(request.url);
  if (!["GET", "HEAD"].includes(request.method)) return env.ASSETS.fetch(request);
  const file = (path = href) => env.ASSETS.fetch(new Request(new URL(path, origin)));
  const [asset, content] = await Promise.all([
    file(),
    readContent(env).catch((error) => console.error("The products couldn't be read, so the page from the last build is shown:", error.message)),
  ]);
  if (!content || (asset.status >= 300 && asset.status < 400)) return asset;

  // The file brings its headers along (public/_headers).
  const draw = (text, { headers: fileHeaders }) => {
    const headers = new Headers(fileHeaders);
    for (const name of ["etag", "content-length"]) headers.delete(name); // they were about the file
    return new Response(text, { headers });
  };
  if (pathname === "/js/catalog.js") return draw(catalogScript(catalogOf(content)), asset);
  if (pathname === FULL_LIST) return draw(fullListScript(content), asset);
  const all = pages(content, origin);
  if (pathname === "/sitemap.xml") return draw(sitemap(all, origin), asset);
  const page = all.find(({ path }) => path === pathname);
  if (page) return draw(page.html, asset.ok ? asset : await file("/shop/")); // a product added on the admin page has no file
  if (all.some(({ path }) => path === `${pathname}/`)) return Response.redirect(`${origin}${pathname}/`, 307);
  return asset.ok ? file("/no-such-page") : asset; // a hidden product still has a file, and so has the bag when the shop links to Amazon
}

// /api/photos/<id>-400.webp or -900.webp. The type is the one it was uploaded with. A new photo gets a new id.
export async function showPhoto(request, env) {
  const [, id, size] = new URL(request.url).pathname.match(/^\/api\/photos\/([\w-]{12,40})-(400|900)\.webp$/) || [];
  const photo = id && (await env.DB.prepare(`SELECT type, ${size === "400" ? "small" : "large"} AS data FROM product_photos WHERE id = ?`).bind(id).first());
  if (!photo) return new Response("Not found.", { status: 404 });
  return new Response(new Uint8Array(photo.data), {
    headers: { "content-type": photo.type, "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'", "cache-control": "public, max-age=31536000, immutable" },
  });
}

export const deleteLoosePhotos = (env, now) =>
  env.DB.prepare("DELETE FROM product_photos WHERE created_at < ? AND NOT EXISTS (SELECT 1 FROM products WHERE json_extract(photo, '$.path') = '/api/photos/' || product_photos.id)").bind(now - 24 * 60 * 60).run();
