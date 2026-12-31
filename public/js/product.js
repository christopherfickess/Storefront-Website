// How many of a product to add to the bag.
import { addToBag } from "./bag.js";
import { shop } from "./catalog.js";

const form = document.querySelector("#buy");
const added = document.querySelector("#added");
let quantity = 1;

for (const button of form.querySelectorAll("[data-step]")) {
  button.addEventListener("click", () => {
    quantity = Math.min(shop.maxOfOneProduct, Math.max(1, quantity + Number(button.dataset.step)));
    document.querySelector("#quantity").textContent = quantity;
    added.innerHTML = "";
  });
}
form.addEventListener("submit", (event) => {
  event.preventDefault();
  addToBag({ id: form.dataset.product, quantity });
  added.innerHTML = '<p class="added"><span>Added to your bag</span><a href="/bag/">View bag</a></p>';
});
