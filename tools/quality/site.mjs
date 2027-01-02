// What the quality and security checks look at: which pages exist, which ones Lighthouse runs on, and how heavy a page may be.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

export const SITE = {
  name: "Shortlist",
  lighthouse: ["/", "/shop/", "/shop/switch-pro-controller/", "/help/", "/setups/gaming-corner/", "/guides/which-controller/"],
  minimum: {},
  // Links whose # part is read by a script, so no element has that id.
  scriptAnchors: ["/account/#sign-in"],
  // The most a page may download at 1440 px, with every image loaded.
  budgetKB: 500,
  budgetOverrides: {},
};

// The check servers only serve files, so they answer /api/ themselves, the way the real site does once it takes test payments.
const airtag = { id: "airtag", name: "AirTag", quantity: 1, price: 2900 };
const orderAt = (id, status, payment = "paid") => ({ id, number: 1000 + id, status, payment, email: "sam@example.com", name: "Sam Sample", street: "12 Example Street", city: "Tulsa", state: "OK", zip: "74103", account: "Sam", lines: [airtag], items: 2900, delivery: 599, total: 3499, createdAt: 1798700000 });
const API_ANSWERS = {
  "/api/visits": {},
  "/api/account/admin": { state: "ok", canReply: true, messages: [{ id: 1, name: "Sam Sample", email: "sam@example.com", order: "1002", account: "Sam", message: "Hello", status: "new", waiting: false, inAccount: true, conversation: [], createdAt: 1798700000 }], orders: [orderAt(2, "ordered"), orderAt(1, "packed")], products: JSON.parse(readFileSync("content/products.json", "utf8")).map((product) => ({ ...product, state: "selling", picture: `/img/products/${product.id}` })), replies: [], selling: { way: "demo", tag: "" }, discounts: [{ code: "WELCOME10", percent: 10, amount: 0, least: 5000, endsAt: 1830000000, most: 100, used: 3, paused: 0 }], views: 1234, latest: [{ id: 1, who: "Sam", action: "order-packed", subject: "1", title: "order 1001", createdAt: 1798700000 }] },
  "/api/account": { signedIn: false }, // a signed-out visitor
  "/api/shop": { payments: true, codes: true },
  "/api/orders": { number: 1001, status: "packed", payment: "paid", firstName: "Sam", city: "Tulsa", state: "OK", lines: [airtag], items: 2900, delivery: 599, total: 3499 },
};
export function apiAnswer(url) {
  const path = Object.keys(API_ANSWERS).find((start) => url.startsWith(start));
  return path && { body: JSON.stringify(API_ANSWERS[path]), type: "application/json" };
}

// Every page (a folder with index.html) as a URL path like /help/. root is the published folder.
export function allPages(root) {
  const pages = [];
  const walk = (folder) => {
    if (existsSync(join(root, folder, "index.html"))) pages.push(`/${folder ? folder + "/" : ""}`);
    for (const entry of readdirSync(join(root, folder))) if (statSync(join(root, folder, entry)).isDirectory()) walk(folder ? `${folder}/${entry}` : entry);
  };
  walk("");
  return pages.sort();
}
