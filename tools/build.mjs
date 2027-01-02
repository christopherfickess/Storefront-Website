// Writes the site's pages and public/js/catalog.js from content/. Runs in every build (npm run build).
// On the live site the Worker draws the pages with products again, from the database (worker/shop.js).
// It checks content/ first, so a typo there can't break the site.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { catalogOf, catalogScript } from "../worker/catalog.js";
import { FULL_LIST, fullListScript } from "../worker/full-list.js";
import { checkContent } from "./lib/check-content.mjs";
import { siteOrigin } from "./lib/site-origin.mjs";

const read = (name) => JSON.parse(readFileSync(new URL(`../content/${name}.json`, import.meta.url), "utf8"));
const publicFolder = new URL("../public/", import.meta.url);
const content = { shop: read("shop"), products: read("products"), affiliate: read("affiliate"), setups: read("setups"), searchWords: read("search-words"), goesWith: read("goes-with"), kinds: read("kinds"), guides: read("guides") };
const problems = checkContent(content, publicFolder);
if (problems.length) {
  console.error("Content problems:\n- " + problems.join("\n- "));
  process.exit(1);
}

writeFileSync(new URL("js/catalog.js", publicFolder), catalogScript(catalogOf(content)));
writeFileSync(new URL(`.${FULL_LIST}`, publicFolder), fullListScript(content));

const { pages, sitemap } = await import("../worker/pages.js"); // it needs the catalog written above
for (const folder of ["shop/", "setups/", "guides/"]) rmSync(new URL(folder, publicFolder), { recursive: true, force: true }); // products that are gone
const written = pages(content, siteOrigin);
for (const { path, html } of written) {
  const file = new URL(path.endsWith("/") ? `.${path}index.html` : `.${path}`, publicFolder);
  mkdirSync(new URL(".", file), { recursive: true });
  writeFileSync(file, html);
}

writeFileSync(new URL("sitemap.xml", publicFolder), sitemap(written, siteOrigin));
writeFileSync(new URL("robots.txt", publicFolder), `User-agent: *\nAllow: /\n\nSitemap: ${siteOrigin}/sitemap.xml\n`);
console.log(`Wrote ${written.length} pages for ${siteOrigin}`);
