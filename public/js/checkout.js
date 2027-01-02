import { callAccount } from "./account/account-api.js";
import { accountHint } from "./account/account-hint.js";
import { readBag } from "./bag.js";
import { bagSums, lineList } from "./html.js";
import { dollars, findProduct, priceOfLine, totals } from "./pricing.js";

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
  429: "That was a lot of orders in one minute. Wait a moment, then try again.",
  502: "The test payment page didn't open, so nothing was ordered. Try again in a minute.",
};

const CHANGED = {
  "price-changed": "A price in your bag changed. Reload this page to see the new total, then order again.",
  "not-enough": "Somebody was faster, and fewer are left than you want. Open your bag to see how many, then check out again.",
};

const form = document.querySelector("#checkout");
const button = document.querySelector("#place");
const message = document.querySelector("#message");
const lines = readBag();

if (!lines.length) location.replace("/bag/");
let discount = null; // the code in use, with what it takes off
const showSums = () => (document.querySelector("#sums").innerHTML = lineList(lines.map((line) => ({ name: findProduct(line.id).name, quantity: line.quantity, price: priceOfLine(line) }))) + bagSums(lines, discount));
showSums();

const code = document.querySelector("#code");
const codeSaid = document.querySelector("#code-said");
const typedCode = () => code.value.trim().toUpperCase();
async function useCode() {
  discount = null;
  codeSaid.textContent = "";
  if (typedCode()) {
    const response = await fetch("/api/discounts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: typedCode() }) });
    if (response.ok) discount = await response.json();
    codeSaid.textContent = response.status === 404 ? "That code doesn't work." : !response.ok ? "The code couldn't be checked. Try again in a minute." : totals(lines, discount).discount ? "The code is in your total." : discount.least > totals(lines).items ? `This code is for orders from ${dollars(discount.least)}.` : "This code takes nothing off this order.";
  }
  showSums();
}
const tryCode = () => useCode().catch(() => (codeSaid.textContent = "The code couldn't be checked. Check your connection."));
document.querySelector("#use-code").addEventListener("click", tryCode);
code.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault(); // or the whole form would be sent
  tryCode();
});

function showProblem(name, text) {
  form.elements[name].setAttribute("aria-invalid", Boolean(text));
  document.querySelector(`#${name}-error`).textContent = text;
}

fetch("/api/shop").then((response) => response.json()).then(({ payments, codes }) => {
  document.querySelector("#code-field").hidden = !codes;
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
    body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), lines, code: discount?.code, total: totals(lines, discount).total }),
  });
  const answer = await response.json().catch(() => ({}));
  if (response.ok) return location.assign(answer.url);
  button.disabled = false;
  message.textContent = "";
  if (answer.error === "code-gone") {
    await useCode();
    code.focus();
  } else if (answer.field in PROBLEMS) {
    showProblem(answer.field, PROBLEMS[answer.field]);
    form.elements[answer.field].focus();
  } else {
    message.textContent = CHANGED[answer.error] || SORRY[response.status] || "Your order could not be sent. Try again in a minute.";
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const wrong = Object.keys(PROBLEMS).filter((name) => !form.elements[name].validity.valid);
  for (const name of Object.keys(PROBLEMS)) showProblem(name, wrong.includes(name) ? PROBLEMS[name] : "");
  if (wrong.length) return form.elements[wrong[0]].focus();
  // A code that was typed and not used yet changes the total, so it is shown first.
  if (typedCode() !== (discount?.code ?? "")) {
    await tryCode();
    message.textContent = discount ? "The code is in your total now. Check it, then order." : "";
    return discount ? undefined : code.focus();
  }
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
