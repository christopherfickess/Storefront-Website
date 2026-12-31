// What the quality and security checks look at: which pages exist, which ones Lighthouse runs on, and how heavy a page may be.
import { readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";

export const SITE = {
  name: "Shortlist",
  lighthouse: ["/", "/shop/", "/shop/switch-pro-controller/", "/help/"],
  minimum: {},
  // Links whose # part is read by a script, so no element has that id.
  scriptAnchors: ["/account/#sign-in"],
  // The most a page may download at 1440 px, with every image loaded.
  budgetKB: 500,
  budgetOverrides: {},
};

// The check servers only serve files, so they answer /api/ themselves, the way the real site does once it takes test payments.
const API_ANSWERS = {
  "/api/account": { signedIn: false }, // a signed-out visitor
  "/api/shop": { payments: true },
  "/api/orders": { number: 1001, status: "packed", payment: "paid", firstName: "Sam", city: "Tulsa", state: "OK", lines: [{ id: "airtag", name: "AirTag", quantity: 1, price: 2900 }], items: 2900, delivery: 599, total: 3499 },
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
