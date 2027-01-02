// Choosing the parts of a setup. The choice is in the page's address, so a link shares it and going back keeps it.
import { callAccount } from "./account/account-api.js";
import { addToBag } from "./bag.js";
import { shop } from "./catalog.js";
import { escapeHtml } from "./html.js";
import { dollars, findProduct, totals } from "./pricing.js";

const form = document.querySelector("#setup");
const boxes = [...form.querySelectorAll("input[name=part]")];
const shown = document.querySelector("#chosen");
const buttons = document.querySelectorAll("[data-needs-parts]");
const said = document.querySelector("#setup-status");
const link = document.querySelector("#setup-link");

const chosen = () => boxes.filter(({ checked }) => checked).map(({ value }) => value);
const addressOf = (parts) => location.origin + location.pathname + (parts.length ? `?parts=${parts.join(",")}` : "");

function draw() {
  const parts = boxes.filter(({ checked }) => checked);
  const forSale = parts.map(({ value }) => findProduct(value)).filter((product) => product && !product.soldOut);
  shown.innerHTML = parts.length
    ? `<ul class="short-lines">${parts.map(({ value, dataset }) => {
      const { name, price, soldOut } = findProduct(value) ?? { name: dataset.name };
      return `<li><a href="/shop/${value}/">${escapeHtml(name)}</a>${shop.affiliate ? `<a href="${escapeHtml(dataset.amazon)}" rel="${escapeHtml(dataset.rel)}">Amazon<span class="unseen">: ${escapeHtml(name)}</span></a>` : `<span>${soldOut ? "Sold out" : dollars(price)}</span>`}</li>`;
    }).join("")}</ul>${shop.affiliate ? "" : `<dl class="sums"><div class="total"><dt>Together</dt><dd>${dollars(totals(forSale.map(({ id }) => ({ id, quantity: 1 }))).items)}</dd></div></dl>`}`
    : "<p>Tick the parts you want, and they show up here.</p>";
  for (const button of buttons) button.disabled = !(button.id === "setup-bag" ? forSale : parts).length;
  link.hidden = true;
  said.textContent = "";
}

const asked = new URLSearchParams(location.search).get("parts")?.split(",").filter(Boolean) ?? [];
if (asked.length) for (const box of boxes) box.checked = asked.includes(box.value);
draw();
const missing = new Set(asked).size - chosen().length;
if (missing > 0) said.textContent = missing === 1 ? "One part of this setup isn't in the shop anymore." : `${missing} parts of this setup aren't in the shop anymore.`;

form.addEventListener("change", () => {
  history.replaceState(null, "", addressOf(chosen()));
  draw();
});

document.querySelector("#setup-share").addEventListener("click", async () => {
  link.value = addressOf(chosen());
  try {
    await navigator.clipboard.writeText(link.value);
    said.textContent = "Link copied. Anyone who opens it sees this setup.";
  } catch {
    // The browser doesn't allow it, so the link can be copied by hand.
    link.hidden = false;
    link.select();
    said.textContent = "Copy this link to share the setup.";
  }
});

document.querySelector("#setup-save").addEventListener("click", async ({ currentTarget: button }) => {
  button.disabled = true;
  said.textContent = "";
  try {
    await callAccount("/setups", { goal: form.dataset.goal, parts: chosen() });
    said.innerHTML = 'Saved. It\'s in <a href="/account/">your account</a>.';
  } catch (error) {
    if (error.code === "signed-out") said.innerHTML = '<a href="/account/#sign-in">Sign in</a> to save setups. Copy the link first, so you can come back to this one.';
    else said.textContent = error.message;
  }
  button.disabled = !chosen().length;
});

document.querySelector("#setup-bag")?.addEventListener("click", () => {
  for (const id of chosen()) if (!findProduct(id)?.soldOut) addToBag({ id, quantity: 1 });
  said.innerHTML = 'Added to your bag. <a href="/bag/">View bag</a>';
});
