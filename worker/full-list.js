// What the search and the compare page need to know about every product (public/js/search.js and compare.js). It is a file of its own, because pages
// only load it when somebody uses one of them.
import searchWords from "../content/search-words.json" with { type: "json" };
import { cents, isSoldOut, photoPath } from "./catalog.js";
import { guidesFrom } from "./guides.js";
import { kindOf } from "./kinds.js";
import { amazonLink, amazonRel, isListed } from "./selling.js";
import { setupsFrom } from "./setups.js";

export const FULL_LIST = "/js/full-list.js";

export function fullListScript({ shop, products }) {
  const listed = products.filter((product) => isListed(product, shop));
  const list = listed.map((product) => {
    const { id, name, maker, category, description, details, rating } = product;
    return { id, name, maker, category, photo: photoPath(product), text: [searchWords[id], description, ...details.map(({ value }) => value)].filter(Boolean).join(" "), details, kind: kindOf(product, listed), ...(shop.affiliate ? { amazon: amazonLink(product, shop.tag), rel: amazonRel(shop.tag) } : { price: cents(product.price), soldOut: isSoldOut(product), stars: rating.stars, count: rating.count }) };
  });
  const pages = [
    ...setupsFrom(listed).map(({ id, name, text }) => ({ path: `/setups/${id}/`, name: `${name} setup`, text })),
    ...guidesFrom(listed).map(({ id, title, description }) => ({ path: `/guides/${id}/`, name: title, text: description })),
  ];
  return `// Written from the list of products (worker/full-list.js). Amounts are in cents.\nexport const products = ${JSON.stringify(list)};\nexport const pages = ${JSON.stringify(pages)};\n`;
}
