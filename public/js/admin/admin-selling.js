// How the shop sells: the demo checkout, or links to Amazon.
import { callAccount } from "../account/account-api.js";
import { html } from "../account/core.js";

export function showSelling(page, options) {
  const { way, tag } = page.data.selling;
  const choice = (value, title, text) => html`
    <label class="account-check admin-choice"><input type="radio" name="way" value="${value}"${way === value ? html` checked` : ""} required /><span><b>${title}</b><br />${text}</span></label>`;
  page.showTab("products", html`
    <p><a class="text-link" href="#products">All products</a></p>
    <h2 class="admin-title" tabindex="-1">How the shop sells</h2>
    <form class="panel admin-form" data-form="selling" data-keep>
      ${choice("demo", "Demo checkout", "The bag, checkout and practice orders. Shows prices and ratings.")}
      ${choice("affiliate", "Amazon links", "Each product has a “View on Amazon” button. There is no bag, and prices and ratings are hidden.")}
      <label class="field"><span>Amazon Associates ID <small>(optional)</small></span><input name="tag" value="${tag}" maxlength="64" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="yourname-20" />
        <small class="account-hint">Leave it empty until Amazon gives you one. Until then the links work but earn nothing. Once it is set, the links carry it and every page says that you earn from them.</small></label>
      <button class="button" type="submit">Save</button>
    </form>
    <section class="panel admin-wide" aria-labelledby="rules-title">
      <h3 id="rules-title">What to know about Amazon's rules</h3>
      <ul class="security-list">
        <li>Amazon only allows its prices, star ratings and product photos through its own service, which opens up after you have made sales. That's why this mode hides them. Use your own photos, or free ones with credit.</li>
        <li>Your own words count. Fill in “Why it's on the list” for each product before you apply.</li>
        <li>This site says it is a demo. Take that away before you apply, because Amazon reviews the site.</li>
        <li>Read the rules in <a href="https://affiliate-program.amazon.com/help/operating/policies">Amazon's program policies</a> before you apply. They change.</li>
      </ul>
    </section>
  `, options);
  page.onSubmit("selling", async (fields) => {
    await callAccount("/admin/selling", { way: fields.way.value, tag: fields.tag.value });
    await page.go("#selling", fields.way.value === "affiliate" ? "Saved. The shop links to Amazon now." : "Saved. The shop has its demo checkout.");
  });
}
