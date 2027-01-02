// The search box. It opens over the page you're on, and shows products while you type.
import { find } from "./find.js";
import { products, pages } from "./full-list.js";
import { escapeHtml } from "./html.js";
import { dollars } from "./price-rules.js";

const MOST = 8;
const dialog = Object.assign(document.createElement("dialog"), { className: "search" });
dialog.setAttribute("aria-label", "Search");
dialog.innerHTML = `<form role="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg><input type="search" aria-label="Search products" placeholder="Search products" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"><button type="button" aria-label="Close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></form>
  <div class="found"><p class="small" role="status"></p><ul></ul><div class="ideas"></div></div>`;
document.body.append(dialog);
const [input, close, status, results, ideas] = ["input", "button", "p", "ul", ".ideas"].map((name) => dialog.querySelector(name));

const product = ({ id, name, maker, photo, price, soldOut }) => `<li><a href="/shop/${id}/"><span class="tile"><img src="${photo}-400.webp" alt="" width="400" height="400"></span><span><b>${escapeHtml(name)}</b><span class="small">${escapeHtml(maker)}</span></span>${price === undefined ? "" : `<span>${soldOut ? "Sold out" : dollars(price)}</span>`}</a></li>`;
const page = ({ path, name, text }) => `<li><a href="${path}" class="search-page"><span><b>${escapeHtml(name)}</b><span class="small">${escapeHtml(text)}</span></span></a></li>`;

// What to show before anything is typed: the kinds of products, and the setups.
const kinds = [...new Set(products.map(({ category }) => category))];
const setups = pages.filter(({ path }) => path.startsWith("/setups/"));
ideas.innerHTML = `<h2>Browse</h2><div class="chips">${kinds.map((kind) => `<button type="button">${escapeHtml(kind)}</button>`).join("")}</div>
  ${setups.length ? `<h2>Start from a goal</h2><ul>${setups.map(page).join("")}</ul>` : ""}`;

function draw() {
  const text = input.value.trim();
  ideas.hidden = Boolean(text);
  if (kinds.includes(text)) {
    const inside = products.filter(({ category }) => category === text);
    results.innerHTML = inside.map(product).join("");
    status.textContent = `${inside.length} ${inside.length === 1 ? "product" : "products"}`;
    return;
  }
  const found = find(products, text), foundPages = find(pages, text).slice(0, 3);
  results.innerHTML = [...found.slice(0, MOST).map(product), ...foundPages.map(page)].join("");
  const count = found.length + foundPages.length;
  status.textContent = !text ? "" : !count ? `Nothing found for "${text}".` : found.length > MOST ? `${found.length} products. These fit best.` : `${count} ${count === 1 ? "result" : "results"}`;
}

input.addEventListener("input", draw);
for (const button of ideas.querySelectorAll("button")) {
  button.addEventListener("click", () => {
    input.value = button.textContent;
    draw();
    results.querySelector("a").focus(); // not the box, so a phone's keyboard makes room
  });
}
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
