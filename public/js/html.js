// Pieces of HTML that more than one page draws.
import { shop } from "./catalog.js";
import { dollars, totals } from "./pricing.js";

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

// Where an order can be, in order.
export const STEPS = { ordered: "Ordered", packed: "Packed", shipped: "Shipped", delivered: "Delivered" };

export const lineList = (lines) => `<ul class="short-lines">${lines.map(({ name, quantity, price }) => `<li><span>${quantity} × ${escapeHtml(name)}</span><span>${dollars(price)}</span></li>`).join("")}</ul>`;

export const sums = ({ items, discount, code, delivery, total }) => `<dl class="sums">
    <div><dt>Items</dt><dd>${dollars(items)}</dd></div>
    ${discount ? `<div><dt>Discount${code ? ` ${escapeHtml(code)}` : ""}</dt><dd>−${dollars(discount)}</dd></div>
    ` : ""}<div><dt>Delivery</dt><dd>${delivery ? dollars(delivery) : "Free"}</dd></div>
    <div class="total"><dt>Total</dt><dd>${dollars(total)}</dd></div>
  </dl>`;

export function bagSums(lines, discount) {
  const result = { ...totals(lines, discount), code: discount?.code };
  const missing = shop.delivery.freeFrom - result.items;
  return sums(result) + (missing > 0 ? `<p class="small">Add ${dollars(missing)} more for free delivery.</p>` : "");
}
