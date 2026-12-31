// Writes the site's pages and public/js/catalog.js from content/. Runs in every build (npm run build).
// It checks content/ first, so a typo there can't break the site.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { checkContent } from "./lib/check-content.mjs";
import { siteOrigin } from "./lib/site-origin.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(`../content/${name}.json`, import.meta.url), "utf8"));
const publicFolder = new URL("../public/", import.meta.url);
const content = { shop: read("shop"), products: read("products") };
const problems = checkContent(content, publicFolder);
if (problems.length) {
  console.error("Content problems:\n- " + problems.join("\n- "));
  process.exit(1);
}

// The pages and the Worker count in cents, so sums are exact.
const cents = (amount) => Math.round(amount * 100);
const { delivery, maxOfOneProduct, name } = content.shop;
const catalog = {
  shop: { name, maxOfOneProduct, delivery: { price: cents(delivery.price), freeFrom: cents(delivery.freeFrom) } },
  products: content.products.map(({ id, name: productName, price }) => ({ id, name: productName, price: cents(price) })),
};
writeFileSync(new URL("js/catalog.js", publicFolder), `// Written by tools/build.mjs from content/. Do not edit by hand. Amounts are in cents.\n${Object.entries(catalog).map(([key, value]) => `export const ${key} = ${JSON.stringify(value, null, 2)};\n`).join("")}`);

const { pages } = await import("./lib/pages.mjs"); // it needs the catalog written above
rmSync(new URL("shop/", publicFolder), { recursive: true, force: true }); // products that are gone
const written = pages(content, siteOrigin);
for (const { path, html } of written) {
  const file = new URL(path.endsWith("/") ? `.${path}index.html` : `.${path}`, publicFolder);
  mkdirSync(new URL(".", file), { recursive: true });
  writeFileSync(file, html);
}

const listed = written.filter((page) => page.listed).map(({ path }) => `  <url><loc>${siteOrigin}${path}</loc></url>`);
writeFileSync(new URL("sitemap.xml", publicFolder), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${listed.join("\n")}\n</urlset>\n`);
writeFileSync(new URL("robots.txt", publicFolder), `User-agent: *\nAllow: /\n\nSitemap: ${siteOrigin}/sitemap.xml\n`);
console.log(`Wrote ${written.length} pages for ${siteOrigin}`);
