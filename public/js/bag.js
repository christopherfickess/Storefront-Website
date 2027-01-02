// The shopping bag. It is kept in this browser only, until an order is placed.
import { mostOf, readLine } from "./pricing.js";

const KEY = "shortlist-bag";
let unsaved = null; // the bag when the browser doesn't allow storage

export function readBag() {
  let stored = unsaved;
  try { stored ??= JSON.parse(localStorage.getItem(KEY)); } catch {}
  return Array.isArray(stored) ? stored.map(readLine).filter(Boolean).map(({ id, quantity }) => ({ id, quantity: Math.min(quantity, mostOf(id)) })) : []; // some may have been sold since
}

export function saveBag(lines) {
  try {
    localStorage.setItem(KEY, JSON.stringify(lines));
    unsaved = null;
  } catch {
    unsaved = lines;
  }
  showCount();
}

export function addToBag({ id, quantity }) {
  const lines = readBag();
  const existing = lines.find((line) => line.id === id);
  if (existing) existing.quantity = Math.min(mostOf(id), existing.quantity + quantity);
  else lines.push({ id, quantity });
  saveBag(lines);
}

export function showCount() {
  const shown = document.querySelector("#bag-count");
  if (!shown) return; // the shop links to Amazon
  const count = readBag().reduce((sum, line) => sum + line.quantity, 0);
  shown.textContent = count || "";
}
