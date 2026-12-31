import { callAccount } from "./account/account-api.js";
import { accountHint } from "./account/account-hint.js";
import { readBag } from "./bag.js";
import { bagSums, lineList } from "./html.js";
import { findProduct, priceOfLine, totals } from "./pricing.js";

const SAMPLE = { email: "sam@example.com", name: "Sam Sample", street: "12 Example Street", city: "Tulsa", state: "OK", zip: "74103" };
const PROBLEMS = {
  email: "Enter an email address like name@example.com.",
  name: "Enter a name.",
  street: "Enter a street address.",
  city: "Enter a city.",
  state: "Use two letters, like OK.",
  zip: "Use five numbers, like 74103.",
};
const SORRY = {
  400: "Something in your bag sold out or left the shop. Open your bag to see what is left, then check out again.",
  409: "A price in your bag changed. Reload this page to see the new total, then order again.",
  429: "That was a lot of orders in one minute. Wait a moment, then try again.",
  502: "The test payment page didn't open, so nothing was ordered. Try again in a minute.",
};

const form = document.querySelector("#checkout");
const button = document.querySelector("#place");
const message = document.querySelector("#message");
const lines = readBag();

if (!lines.length) location.replace("/bag/");
document.querySelector("#sums").innerHTML = lineList(lines.map((line) => ({ name: findProduct(line.id).name, quantity: line.quantity, price: priceOfLine(line) }))) + bagSums(lines);

function showProblem(name, text) {
  form.elements[name].setAttribute("aria-invalid", Boolean(text));
  document.querySelector(`#${name}-error`).textContent = text;
}

fetch("/api/shop").then((response) => response.json()).then(({ payments }) => {
  if (!payments) return;
  document.querySelector("#payment").textContent = "Stripe's test page opens next. Pay with the pretend card 4242 4242 4242 4242, any future date and any code. No real money moves.";
  button.textContent = "Continue to test payment";
}).catch(() => {}); // the page already says there is no payment step

document.querySelector("#sample").addEventListener("click", () => {
  for (const [name, value] of Object.entries(SAMPLE)) {
    form.elements[name].value = value;
    showProblem(name, "");
  }
  button.focus();
});

// Someone signed in starts with their own details filled in.
if (accountHint()) {
  callAccount().then(({ profile }) => {
    const known = { email: profile?.email, name: profile?.fullName, city: profile?.city };
    for (const [name, value] of Object.entries(known)) form.elements[name].value ||= value || "";
  }).catch(() => {});
}

form.addEventListener("input", ({ target }) => {
  if (target.name in PROBLEMS && target.validity.valid) showProblem(target.name, "");
});

async function placeOrder() {
  const response = await fetch("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), lines, total: totals(lines).total }),
  });
  const answer = await response.json().catch(() => ({}));
  if (response.ok) return location.assign(answer.url);
  button.disabled = false;
  message.textContent = "";
  if (answer.field in PROBLEMS) {
    showProblem(answer.field, PROBLEMS[answer.field]);
    form.elements[answer.field].focus();
  } else {
    message.textContent = SORRY[response.status] || "Your order could not be sent. Try again in a minute.";
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const wrong = Object.keys(PROBLEMS).filter((name) => !form.elements[name].validity.valid);
  for (const name of Object.keys(PROBLEMS)) showProblem(name, wrong.includes(name) ? PROBLEMS[name] : "");
  if (wrong.length) return form.elements[wrong[0]].focus();
  button.disabled = true;
  message.textContent = "Sending your demo order…";
  placeOrder().catch(() => {
    button.disabled = false;
    message.textContent = "Your order could not be sent. Check your connection and try again.";
  });
});

// The button is off until this script can take the order. Without it, the browser would put the details in the address.
button.disabled = false;

// Back from the payment page, the browser may show this page as it was left.
addEventListener("pageshow", () => {
  button.disabled = false;
  message.textContent = "";
});
