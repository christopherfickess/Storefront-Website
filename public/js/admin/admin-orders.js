// The orders, newest first, and the buttons that move each one along.
import { callAccount } from "../account/account-api.js";
import { html } from "../account/core.js";
import { STEPS } from "../html.js";
import { dollars } from "../price-rules.js";
import { filterBar, mark, moment, watchFilters } from "./admin-parts.js";

const NEXT = { ordered: ["packed", "Mark as packed"], packed: ["shipped", "Mark as shipped"], shipped: ["delivered", "Mark as delivered"] };
const NOT_PAID = "not-paid";
export const stageOf = ({ status, payment }) => (payment === "waiting" ? NOT_PAID : status);
export const LABELS = { [NOT_PAID]: "Not paid", ...STEPS };
export const PAYMENTS = { none: "No payment step", waiting: "Waiting for the test payment", paid: "Paid with a test card" };

function orderCard(order, index) {
  const { id, number, status, payment, name, email, street, city, state, zip, account, lines, code, discount, delivery, total, createdAt } = order;
  const stage = stageOf(order);
  const next = stage === NOT_PAID ? null : NEXT[status];
  const rows = [["Send to", `${street}, ${city}, ${state} ${zip}`], ["Email", email], ["Payment", PAYMENTS[payment]], ["Account", account]].filter(([, value]) => value);
  const which = html`<span class="unseen"> order ${number}</span>`;
  return html`
    <li class="panel admin-card" id="order-${id}" tabindex="-1" data-kind="${stage}">
      <div class="admin-card-head"><h3>Order ${number}, ${name}</h3>${mark(LABELS[stage], stage === "ordered")}</div>
      <p class="security-when">${moment(createdAt)}</p>
      <ul class="short-lines">
        ${lines.map((line) => html`<li><span>${line.quantity} × ${line.name}</span><span>${dollars(line.price)}</span></li>`)}
        ${discount ? html`<li><span>Discount, ${code}</span><span>−${dollars(discount)}</span></li>` : ""}
        <li><span>Delivery</span><span>${delivery ? dollars(delivery) : "Free"}</span></li>
        <li class="admin-total"><span>Total</span><span>${dollars(total)}</span></li>
      </ul>
      <dl class="account-details">${rows.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>
      ${next ? html`<div class="account-actions"><button class="button compact" type="button" data-action="next-${index}">${next[1]}<span class="unseen">, order ${number}</span></button></div>` : ""}
      <details>
        <summary>Change or delete${which}</summary>
        ${stage === NOT_PAID ? "" : html`
          <form data-form="status-${index}">
            <label class="field"><span>Where it is</span><select name="status">${Object.entries(STEPS).map(([value, label]) => html`<option value="${value}"${value === status ? html` selected` : ""}>${label}</option>`)}</select></label>
            <button class="button compact ghost" type="submit">Save</button>
          </form>`}
        <form data-form="delete-${index}">
          <p>Deleting also takes the order out of the customer's account, and its page stops working.</p>
          <button class="button compact danger" type="submit">Delete${which}</button>
        </form>
      </details>
    </li>`;
}

// chosen is the id of the order to go to, if there is one.
export function showOrders(page, options, chosen) {
  const { orders } = page.data;
  page.showTab("orders", html`
    <h2 class="admin-title" tabindex="-1">Orders</h2>
    <p class="account-hint">Newest first. Customers see each step on the order's page and in their account. An order is deleted after 12 months, and an unpaid one after three days.${orders.length >= 500 ? " Only the newest 500 show here." : ""}</p>
    ${orders.length ? "" : html`<section class="panel"><h3>No orders yet</h3><p>Every demo order shows up here. Place one yourself to try it: put something in the bag, check out, and use the sample details.</p><a class="button compact" href="/shop/">Open the shop</a></section>`}
    ${filterBar(Object.entries(LABELS), orders.map(stageOf))}
    <ul class="admin-list">${orders.map(orderCard)}</ul>
  `, options);
  watchFilters(page.view);
  orders.forEach(({ id, number, status }, index) => {
    const markAs = (next) => async () => {
      await callAccount("/admin/orders/mark", { id, status: next });
      await page.go(`#orders=${id}`, `Order ${number} is ${STEPS[next].toLowerCase()}.`);
    };
    page.onClick(`next-${index}`, () => markAs(NEXT[status][0])());
    if (page.view.querySelector(`[data-form="status-${index}"]`)) page.onSubmit(`status-${index}`, (fields) => markAs(fields.status.value)());
    page.onSubmit(`delete-${index}`, async () => {
      await callAccount("/admin/orders/delete", { id });
      await page.go("#orders", `Order ${number} is deleted.`);
    });
  });
  if (chosen) page.view.querySelector(`#order-${CSS.escape(chosen)}`)?.focus();
}
