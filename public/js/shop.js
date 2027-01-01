// Filters and sorts the shop page. The products themselves are in the page.
const grid = document.querySelector("#products");
const cards = [...grid.children];
const buttons = document.querySelectorAll("[data-category]");
const sort = document.querySelector("#sort"); // not there without prices and ratings
const count = document.querySelector("#count");

for (const button of buttons) {
  button.addEventListener("click", () => {
    for (const other of buttons) other.setAttribute("aria-pressed", other === button);
    const { category } = button.dataset;
    for (const card of cards) card.hidden = category !== "" && card.dataset.in !== category;
    count.textContent = `${cards.filter((card) => !card.hidden).length} products shown`;
  });
}

const price = (card) => Number(card.dataset.price);
const stars = (card) => Number(card.dataset.stars);
const ORDERS = { ours: () => 0, stars: (a, b) => stars(b) - stars(a), low: (a, b) => price(a) - price(b), high: (a, b) => price(b) - price(a) };
const applySort = () => grid.append(...[...cards].sort(ORDERS[sort.value]));
sort?.addEventListener("change", applySort);
if (sort && sort.value !== "ours") applySort(); // the browser kept the choice after going back
