// The list of products, and the form to add or change one.
import { callAccount } from "../account/account-api.js";
import { html } from "../account/core.js";
import { openPhoto, productPhoto } from "../account/profile-photo.js";
import { dollars } from "../price-rules.js";
import { filterBar, mark, watchFilters } from "./admin-parts.js";

export const STATES = { selling: "For sale", "sold-out": "Sold out", hidden: "Hidden" };
const priceOf = ({ price }) => (price ? dollars(Math.round(price * 100)) : "No price");
const stockOf = ({ stock }) => (stock === null || stock === undefined ? "" : `, ${stock} in stock`);
const noDemo = ({ price, rating }) => !price || !rating.stars;

export function showProducts(page, options) {
  const { products, selling } = page.data;
  const affiliate = selling.way === "affiliate";
  page.showTab("products", html`
    <h2 class="admin-title" tabindex="-1">Products</h2>
    <p class="account-hint">In the order the shop lists them. Changes show on the site at once.</p>
    <div class="account-actions admin-first"><a class="button compact" href="#new-product">Add a product</a><a class="button compact ghost" href="#selling">How the shop sells: ${affiliate ? "Amazon links" : "demo checkout"}</a></div>
    ${!affiliate && products.some(noDemo) ? html`<p class="account-hint">Products without a price or rating aren't in the shop until you add them.</p>` : ""}
    ${filterBar(Object.entries(STATES), products.map(({ state }) => state))}
    <ul class="admin-products">
      ${products.map((product, index) => html`
        <li data-kind="${product.state}">
          <a class="saved-product" href="#product=${product.id}">
            <span class="tile"><img src="${product.picture}-400.webp" alt="" width="400" height="400" loading="lazy" /></span>
            <span><b>${product.name}</b><span class="security-when">${priceOf(product)}, ${product.category}${affiliate ? "" : stockOf(product)}</span></span>
          </a>
          ${mark(STATES[product.state], product.state !== "selling")}
          <span class="admin-moves">
            <button type="button" class="button compact ghost" data-action="up-${index}" aria-label="Move ${product.name} up"${index ? "" : html` disabled`}>↑</button>
            <button type="button" class="button compact ghost" data-action="down-${index}" aria-label="Move ${product.name} down"${index < products.length - 1 ? "" : html` disabled`}>↓</button>
          </span>
        </li>`)}
    </ul>
  `, options);
  watchFilters(page.view);
  products.forEach(({ id, name }, index) => {
    for (const [action, up] of [["up", true], ["down", false]]) {
      page.onClick(`${action}-${index}`, async () => {
        await callAccount("/admin/products/move", { id, up });
        await page.go("#products", `${name} moved ${action}.`);
        const button = page.view.querySelector(`[data-action="${action}-${index + (up ? -1 : 1)}"]`);
        (button?.disabled ? page.view.querySelector("h2") : button)?.focus();
      });
    }
  });
}

const input = (label, name, value, { hint, required = true, ...more } = {}) => html`
  <label class="field"><span>${label}${required ? "" : html` <small>(optional)</small>`}</span>
    <input name="${name}" value="${value ?? ""}"${required ? html` required` : ""} autocomplete="off"${Object.entries(more).map(([key, setting]) => html` ${key}="${setting}"`)} />
    ${hint ? html`<small class="account-hint">${hint}</small>` : ""}
  </label>`;
const area = (label, name, value, rows, { hint, required = true, maxlength }) => html`
  <label class="field"><span>${label}${required ? "" : html` <small>(optional)</small>`}</span>
    <textarea name="${name}" rows="${rows}" maxlength="${maxlength}"${required ? html` required` : ""}>${value ?? ""}</textarea>
    ${hint ? html`<small class="account-hint">${hint}</small>` : ""}
  </label>`;

// id is empty for a new product.
export function showProduct(page, id, options) {
  const product = page.data.products.find((one) => one.id === id);
  if (id && !product) return showProducts(page, options);
  const { name, maker, category, price, description, asin, why, stock, details = [], photo = {}, rating = {}, state, picture } = product ?? {};
  const affiliate = page.data.selling.way === "affiliate";
  const categories = [...new Set(page.data.products.map((one) => one.category))];
  page.showTab("products", html`
    <p><a class="text-link" href="#products">All products</a></p>
    <h2 class="admin-title" tabindex="-1">${product ? name : "Add a product"}</h2>
    ${product ? html`
      <div class="account-actions admin-first">
        ${Object.entries({ selling: "Put on sale", "sold-out": "Mark as sold out", hidden: "Hide from the shop" }).filter(([value]) => value !== state).map(([value, label]) => html`<button class="button compact ghost" type="button" data-action="state-${value}">${label}</button>`)}
        ${state === "hidden" ? mark("Hidden", true) : html`<a class="button compact ghost" href="/shop/${id}/">See its page</a>`}
      </div>` : ""}
    <form class="panel admin-form" data-form="product" data-keep>
      <div class="admin-photo">
        <span class="tile"><img data-picture src="${picture ? `${picture}-400.webp` : "/img/favicon.svg"}" alt="" width="400" height="400"${picture ? "" : html` hidden`} /></span>
        <div>
          <label class="button compact ghost photo-button">${product ? "Change photo" : "Pick a photo"}<input class="unseen" type="file" accept="image/*" data-photo /></label>
          <p class="account-hint">It is shown whole on a gray square. One with a see-through background looks best. Use your own photo, or one with a license that allows it.</p>
        </div>
      </div>
      <div class="field-row">
        ${input("Name", "name", name, { maxlength: 60, hint: product ? "The page keeps its address when the name changes." : "" })}
        ${input("Price in dollars", "price", price ? price.toFixed(2) : "", { required: !affiliate, hint: affiliate ? "Not shown next to Amazon links." : "", inputmode: "decimal", maxlength: 10, placeholder: "79.99" })}
        ${input("How many in stock", "stock", stock, { required: false, inputmode: "numeric", maxlength: 5, hint: affiliate ? "Not used next to Amazon links." : "Each demo order takes some away. At 0 it is sold out. Leave it empty if you don't count." })}
        ${input("Maker", "maker", maker, { maxlength: 60 })}
        ${input("Category", "category", category, { maxlength: 40, list: "categories" })}
        <datalist id="categories">${categories.map((one) => html`<option value="${one}"></option>`)}</datalist>
      </div>
      ${area("Description", "description", description, 3, { maxlength: 400 })}
      ${area("Why it's on the list", "why", why, 3, { required: false, maxlength: 600, hint: "In your own words: who it is for, what you like, and what you don't." })}
      ${input("Its address on Amazon", "amazon", asin ? `https://www.amazon.com/dp/${asin}` : "", { required: false, maxlength: 1000, hint: "For Amazon links. Open the product on amazon.com and copy the address. Without one, the button searches Amazon for the name." })}
      ${area("Facts", "details", details.map((fact) => `${fact.name}: ${fact.value}`).join("\n"), 5, { required: false, maxlength: 3000, hint: "One on each line, like “Battery: About 40 hours”." })}
      <fieldset class="account-optional">
        <legend>Rating <span>on Amazon, as reported by a news site${affiliate ? ". Not shown next to Amazon links, so it can stay empty." : ""}</span></legend>
        ${input("Stars", "stars", rating.stars || "", { required: !affiliate, type: "number", min: 4.5, max: 5, step: 0.1 })}
        ${input("How many", "count", rating.count, { required: !affiliate, maxlength: 40, placeholder: "8,600+ ratings" })}
        ${input("Reported by", "source", rating.source, { required: !affiliate, maxlength: 60 })}
        ${input("When", "date", rating.date, { required: !affiliate, maxlength: 30, placeholder: "June 2026" })}
        ${input("Address of the report", "link", rating.link, { required: !affiliate, type: "url", maxlength: 500, placeholder: "https://" })}
      </fieldset>
      <fieldset class="account-optional">
        <legend>About the photo</legend>
        ${input("What it shows", "alt", photo.alt, { maxlength: 200, hint: "Read aloud to people who can't see it." })}
        ${input("Photo by", "by", photo.by, { maxlength: 80, required: false })}
        ${input("Where it is from", "page", photo.page, { type: "url", maxlength: 500, required: false, placeholder: "https://" })}
        ${input("License", "license", photo.license, { maxlength: 60, required: false })}
      </fieldset>
      <button class="button" type="submit">${product ? "Save changes" : "Add to the shop"}</button>
    </form>
    ${product ? html`
      <details class="admin-delete">
        <summary>Delete this product</summary>
        <form data-form="delete">
          <p>It leaves the shop for good. Orders keep its name and price. To take it off for a while, hide it instead.</p>
          <button class="button compact danger" type="submit">Delete ${name}</button>
        </form>
      </details>` : ""}
  `, options);

  let newPhoto = "";
  const picker = page.view.querySelector("[data-photo]");
  const button = picker.closest("label");
  picker.addEventListener("change", async () => {
    const [file] = picker.files;
    if (!file) return;
    picker.disabled = true;
    page.say("Preparing the photo…");
    try {
      const image = await openPhoto(file);
      const upload = new FormData();
      for (const [size, pixels] of [["small", 400], ["large", 900]]) upload.append(size, await productPhoto(image, pixels));
      newPhoto = (await callAccount("/admin/products/photo", upload)).id;
      const shown = page.view.querySelector("[data-picture]");
      if (shown) {
        shown.src = `/api/photos/${newPhoto}-400.webp`;
        shown.hidden = false;
      }
      page.unsaved = true;
      page.say("Photo ready. Save the product to use it.");
    } catch (error) {
      page.say(error.message);
    }
    picker.disabled = false;
    picker.value = "";
    button.querySelector("input").focus();
  });

  page.onSubmit("product", async (fields) => {
    const values = Object.fromEntries(["name", "price", "maker", "category", "description", "why", "amazon", "details", "stars", "count", "source", "date", "link", "alt", "by", "page", "license"].map((field) => [field, fields[field].value]));
    const saved = await callAccount("/admin/products/save", { ...values, id, newPhoto, ...(fields.stock.value !== String(stock ?? "") && { stock: fields.stock.value }) });
    await page.go(`#product=${saved.id}`, product ? "Saved. It is on the site now." : "Added. It is at the end of the list.");
  });
  if (!product) return;
  for (const [value, label] of Object.entries(STATES)) {
    page.onClick(`state-${value}`, async () => {
      if (page.unsaved) throw new Error("You have changes that aren't saved. Save them first.");
      await callAccount("/admin/products/state", { id, state: value });
      await page.go(`#product=${id}`, `${name}: ${label.toLowerCase()}.`);
    });
  }
  page.onSubmit("delete", async () => {
    await callAccount("/admin/products/delete", { id });
    await page.go("#products", `${name} is deleted.`);
  });
}
