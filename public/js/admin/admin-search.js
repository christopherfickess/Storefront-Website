// Search over everything on the admin page, and the spreadsheets.
import { callAccount } from "../account/account-api.js";
import { html } from "../account/core.js";
import { dollars } from "../price-rules.js";
import { customersOf, matches, spreadsheet } from "./admin-data.js";
import { LABELS, PAYMENTS, stageOf } from "./admin-orders.js";
import { counted, day } from "./admin-parts.js";
import { STATUS } from "./admin-messages.js";
import { STATES } from "./admin-products.js";

const inCents = (cents) => (cents / 100).toFixed(2);
// Like 2027-01-31 14:05:00, which every spreadsheet program reads as a time.
const time = (seconds) => new Date(seconds * 1000).toLocaleString("sv-SE");

const groupsOf = ({ orders, messages, products, replies }, typed) => [
  ["Orders", orders
    .filter((order) => matches(typed, [order.number, order.name, order.email, order.account, order.street, order.city, order.state, order.zip, LABELS[stageOf(order)], ...order.lines.map(({ name }) => name)]))
    .map((order) => [`Order ${order.number}, ${order.name}`, `${LABELS[stageOf(order)]}, ${dollars(order.total)}, ${day(order.createdAt)}`, `#orders=${order.id}`])],
  ["Messages", messages
    .filter((message) => matches(typed, [message.name, message.email, message.account, message.order, message.message, ...message.conversation.map(({ text }) => text)]))
    .map((message) => [message.name, `${STATUS[message.status]}, ${day(message.createdAt)}`, `#messages=${message.id}`])],
  ["Products", products
    .filter((product) => matches(typed, [product.name, product.maker, product.category, product.description]))
    .map((product) => [product.name, `${STATES[product.state]}, ${product.price ? dollars(Math.round(product.price * 100)) : "no price"}`, `#product=${product.id}`])],
  ["Saved replies", replies.filter((reply) => matches(typed, [reply.name, reply.text])).map((reply) => [reply.name, "", "#replies"])],
].filter(([, found]) => found.length);

const FILES = {
  orders: {
    columns: { number: "Order", placed: "Placed", stage: "Status", paid: "Payment", name: "Name", email: "Email", street: "Street", city: "City", state: "State", zip: "ZIP code", products: "Products", items: "Items", code: "Discount code", discount: "Discount", delivery: "Delivery", total: "Total" },
    rows: ({ orders }) => orders.map((order) => ({ ...order, placed: time(order.createdAt), stage: LABELS[stageOf(order)], paid: PAYMENTS[order.payment], products: order.lines.map(({ name, quantity }) => `${quantity} x ${name}`).join("; "), items: inCents(order.items), discount: order.discount ? inCents(order.discount) : "", delivery: inCents(order.delivery), total: inCents(order.total) })),
  },
  messages: {
    columns: { sent: "Sent", status: "Status", name: "Name", email: "Email", order: "Order", message: "Message", emails: "Emails since" },
    rows: ({ messages }) => messages.map((message) => ({ ...message, sent: time(message.createdAt), status: STATUS[message.status], emails: message.conversation.length })),
  },
  customers: {
    columns: { name: "Name", email: "Email", account: "Account", orders: "Orders", spent: "Spent", messages: "Messages", latest: "Last seen" },
    rows: (data) => customersOf(data).map((customer) => ({ ...customer, spent: inCents(customer.spent), latest: time(customer.latest) })),
  },
  products: {
    columns: { name: "Name", maker: "Maker", category: "Category", price: "Price", state: "State", stock: "In stock", stars: "Stars", source: "Rating from" },
    rows: ({ products }) => products.map((product) => ({ ...product, price: product.price ? product.price.toFixed(2) : "", state: STATES[product.state], stars: product.rating.stars || "", source: product.rating.source })),
  },
};

export function showSearch(page, options) {
  const { data } = page;
  page.showTab("search", html`
    <h2 class="admin-title" tabindex="-1">Search</h2>
    <label class="field admin-search"><span>Find an order, message, product or saved reply</span><input type="search" data-search autocomplete="off" placeholder="A name, an email address or an order number" /></label>
    <p class="account-hint" role="status" data-count></p>
    <div data-results></div>
    <section class="panel admin-wide" aria-labelledby="download-title">
      <h3 id="download-title">Download as a spreadsheet</h3>
      <p>The files open in Excel, Google Sheets and Numbers. They hold people's details, so delete them when you're done.${data.orders.length >= 500 || data.messages.length >= 500 ? " Only the newest 500 orders and messages are in them." : ""}</p>
      <div class="account-actions">${Object.keys(FILES).map((kind) => html`<button class="button compact ghost" type="button" data-action="download-${kind}">${kind[0].toUpperCase() + kind.slice(1)}</button>`)}</div>
    </section>
  `, options);

  page.view.querySelector("[data-search]").addEventListener("input", ({ target }) => {
    const typed = target.value.trim();
    const groups = typed ? groupsOf(data, typed) : [];
    page.view.querySelector("[data-count]").textContent = typed ? `${counted(groups.reduce((sum, [, found]) => sum + found.length, 0), "result")}.` : "";
    page.view.querySelector("[data-results]").innerHTML = groups.map(([title, found]) => html`
      <section class="panel admin-wide"><h3>${title}</h3>
        <ul class="security-list">${found.map(([text, note, hash]) => html`<li><a href="${hash}">${text}</a>${note ? html`<p class="security-when">${note}</p>` : ""}</li>`)}</ul>
      </section>`).join("");
  });
  for (const [kind, { columns, rows }] of Object.entries(FILES)) {
    page.onClick(`download-${kind}`, async () => {
      await callAccount("/admin/exported", {}); // lists it under Activity
      page.save(`shortlist-${kind}-${time(Date.now() / 1000).slice(0, 10)}.csv`, "text/csv", spreadsheet(columns, rows(data)));
      page.say("Downloaded.");
    });
  }
}
