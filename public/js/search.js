// The search box. It opens over the page you're on, and shows products while you type.
import { find } from "./find.js";
import { products, pages } from "./full-list.js";
import { escapeHtml } from "./html.js";
import { dollars } from "./price-rules.js";

const MOST = 8;
const dialog = Object.assign(document.createElement("dialog"), { className: "search" });
dialog.setAttribute("aria-label", "Search");
dialog.innerHTML = `<form role="search"><input type="search" aria-label="Search products" placeholder="Search products" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"><button type="button" class="text-button">Close</button></form>
  <p class="small" role="status"></p><ul></ul>`;
document.body.append(dialog);
const [input, close, status, results] = ["input", "button", "p", "ul"].map((name) => dialog.querySelector(name));

const product = ({ id, name, maker, photo, price, soldOut }) => `<li><a href="/shop/${id}/"><span class="tile"><img src="${photo}-400.webp" alt="" width="400" height="400"></span><span><b>${escapeHtml(name)}</b><span class="small">${escapeHtml(maker)}</span></span>${price === undefined ? "" : `<span>${soldOut ? "Sold out" : dollars(price)}</span>`}</a></li>`;
const page = ({ path, name, text }) => `<li><a href="${path}" class="search-page"><span><b>${escapeHtml(name)}</b><span class="small">${escapeHtml(text)}</span></span></a></li>`;

function draw() {
  const text = input.value.trim();
  const found = find(products, text), foundPages = find(pages, text).slice(0, 3);
  results.innerHTML = [...found.slice(0, MOST).map(product), ...foundPages.map(page)].join("");
  const count = found.length + foundPages.length;
  status.textContent = !text ? "Try a brand, a kind of product or what it works with." : !count ? `Nothing found for "${text}".` : found.length > MOST ? `${found.length} products. These fit best.` : `${count} ${count === 1 ? "result" : "results"}`;
}

input.addEventListener("input", draw);
close.addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (event) => event.target === dialog && dialog.close()); // outside the box
dialog.querySelector("form").addEventListener("submit", (event) => {
  event.preventDefault();
  results.querySelector("a")?.click();
});
// The arrow keys go through the results.
dialog.addEventListener("keydown", (event) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  const stops = [input, ...results.querySelectorAll("a")];
  event.preventDefault();
  stops[Math.max(0, Math.min(stops.length - 1, stops.indexOf(document.activeElement) + step))].focus();
});

export function openSearch() {
  if (dialog.open) return;
  dialog.showModal();
  input.select();
  draw();
}
