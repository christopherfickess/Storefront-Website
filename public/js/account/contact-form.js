import { callAccount } from "./account-api.js";
import { AccountView } from "./account-view.js";
import { shop } from "../catalog.js";
import { startBotCheck } from "./bot-check.js";
import { html } from "./core.js";

const MOST = 5000; // also in worker/messages.js

// <shop-contact>
// The contact form. Someone signed in starts with their own details, and finds the answer in their account too.
// ?order=1001 in the address fills in an order's number.
export class ContactForm extends AccountView {
  static tag = "shop-contact";

  async load(options) {
    const { signedIn, botCheck, profile } = await callAccount();
    const order = new URLSearchParams(window.location.search).get("order") ?? "";
    this.show(html`
      <form class="panel" data-form="contact" aria-label="Write to us">
        <label class="field"><span>Your name</span><input name="name" value="${profile?.fullName}" required maxlength="100" autocomplete="name" /></label>
        <label class="field"><span>Email</span><input name="email" type="email" value="${profile?.email}" required maxlength="254" autocomplete="email" /></label>
        ${shop.affiliate && !order ? html`<input name="order" type="hidden" value="" />` : html`<label class="field"><span>Order number <small>(optional)</small></span><input name="order" value="${/^\d{4,10}$/.test(order) ? order : ""}" inputmode="numeric" pattern="[0-9]{4,10}" title="An order number has only digits, like 1001." maxlength="10" autocomplete="off" /></label>`}
        <label class="field"><span>Message</span><textarea name="message" rows="7" required maxlength="${MOST}"></textarea></label>
        <div class="unseen" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off" /></label></div>
        ${botCheck ? html`<div class="bot-check" data-bot-check></div>` : ""}
        <button class="button" type="submit">Send</button>
        <p class="account-hint">${signedIn ? "We answer by email, and in your account." : html`We answer by email. <a href="/account/#sign-in">Sign in</a> first to see the answer in your account too.`}</p>
      </form>
    `, options);
    const box = this.view.querySelector("[data-bot-check]");
    const botToken = box ? startBotCheck(box, botCheck) : () => undefined;
    this.onSubmit("contact", async (fields) => {
      const typed = Object.fromEntries(["name", "email", "order", "message", "website"].map((name) => [name, fields[name].value]));
      const { inAccount } = await callAccount("/messages", { ...typed, botToken: await botToken() });
      this.show(html`
        <section class="panel">
          <h2 tabindex="-1">Your message is sent</h2>
          <p>We'll answer to ${typed.email}.${inAccount ? " The answer will also be in your account." : ""}</p>
          <a class="button" href="${inAccount ? "/account/#replies" : "/shop/"}">${inAccount ? "See your messages" : "Back to the list"}</a>
        </section>`);
    });
  }
}
