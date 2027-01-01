// Saved replies, and the menu that puts one in an answer.
import { callAccount } from "../account/account-api.js";
import { html } from "../account/core.js";
import { fillReply } from "./admin-data.js";

// To start from. Nothing is saved until one is added.
const STARTERS = [
  { name: "Order on its way", text: "Hi {name},\n\nThank you for your order. It has been packed and is on its way. You can follow it on your order page, or in your account if you have one." },
  { name: "Delivery is late", text: "Hi {name},\n\nI'm sorry your order is taking longer than we said. I'm looking into it, and I'll write again within one business day." },
  { name: "Return accepted", text: "Hi {name},\n\nYou can send it back. Pack it with everything that came in the box and write your order number on a note inside. Your refund follows once it arrives." },
  { name: "Arrived damaged", text: "Hi {name},\n\nI'm sorry about that. Could you reply with a photo of the product and the box? Then tell me which you'd like, a new one or a refund." },
  { name: "Sold out", text: "Hi {name},\n\nThat one is sold out right now. Save it for later on its page, and you'll find it in your account when you come back." },
  { name: "Ask for the order number", text: "Hi {name},\n\nThanks for writing. Which order is this about? The number is at the top of your order page." },
];

const fields = ({ name, text }) => html`
  <label class="field"><span>Name</span><input name="name" value="${name}" required maxlength="100" autocomplete="off" /></label>
  <label class="field"><span>Text</span><textarea name="text" rows="6" required maxlength="2000">${text}</textarea></label>`;

export function showReplies(page, options) {
  const { replies } = page.data;
  const starters = STARTERS.filter(({ name }) => !replies.some((reply) => reply.name === name));
  page.showTab("replies", html`
    <h2 class="admin-title" tabindex="-1">Saved replies</h2>
    <p class="account-hint">Pick one when you answer a message. {name} becomes the customer's first name, and you can change the text before you send it.</p>
    <ul class="admin-list">
      ${replies.map((reply, index) => html`
        <li class="panel admin-card">
          <h3>${reply.name}</h3>
          <p class="talk-text">${reply.text}</p>
          <details>
            <summary>Change or delete<span class="unseen"> ${reply.name}</span></summary>
            <form data-form="reply-${index}" data-keep>
              ${fields(reply)}
              <div class="account-actions">
                <button class="button compact" type="submit">Save<span class="unseen"> ${reply.name}</span></button>
                <button class="button compact danger" type="button" data-action="delete-reply-${index}">Delete<span class="unseen"> ${reply.name}</span></button>
              </div>
            </form>
          </details>
        </li>`)}
    </ul>
    <section class="panel admin-wide" aria-labelledby="new-reply">
      <h3 id="new-reply">Write your own</h3>
      <form data-form="new-reply" data-keep>
        ${fields({ name: "", text: "" })}
        <button class="button compact" type="submit">Add reply</button>
      </form>
    </section>
    ${starters.length ? html`
      <section class="panel admin-wide" aria-labelledby="starters-title">
        <h3 id="starters-title">Ready-made replies</h3>
        <p>Add the ones you like, and then change the words to sound like you.</p>
        <ul class="security-list">${starters.map(({ name, text }, index) => html`<li><h4>${name}</h4><p class="talk-text">${text}</p><button class="button compact ghost" type="button" data-action="starter-${index}">Add<span class="unseen"> ${name}</span></button></li>`)}</ul>
      </section>` : ""}
  `, options);

  const save = async (reply) => {
    await callAccount("/admin/replies/save", reply);
    await page.go("#replies", "Reply saved.");
  };
  page.onSubmit("new-reply", ({ name, text }) => save({ name: name.value, text: text.value }));
  starters.forEach((starter, index) => page.onClick(`starter-${index}`, () => save(starter)));
  replies.forEach(({ id }, index) => {
    page.onSubmit(`reply-${index}`, ({ name, text }) => save({ id, name: name.value, text: text.value }));
    page.onClick(`delete-reply-${index}`, async () => {
      await callAccount("/admin/replies/delete", { id });
      await page.go("#replies", "Reply deleted.");
    });
  });
}

// Shows nothing while there are no saved replies.
export const replyMenu = (replies) =>
  replies.length
    ? html`<label class="field"><span>Start from a saved reply</span>
        <select data-reply><option value="">None</option>${replies.map(({ name }, index) => html`<option value="${index}">${name}</option>`)}</select>
      </label>`
    : "";

// Puts the chosen reply in the text field. It only takes the place of another saved reply: anything typed stays above it.
export function watchReplyMenu(form, replies, name) {
  const { text } = form.elements;
  let filled = "";
  form.querySelector("[data-reply]")?.addEventListener("change", ({ target }) => {
    const typed = text.value.trim() === filled.trim() ? "" : `${text.value.trimEnd()}\n\n`;
    filled = target.value && fillReply(replies[target.value].text, name);
    text.value = typed + filled;
    text.dispatchEvent(new Event("input", { bubbles: true })); // so it is kept like something typed
    text.focus();
  });
}
