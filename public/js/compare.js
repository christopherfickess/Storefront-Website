// The compare page, for products of one kind. The products are in the address, so a link shares the comparison.
import { rowsOf } from "./compare-rows.js";
import { products } from "./full-list.js";
import { escapeHtml } from "./html.js";
import { dollars } from "./price-rules.js";

const MOST = 4;
const kinds = [...new Set(products.map(({ kind }) => kind))].filter(Boolean);
const view = document.querySelector("#comparison");
const asked = () => new URLSearchParams(location.search).get("products")?.split(",") ?? [];
const addressOf = (ids) => `/compare/${ids.length ? `?products=${ids.join(",")}` : ""}`;

const row = (name, cells) => `<tr><th scope="row">${escapeHtml(name)}</th>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
const column = ({ id, name, maker, photo }) => `<th scope="col"><a href="/shop/${id}/"><span class="tile"><img src="${photo}-400.webp" alt="" width="400" height="400"></span>${escapeHtml(name)}</a><span class="small">${escapeHtml(maker)}</span></th>`;
const remove = ({ id, name }, chosen) => `<a href="${addressOf(chosen.filter((other) => other.id !== id).map((other) => other.id))}" data-go>Remove<span class="unseen"> ${escapeHtml(name)}</span></a>`;
const buy = ({ amazon, rel, name, id, soldOut }) => (amazon ? `<a class="button compact" href="${escapeHtml(amazon)}" rel="${escapeHtml(rel)}">View on Amazon<span class="unseen">: ${escapeHtml(name)}</span></a>` : soldOut ? "Sold out" : `<a class="button compact" href="/shop/${id}/">See it<span class="unseen">: ${escapeHtml(name)}</span></a>`);

function draw() {
  const found = [...new Set(asked())].map((id) => products.find((product) => product.id === id)).filter((product) => product?.kind);
  const kind = found[0]?.kind;
  const same = products.filter((product) => product.kind === kind);
  const chosen = found.filter((product) => same.includes(product)).slice(0, MOST);
  const others = kinds.filter((name) => name !== kind);
  const choices = others.length ? `<ul class="chips">${others.map((name) => `<li><a href="${addressOf(products.filter((product) => product.kind === name).slice(0, MOST).map(({ id }) => id))}" data-go>${escapeHtml(name)}</a></li>`).join("")}</ul>` : "";
  if (!chosen.length) {
    view.innerHTML = `<p class="lead">Pick a kind of product, and see them next to each other.</p>${choices}`;
    return;
  }
  const selling = chosen[0].price !== undefined;
  view.innerHTML = `<h2>${escapeHtml(kind)}</h2>
    <div class="compare-scroll" role="region" aria-label="${escapeHtml(kind)}" tabindex="0"><table class="compare">
      <thead><tr><td></td>${chosen.map(column).join("")}</tr></thead>
      <tbody>
        ${selling ? row("Price", chosen.map(({ price }) => dollars(price))) + row("Rating", chosen.map(({ stars, count }) => `${stars} stars from ${escapeHtml(count)} on Amazon`)) : ""}
        ${rowsOf(chosen).map(([name, values]) => row(name, values.map((value) => (value ? escapeHtml(value) : '<span aria-hidden="true">–</span><span class="unseen">Not listed</span>')))).join("")}
        ${row("Buy", chosen.map(buy))}
        ${chosen.length > 1 ? row("Change", chosen.map((product) => remove(product, chosen))) : ""}
      </tbody>
    </table></div>
    ${chosen.length < Math.min(MOST, same.length) ? `<p><a class="text-link" href="/shop/?compare=${chosen.map(({ id }) => id).join(",")}">${chosen.length === 1 ? "Add products to compare it with" : "Add another one"}</a></p>` : ""}${choices ? `
    <h2>Compare something else</h2>${choices}` : ""}`;
}

view.addEventListener("click", (event) => {
  const link = event.target.closest("[data-go]");
  if (!link || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  history.pushState(null, "", link.href);
  draw();
  document.querySelector("h1").focus();
});
addEventListener("popstate", draw);
draw();
