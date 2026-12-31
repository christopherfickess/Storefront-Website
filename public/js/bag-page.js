import { readBag, saveBag } from "./bag.js";
import { shop } from "./catalog.js";
import { bagSums, escapeHtml } from "./html.js";
import { dollars, findProduct, priceOfLine } from "./pricing.js";

const list = document.querySelector("#lines");

function row(line) {
  const { id, name, photo } = findProduct(line.id), label = escapeHtml(name);
  return `<li class="line">
    <div class="tile"><img src="${escapeHtml(photo)}-400.webp" alt="" width="400" height="400"></div>
    <div>
      <h2><a href="/shop/${id}/">${label}</a></h2>
      <div class="line-controls">
        <div class="stepper">
          <button type="button" id="less-${id}" data-id="${id}" data-step="-1" aria-label="One fewer ${label}">−</button>
          <b>${line.quantity}</b>
          <button type="button" id="more-${id}" data-id="${id}" data-step="1" aria-label="One more ${label}"${line.quantity >= shop.maxOfOneProduct ? " disabled" : ""}>+</button>
        </div>
        <button type="button" class="text-button" data-id="${id}" data-remove aria-label="Remove ${label}">Remove</button>
      </div>
    </div>
    <p>${dollars(priceOfLine(line))}</p>
  </li>`;
}

function show() {
  const lines = readBag();
  document.querySelector("#full").hidden = lines.length === 0;
  document.querySelector("#empty").hidden = lines.length > 0;
  list.innerHTML = lines.map(row).join("");
  document.querySelector("#sums").innerHTML = bagSums(lines);
}

list.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const lines = readBag();
  const line = lines.find((candidate) => candidate.id === button.dataset.id);
  if (!line) return show(); // removed in another tab
  line.quantity += Number(button.dataset.step || 0);
  const gone = "remove" in button.dataset || line.quantity < 1;
  saveBag(gone ? lines.filter((other) => other !== line) : lines);
  show();
  // The list is drawn again, so put the focus back where it was.
  const next = !gone && document.getElementById(button.id);
  (next && !next.disabled ? next : document.querySelector("h1")).focus();
});
addEventListener("storage", show);
addEventListener("pageshow", show);
show();
