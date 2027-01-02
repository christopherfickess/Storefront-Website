// Filters and sorts the shop page. The products themselves are in the page.
const grid = document.querySelector("#products");
const items = [...grid.children]; // each holds a card, and a "Compare" box if there are others of its kind
const cardOf = (item) => item.firstElementChild;
const buttons = document.querySelectorAll("[data-category]");
const sort = document.querySelector("#sort"); // not there without prices and ratings
const count = document.querySelector("#count");

for (const button of buttons) {
  button.addEventListener("click", () => {
    for (const other of buttons) other.setAttribute("aria-pressed", other === button);
    const { category } = button.dataset;
    for (const item of items) item.hidden = category !== "" && cardOf(item).dataset.in !== category;
    count.textContent = `${items.filter((item) => !item.hidden).length} products shown`;
  });
}

const price = (item) => Number(cardOf(item).dataset.price);
const stars = (item) => Number(cardOf(item).dataset.stars);
const ORDERS = { ours: () => 0, stars: (a, b) => stars(b) - stars(a), low: (a, b) => price(a) - price(b), high: (a, b) => price(b) - price(a) };
const applySort = () => grid.append(...[...items].sort(ORDERS[sort.value]));
sort?.addEventListener("change", applySort);
if (sort && sort.value !== "ours") applySort(); // the browser kept the choice after going back

// Ticking products to compare. They have to be of one kind, so the boxes of other kinds go away. They go in the address, so they are still ticked after going back.
const MOST = 4;
const boxes = [...grid.querySelectorAll("[name=compare]")];
const bar = document.querySelector("#compare-bar");
const [said, link, clear] = bar.children;
const kindOf = (id) => boxes.find((box) => box.value === id)?.dataset.kind;
let picked = (new URLSearchParams(location.search).get("compare") ?? "").split(",").filter((id, index, ids) => kindOf(id) && kindOf(id) === kindOf(ids[0])).slice(0, MOST);

function showPicked() {
  const kind = kindOf(picked[0]);
  for (const box of boxes) {
    box.checked = picked.includes(box.value);
    box.disabled = !box.checked && (picked.length === MOST || (picked.length > 0 && box.dataset.kind !== kind));
  }
  bar.hidden = !picked.length;
  said.textContent = `${kind}: ${picked.length} chosen${picked.length === MOST ? ", which is the most" : ""}.`;
  // With one chosen, the others of its kind join it.
  const similar = picked.length === 1 ? boxes.filter((box) => box.dataset.kind === kind && !picked.includes(box.value)).map((box) => box.value) : [];
  link.textContent = similar.length ? "Compare all" : "Compare";
  link.href = `/compare/?products=${[...picked, ...similar].slice(0, MOST).join(",")}`;
}
function pick(ids) {
  picked = ids;
  history.replaceState(null, "", picked.length ? `?compare=${picked.join(",")}` : location.pathname);
  showPicked();
}
for (const box of boxes) box.addEventListener("change", () => pick(box.checked ? [...picked, box.value] : picked.filter((id) => id !== box.value)));
clear.addEventListener("click", () => {
  const [first] = picked;
  pick([]);
  boxes.find((box) => box.value === first).focus(); // the button is gone
});
showPicked();
