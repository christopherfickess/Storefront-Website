// How the shop sells: with its own demo checkout, or with links to Amazon that can earn its owner a commission.
// Amazon's rules for affiliates shape the second one: no prices or star ratings that were typed in by hand, links that go
// straight to Amazon, and a fixed sentence that says the owner earns from them.
import affiliateWords from "../content/affiliate.json" with { type: "json" };
import shop from "../content/shop.json" with { type: "json" };

const WAYS = ["demo", "affiliate"];
export const DISCLOSURE = "As an Amazon Associate I earn from qualifying purchases."; // Amazon's own wording
const AMAZON = "https://www.amazon.com";
const ANY_MAKER = "Various makers"; // for things like cables, where the brand doesn't matter

// The words and settings the pages are drawn with.
export const shopWith = ({ way, tag }) => (way === "affiliate" ? { ...shop, ...affiliateWords, affiliate: true, tag } : shop);

export async function readSelling(env) {
  const { results } = await env.DB.prepare("SELECT name, value FROM settings WHERE name IN ('selling', 'tag')").all();
  const saved = Object.fromEntries(results.map(({ name, value }) => [name, value]));
  return { way: WAYS.includes(saved.selling) ? saved.selling : "demo", tag: saved.tag ?? "" };
}

// Without a tag it is a normal link that earns nothing.
export function amazonLink({ asin, maker, name }, tag) {
  const link = new URL(asin ? `/dp/${asin}` : "/s", AMAZON);
  const [brand] = maker.split(",");
  if (!asin) link.searchParams.set("k", maker === ANY_MAKER || name.startsWith(brand) ? name : `${brand} ${name}`);
  if (tag) link.searchParams.set("tag", tag);
  return link.href;
}

// What search engines are told about the link. Amazon links that earn something are ads.
export const amazonRel = (tag) => `${tag ? "sponsored " : ""}nofollow noopener`;

// The product's code, from its address on Amazon or typed by itself. Returns null for anything else.
export function asinFrom(text) {
  if (/^[a-z0-9]{10}$/i.test(text)) return text.toUpperCase();
  const address = text.startsWith("http") ? text : `https://${text}`;
  if (!URL.canParse(address)) return null;
  const { hostname, pathname } = new URL(address);
  if (!/^(www\.|smile\.|m\.)?amazon\.com$/.test(hostname)) return null;
  return pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([a-z0-9]{10})(?:\/|$)/i)?.[1].toUpperCase() ?? null;
}

export const isTag = (text) => /^[a-z0-9][a-z0-9-]{0,60}-\d{2}$/i.test(text);

// A product added without a price and rating can't be in the demo checkout.
export const isListed = (product, { affiliate }) => product.state !== "hidden" && (affiliate || (product.price > 0 && product.rating.stars > 0));
