// Small pieces the admin page's views share.
import { html } from "../account/core.js";

// Drawn as lines in a 24 by 24 box.
const ICONS = {
  overview: "M4 11.5 12 5l8 6.5M6.5 10v9h11v-9",
  orders: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  products: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  messages: "M4 6h16v12H4zM4 7l8 6 8-6",
  discounts: "M4 12V4h8l8 8-8 8zM8.5 8.5v.01",
  replies: "M4 5h16v11H11l-4 4v-4H4zM8 9h8M8 12h5",
  visitors: "M5 19v-6M12 19V5M19 19v-9",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20",
  activity: "M12 20a8 8 0 1 0-8-8M4 7v5h5M12 8v4.5l3 2",
};
export const icon = (name) => html`<svg class="admin-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}" /></svg>`;

export const counted = (count, one) => `${count.toLocaleString("en-US")} ${one}${count === 1 ? "" : "s"}`;
export const mark = (text, waiting) => html`<span class="admin-mark${waiting ? " is-waiting" : ""}">${text}</span>`;

export const day = (seconds) => new Date(seconds * 1000).toLocaleDateString("en-US", { dateStyle: "medium" });
export const moment = (seconds) => new Date(seconds * 1000).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

// Buttons that narrow down a list. kinds is [name, label] pairs, and every item says what it is with data-kind.
// A kind nobody has is left out, and so is the whole row when there is nothing to choose between.
export function filterBar(kinds, itemKinds) {
  const present = kinds.map(([name, label]) => [name, label, itemKinds.filter((kind) => kind === name).length]).filter(([, , count]) => count);
  if (present.length < 2) return "";
  const button = (name, label, count) => html`<button type="button" data-filter="${name}" aria-pressed="${name === "" ? "true" : "false"}">${label} (${count})</button>`;
  return html`<div class="chips" role="group" aria-label="Show">${button("", "All", itemKinds.length)}${present.map((kind) => button(...kind))}</div>`;
}

export function watchFilters(root) {
  const buttons = root.querySelectorAll("[data-filter]");
  for (const chosen of buttons) {
    chosen.addEventListener("click", () => {
      for (const button of buttons) button.setAttribute("aria-pressed", String(button === chosen));
      for (const item of root.querySelectorAll("[data-kind]")) item.hidden = Boolean(chosen.dataset.filter) && item.dataset.kind !== chosen.dataset.filter;
    });
  }
}

// The latest changes, on the overview and on the activity page. A product that is still there gets a link.
const DONE = {
  "message-new": "Reopened the message from", "message-answered": "Answered", "message-closed": "Closed the message from", "message-replied": "Replied to", "message-deleted": "Deleted a message",
  "order-ordered": "Moved back to ordered:", "order-packed": "Packed", "order-shipped": "Shipped", "order-delivered": "Delivered", "order-deleted": "Deleted an order",
  "product-added": "Added", "product-changed": "Changed", "product-selling": "Put on sale:", "product-sold-out": "Marked as sold out:", "product-hidden": "Hid", "product-moved": "Moved on the list:", "product-deleted": "Deleted a product",
  "discount-added": "Added the discount code", "discount-paused": "Paused the discount code", "discount-started": "Started again the discount code", "discount-deleted": "Deleted a discount code",
  "reply-added": "Saved the reply", "reply-changed": "Changed the saved reply", "reply-deleted": "Deleted a saved reply",
  "shop-demo": "Set the shop to its demo checkout", "shop-affiliate": "Set the shop to Amazon links",
  "list-downloaded": "Downloaded a spreadsheet",
  "admin-added": "An admin was added on GitHub", "admin-removed": "An admin was removed on GitHub",
};

export function whatWasDone({ action, subject, title }) {
  const words = DONE[action] ?? action;
  if (/^(admin|shop)-/.test(action) || action.endsWith("-deleted") || action === "list-downloaded") return words;
  if (!title) return `${words} ${{ order: "an order", message: "somebody", product: "a product", reply: "" }[action.split("-")[0]]} (deleted since)`;
  return action.startsWith("product-") ? html`${words} <a href="#product=${subject}">${title}</a>` : `${words} ${title}`;
}
export const whoDid = ({ who, action }) => who ?? (action.startsWith("admin-") ? "GitHub" : "A deleted account");
export const activityList = (entries) => html`<ul class="security-list">${entries.map((entry) => html`<li><p>${whatWasDone(entry)}</p><p class="security-when">${whoDid(entry)}, ${moment(entry.createdAt)}</p></li>`)}</ul>`;
