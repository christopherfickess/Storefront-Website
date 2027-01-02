// The compare page. The products are in the address, so a link shares the comparison.
import { rowsOf } from "./compare-rows.js";
import { products } from "./full-list.js";
import { escapeHtml } from "./html.js";
import { dollars } from "./price-rules.js";

const MOST = 4;
const view = document.querySelector("#comparison");
const asked = () => new URLSearchParams(location.search).get("products")?.split(",") ?? [];
const addressOf = (ids) => `/compare/${ids.length ? `?products=${ids.join(",")}` : ""}`;

const row = (name, cells) => `<tr><th scope="row">${escapeHtml(name)}</th>${cells.map((cell) => `<td>${cell}</td>`).join("")}</tr>`;
const column = ({ id, name, maker, photo }) => `<th scope="col"><a href="/shop/${id}/"><span class="tile"><img src="${photo}-400.webp" alt="" width="400" height="400"></span>${escapeHtml(name)}</a><span class="small">${escapeHtml(maker)}</span></th>`;
const remove = ({ id, name }, chosen) => `<a href="${addressOf(chosen.filter((other) => other.id !== id).map((other) => other.id))}" data-go>Remove<span class="unseen"> ${escapeHtml(name)}</span></a>`;
const buy = ({ amazon, rel, name, id, soldOut }) => (amazon ? `<a class="button compact" href="${escapeHtml(amazon)}" rel="${escapeHtml(rel)}">View on Amazon<span class="unseen">: ${escapeHtml(name)}</span></a>` : soldOut ? "Sold out" : `<a class="button compact" href="/shop/${id}/">See it<span class="unseen">: ${escapeHtml(name)}</span></a>`);

function draw() {
  const chosen = [...new Set(asked())].map((id) => products.find((product) => product.id === id)).filter(Boolean).slice(0, MOST);
  if (!chosen.length) {
    view.innerHTML = '<p class="lead">Tick "Compare" under two to four products on the list, and see them next to each other here.</p><a class="button" href="/shop/">See the list</a>';
    return;
  }
  const selling = chosen[0].price !== undefined;
  view.innerHTML = `<div class="compare-scroll" role="region" aria-label="Comparison" tabindex="0"><table class="compare">
      <thead><tr><td></td>${chosen.map(column).join("")}</tr></thead>
      <tbody>
        ${selling ? row("Price", chosen.map(({ price }) => dollars(price))) + row("Rating", chosen.map(({ stars, count }) => `${stars} stars from ${escapeHtml(count)} on Amazon`)) : ""}
        ${row("Kind", chosen.map(({ category }) => escapeHtml(category)))}
        ${rowsOf(chosen).map(([name, values]) => row(name, values.map((value) => (value ? escapeHtml(value) : '<span aria-hidden="true">–</span><span class="unseen">Not listed</span>')))).join("")}
        ${row("Buy", chosen.map(buy))}
        ${chosen.length > 1 ? row("Change", chosen.map((product) => remove(product, chosen))) : ""}
      </tbody>
    </table></div>
    ${chosen.length < MOST ? `<p><a class="text-link" href="/shop/?compare=${chosen.map(({ id }) => id).join(",")}">${chosen.length === 1 ? "Add products to compare it with" : "Add another product"}</a></p>` : ""}`;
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
