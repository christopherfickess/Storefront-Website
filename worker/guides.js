// Buying guides (content/guides.json). Their text links to products by id, as in [a switch](tp-link-tl-sg1005d).
// A link to a product that isn't on the list becomes plain text, and a guide with fewer than two left isn't shown.
import guides from "../content/guides.json" with { type: "json" };
import { escapeHtml } from "../public/js/html.js";

const LINK = /\[([^\]]+)\]\(([^)]+)\)/g;
const linksIn = ({ sections }) => [...new Set(sections.flatMap(({ text }) => text.flatMap((words) => [...words.matchAll(LINK)].map(([, , target]) => target))))];

export const productsIn = (guide) => linksIn(guide).filter((target) => !target.startsWith("https://"));
export const GUIDE_PATHS = ["/guides/", ...guides.map(({ id }) => `/guides/${id}/`)];

export const guidesFrom = (products) =>
  guides.map((guide) => ({ ...guide, products: productsIn(guide).map((id) => products.find((product) => product.id === id)).filter(Boolean) })).filter((guide) => guide.products.length > 1);

// A paragraph as HTML.
export const paragraph = (text, products) =>
  escapeHtml(text).replace(LINK, (_, words, target) => (target.startsWith("https://") ? `<a href="${target}">${words}</a>` : products.some(({ id }) => id === target) ? `<a href="/shop/${target}/">${words}</a>` : words));
