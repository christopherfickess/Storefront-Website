// Finds mistakes in content/. Returns a list of what is wrong, which is empty when all is well.
import { existsSync } from "node:fs";
import { productsIn } from "../../worker/guides.js";

const isText = (value) => typeof value === "string" && value.trim() !== "";
const isPrice = (value) => Number.isFinite(value) && value >= 0 && Number.isInteger(Math.round(value * 1e6) / 1e4);

export function checkContent({ shop, products, affiliate, setups, searchWords, goesWith, kinds, guides }, publicFolder) {
  const problems = [];
  const need = (ok, problem) => ok || problems.push(problem);

  need(isText(shop.name) && isText(shop.tagline) && isText(shop.description), "shop: needs a name, tagline and description");
  need(isPrice(shop.delivery?.price) && isPrice(shop.delivery?.freeFrom), "shop: delivery needs a price and freeFrom in dollars");
  need(Number.isInteger(shop.maxOfOneProduct) && shop.maxOfOneProduct > 0, "shop: maxOfOneProduct must be a whole number above 0");
  need(products.some(({ id }) => id === shop.hero), `shop: hero "${shop.hero}" is not one of the products`);

  // The words for when the shop links to Amazon, whose rules don't allow typed-in prices and ratings there.
  need(["tagline", "description", "lead"].every((field) => isText(affiliate?.[field])), "affiliate: needs a tagline, description and lead");
  for (const [list, fields] of Object.entries({ promises: ["title", "text"], howItWorks: ["title", "text"], questions: ["question", "answer"] })) {
    need(affiliate?.[list]?.length && affiliate[list].every((item) => fields.every((field) => isText(item[field]))), `affiliate: every one of its ${list} needs ${fields.join(" and ")}`);
  }
  need(!/\$\d|\bstars?\b/i.test(JSON.stringify(affiliate)), "affiliate: leave out prices and star ratings");

  const ids = new Set();
  for (const product of products) {
    const problem = (text) => `product "${product.id}": ${text}`;
    need(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(product.id), problem("the id is its web address, so use small letters, numbers and dashes"));
    need(!ids.has(product.id), problem("the id is used twice"));
    ids.add(product.id);
    for (const field of ["name", "maker", "category", "description"]) need(isText(product[field]), problem(`needs a ${field}`));
    // Without a price and a rating it only shows when the shop links to Amazon (worker/selling.js). It can't have just one.
    const linkOnly = product.price === 0 && product.rating?.stars === 0;
    need(linkOnly || (isPrice(product.price) && product.price > 0), problem("needs a price in dollars"));
    need(product.details?.every(({ name, value }) => isText(name) && isText(value)), problem("every detail needs a name and a value"));
    need(/^[A-Z0-9]{10}$/.test(product.asin), problem("needs its code on Amazon as asin: the ten letters and digits after /dp/ in its address"));
    for (const field of ["alt", "by", "page", "license"]) need(isText(product.photo?.[field]), problem(`the photo needs "${field}"`));
    for (const field of ["count", "source", "link", "date"]) need(linkOnly ? product.rating[field] === "" : isText(product.rating?.[field]), problem(`the rating needs "${field}"`));
    need(linkOnly || (product.rating?.stars >= 4.5 && product.rating.stars <= 5), problem("the shop only lists ratings from 4.5 to 5"));
    for (const size of [400, 900]) need(existsSync(new URL(`img/products/${product.id}-${size}.webp`, publicFolder)), problem(`public/img/products/${product.id}-${size}.webp is missing`));
  }

  for (const [id, words] of Object.entries(searchWords)) need(ids.has(id) && isText(words), `search words for "${id}": that is not one of the products, or the words are missing`);
  for (const [id, others] of Object.entries(goesWith)) need([id, ...others].every((other) => ids.has(other)) && !others.includes(id), `goes with "${id}": use the ids of other products`);

  const sorted = Object.values(kinds).flat();
  for (const id of sorted) need(ids.has(id) && sorted.indexOf(id) === sorted.lastIndexOf(id), `kinds: "${id}" is there twice, or is not one of the products`);

  const goals = new Set();
  for (const { id, name, text, parts } of setups) {
    const problem = (words) => `setup "${id}": ${words}`;
    need(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id) && !goals.has(id), problem("the id is its web address, so it has to be unique, in small letters, numbers and dashes"));
    goals.add(id);
    need(isText(name) && isText(text) && parts.every((part) => isText(part.name)), problem("it needs a name and a text, and every part a name"));
    const used = parts.flatMap((part) => part.products);
    need(new Set(used).size === used.length, problem("a product is in it twice"));
    for (const product of used) need(ids.has(product), problem(`"${product}" is not one of the products`));
  }

  for (const guide of guides) {
    const problem = (words) => `guide "${guide.id}": ${words}`;
    need(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(guide.id) && guides.filter(({ id }) => id === guide.id).length === 1, problem("the id is its web address, so it has to be unique, in small letters, numbers and dashes"));
    need(isText(guide.title) && isText(guide.description) && /^\d{4}-\d{2}-\d{2}$/.test(guide.updated) && guide.sections.every(({ title, text }) => isText(title) && text.length && text.every(isText)), problem("it needs a title, a description, an updated date, and sections with a title and text"));
    for (const product of productsIn(guide)) need(ids.has(product), problem(`"${product}" is not one of the products`));
    need(!guide.setup || goals.has(guide.setup), problem(`"${guide.setup}" is not one of the setups`));
    need(!/\$\d/.test(JSON.stringify(guide)), problem("leave out prices, because they change"));
  }
  return problems;
}
