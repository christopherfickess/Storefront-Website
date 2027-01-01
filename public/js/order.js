// Shows one order. Its secret key is in the address, so only people with the link can see it.
import { saveBag } from "./bag.js";
import { escapeHtml, lineList, STEPS, sums } from "./html.js";

const key = new URLSearchParams(location.search).get("key") || "";
const title = document.querySelector("h1");
const intro = document.querySelector("#intro");
const details = document.querySelector("#details");

function track(status) {
  const reached = Object.keys(STEPS).indexOf(status);
  const step = (name, index) => `<li${index <= reached ? ' class="done"' : ""}${index === reached ? ' aria-current="step"' : ""}>${name}</li>`;
  return `<ol class="track">${Object.values(STEPS).map(step).join("")}</ol>`;
}

function show(order) {
  const waiting = order.payment === "waiting";
  title.textContent = waiting ? "Waiting for the test payment" : `Thanks, ${order.firstName}. Your order is in.`;
  intro.textContent = waiting
    ? "If you just paid, this page updates by itself. If you left the payment page, your bag is still here and you can check out again."
    : `This is demo order ${order.number}, so nothing will be sent. Keep this page's address to come back to it.`;
  details.innerHTML = `${waiting ? "" : track(order.status)}
    <div class="box"><h2>Going to ${escapeHtml(order.city)}, ${escapeHtml(order.state)}</h2>${lineList(order.lines)}${sums(order)}</div>
    <p class="order-question"><a class="text-link" href="/contact/?order=${order.number}">Ask about this order</a></p>`;
}

function notFound() {
  title.textContent = "We can't find that order";
  intro.textContent = "Check that you have the whole address. Demo orders are deleted after 12 months.";
}

function failed() {
  title.textContent = "This order didn't load";
  intro.textContent = "Reload the page in a minute.";
}

// Opening this page again later must not empty a new bag.
function emptyBagOnce() {
  try {
    if (localStorage.getItem("shortlist-last-order") === key) return;
    localStorage.setItem("shortlist-last-order", key);
  } catch {}
  saveBag([]);
}

// Stripe tells the site about a payment a moment after it sends the visitor back here.
async function load(tries) {
  const response = await fetch(`/api/orders?key=${encodeURIComponent(key)}`);
  if (response.status === 404) return notFound();
  if (!response.ok) return failed();
  const order = await response.json();
  show(order);
  if (order.payment !== "waiting") emptyBagOnce();
  else if (tries > 1) setTimeout(() => load(tries - 1).catch(failed), 2000);
}
load(8).catch(failed);
