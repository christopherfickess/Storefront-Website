// The products somebody looked at last, for the bottom of each product's page. The list stays in this browser.
import { products, shop } from "./catalog.js";
import { escapeHtml } from "./html.js";
import { dollars } from "./price-rules.js";

const KEY = "shortlist-seen";
const MOST = 5; // the one on this page, and four to show

function read() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

const card = ({ id, name, photo, price, soldOut }) => `<a class="card" href="/shop/${id}/"><span class="tile"><img src="${photo}-400.webp" alt="" width="400" height="400" loading="lazy"></span><span class="card-top"><b>${escapeHtml(name)}</b>${shop.affiliate ? "" : `<span>${soldOut ? "Sold out" : dollars(price)}</span>`}</span></a>`;

export function showSeen(section, current) {
  const earlier = read().filter((id) => id !== current);
  try { localStorage.setItem(KEY, JSON.stringify([current, ...earlier].slice(0, MOST))); } catch {} // not allowed, so there is nothing to show next time
  const found = earlier.map((id) => products.find((product) => product.id === id)).filter(Boolean).slice(0, MOST - 1);
  if (!found.length) return;
  section.querySelector(".grid").innerHTML = found.map(card).join("");
  section.hidden = false;
  section.querySelector("button").addEventListener("click", () => {
    try { localStorage.removeItem(KEY); } catch {}
    section.hidden = true;
    document.querySelector("h1").focus({ preventScroll: true });
  });
}
