// Runs on every page. A bag changed in another tab shows here too.
import { accountHint } from "./account/account-hint.js";
import { showCount } from "./bag.js";

showCount();
addEventListener("storage", showCount);
addEventListener("pageshow", showCount);

// Someone signed in with a profile photo sees it in place of the outline.
const accountLink = document.querySelector("#account-link");
const outline = accountLink.innerHTML;
function showPhoto() {
  const photo = accountHint()?.photo;
  if (!photo) return (accountLink.innerHTML = outline);
  const image = Object.assign(new Image(256, 256), { alt: "", className: "person-photo", src: `/api/account/photo?v=${encodeURIComponent(photo)}` });
  image.addEventListener("error", () => (accountLink.innerHTML = outline)); // signed out by now
  accountLink.replaceChildren(image);
}
showPhoto();
document.addEventListener("account-hint", showPhoto);

// The search box, which is only loaded when it's wanted. Without this script the link goes to the list.
async function search(event) {
  event.preventDefault();
  try {
    (await import("./search.js")).openSearch();
  } catch {
    location.href = "/shop/";
  }
}
document.querySelector("#search-link").addEventListener("click", (event) => event.metaKey || event.ctrlKey || search(event));
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.target.closest("input, textarea, select, dialog")) search(event);
});

// Counts the page view (worker/visits.js): which page, and the address of the page with the link here. It stores nothing in the browser.
if (navigator.doNotTrack !== "1" && !navigator.globalPrivacyControl) {
  navigator.sendBeacon?.("/api/visits", JSON.stringify({ path: location.pathname, from: document.referrer }));
}
