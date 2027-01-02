// Adding a product to the bag, saving it for later, a closer look at the photo and the products seen before.
import { callAccount } from "./account/account-api.js";
import { addToBag } from "./bag.js";
import { mostOf } from "./pricing.js";
import { showSeen } from "./seen.js";
import { openZoom } from "./zoom.js";

const form = document.querySelector("#buy"); // not there when it is sold out
const added = document.querySelector("#added");
let quantity = 1;

for (const button of form?.querySelectorAll("[data-step]") ?? []) {
  button.addEventListener("click", () => {
    quantity = Math.min(mostOf(form.dataset.product), Math.max(1, quantity + Number(button.dataset.step)));
    document.querySelector("#quantity").textContent = quantity;
    added.innerHTML = "";
  });
}
form?.addEventListener("submit", (event) => {
  event.preventDefault();
  addToBag({ id: form.dataset.product, quantity });
  added.innerHTML = '<p class="added"><span>Added to your bag</span><a href="/bag/">View bag</a></p>';
});

const save = document.querySelector("#save");
const saved = document.querySelector("#saved");
save.addEventListener("click", async () => {
  save.disabled = true;
  saved.textContent = "";
  try {
    await callAccount("/saved", { product: save.dataset.product });
    saved.innerHTML = 'Saved. It\'s in <a href="/account/">your account</a>.';
  } catch (error) {
    if (error.code === "signed-out") saved.innerHTML = '<a href="/account/#sign-in">Sign in</a> to save products.';
    else saved.textContent = error.message;
  }
  save.disabled = false;
});

showSeen(document.querySelector("#seen"), save.dataset.product);

const frame = document.querySelector("#photo");
frame.querySelector("button").hidden = false;
frame.addEventListener("click", () => openZoom(frame.querySelector("img")));
