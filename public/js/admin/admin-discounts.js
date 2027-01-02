// Discount codes: the list, and the form to add one.
import { callAccount } from "../account/account-api.js";
import { html } from "../account/core.js";
import { dollars } from "../price-rules.js";
import { counted, day, mark } from "./admin-parts.js";

// What a code does, in words.
const worth = ({ percent, amount }) => (percent ? `${percent}% off` : `${dollars(amount)} off`);
function stateOf({ paused, endsAt, most, used }) {
  if (paused) return "Paused";
  if (endsAt && endsAt <= Date.now() / 1000) return "Ended";
  return most && used >= most ? "Used up" : "Works";
}

export function showDiscounts(page, options) {
  const { discounts, selling } = page.data;
  page.showTab("discounts", html`
    <h2 class="admin-title" tabindex="-1">Discount codes</h2>
    <p class="account-hint">Customers type a code at the checkout. ${selling.way === "affiliate" ? "The shop links to Amazon now, so there is no checkout to use them in." : "The checkout only asks for one while a code works."}</p>
    <ul class="admin-list">
      ${discounts.map((discount, index) => {
        const { code, least, endsAt, most, used, paused } = discount;
        const state = stateOf(discount);
        const rules = [least ? `orders from ${dollars(least)}` : "", endsAt ? `until ${day(endsAt - 86400)}` : "", most ? `${used} of ${most} used` : `used ${counted(used, "time")}`].filter(Boolean).join(", ");
        return html`
          <li class="panel admin-card">
            <div class="admin-card-head"><h3>${code}</h3>${mark(state, state !== "Works")}</div>
            <p>${worth(discount)}<span class="security-when">${rules[0].toUpperCase() + rules.slice(1)}</span></p>
            <div class="account-actions">
              <button class="button compact ghost" type="button" data-action="pause-${index}">${paused ? "Start again" : "Pause"}<span class="unseen"> ${code}</span></button>
              <button class="button compact danger" type="button" data-action="delete-${index}">Delete<span class="unseen"> ${code}</span></button>
            </div>
          </li>`;
      })}
    </ul>
    <section class="panel admin-wide" aria-labelledby="new-code">
      <h3 id="new-code">Add a code</h3>
      <form data-form="discount" data-keep>
        <label class="field"><span>Code</span><input name="id" required maxlength="20" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="WELCOME10" /></label>
        <div class="field-row">
          <label class="field"><span>Takes off</span><select name="kind"><option value="percent">A percentage</option><option value="amount">An amount in dollars</option></select></label>
          <label class="field"><span>How much</span><input name="value" required inputmode="decimal" maxlength="8" autocomplete="off" placeholder="10" /></label>
          <label class="field"><span>Smallest order in dollars <small>(optional)</small></span><input name="least" inputmode="decimal" maxlength="8" autocomplete="off" /></label>
          <label class="field"><span>Last day <small>(optional)</small></span><input name="ends" type="date" /></label>
          <label class="field"><span>Most orders <small>(optional)</small></span><input name="most" inputmode="numeric" maxlength="6" autocomplete="off" /></label>
        </div>
        <button class="button compact" type="submit">Add code</button>
      </form>
    </section>
  `, options);

  page.onSubmit("discount", async (fields) => {
    const { id } = await callAccount("/admin/discounts/add", Object.fromEntries(["id", "kind", "value", "least", "ends", "most"].map((name) => [name, fields[name].value])));
    await page.go("#discounts", `${id} works now.`);
  });
  discounts.forEach(({ code: id, paused }, index) => {
    page.onClick(`pause-${index}`, async () => {
      await callAccount("/admin/discounts/pause", { id, paused: !paused });
      await page.go("#discounts", paused ? `${id} works again.` : `${id} is paused.`);
    });
    page.onClick(`delete-${index}`, async () => {
      await callAccount("/admin/discounts/delete", { id });
      await page.go("#discounts", `${id} is deleted.`);
    });
  });
}
