// What visitors wrote, the emails that followed, and the form to answer.
import { callAccount } from "../account/account-api.js";
import { talkEntry } from "../account/conversation-entry.js";
import { html } from "../account/core.js";
import { filterBar, mark, moment, watchFilters } from "./admin-parts.js";
import { replyMenu, watchReplyMenu } from "./admin-replies.js";

const MOST = 5000; // also in worker/conversation/index.js
export const STATUS = { new: "New", answered: "Answered", closed: "Closed" };
const MARKED = { new: "Message reopened.", answered: "Marked as answered.", closed: "Message closed. It is at the end of the list." };
export const needsAnswer = ({ status, waiting }) => status === "new" || waiting;

// What was typed for each message, so opening another view or sending one reply doesn't lose the others.
const drafts = new Map();

const replyForm = ({ id, name, email, inAccount }, replies, index) => html`
  <details${drafts.has(id) ? html` open` : ""}>
    <summary>Reply<span class="unseen"> to ${name}</span></summary>
    <form data-form="answer-${index}" data-keep>
      ${replyMenu(replies)}
      <label class="field"><span>Your reply to ${name}</span><textarea name="text" rows="7" required maxlength="${MOST}">${drafts.get(id) ?? ""}</textarea></label>
      <p class="account-hint">Goes to ${email} by email${inAccount ? ", and to their account here" : ""}. The answer shows up here, and you get an email about it.</p>
      <button class="button compact" type="submit">Send<span class="unseen"> the reply to ${name}</span></button>
    </form>
  </details>`;

function messageCard(message, index, { canReply, orders, replies }) {
  const { id, name, email, order, account, message: text, status, waiting, conversation, createdAt } = message;
  const of = html`<span class="unseen"> the message from ${name}</span>`;
  const known = order && orders.find(({ number }) => String(number) === order);
  return html`
    <li class="panel admin-card" id="message-${id}" tabindex="-1" data-kind="${status}">
      <div class="admin-card-head"><h3>${name}</h3>${mark(waiting ? "New reply" : STATUS[status], needsAnswer(message))}</div>
      <p class="security-when">${moment(createdAt)}, from ${email}${account ? `, account ${account}` : ""}</p>
      ${order ? html`<p>About ${known ? html`<a href="#orders=${known.id}">order ${order}</a>` : `order ${order}, which isn't in the list`}</p>` : ""}
      <p class="talk-text">${text}</p>
      ${conversation.length ? html`<ol class="talk" aria-label="Emails with ${name}">${conversation.map((entry) => talkEntry(entry, { who: entry.fromVisitor ? name : "You", mine: !entry.fromVisitor, whereFiles: "Look for the files in your email." }))}</ol>` : ""}
      <div class="account-actions">
        ${canReply ? "" : html`<a class="button compact" href="mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Your message to us")}">Reply by email</a>`}
        ${needsAnswer(message) ? html`<button class="button compact ghost" type="button" data-action="answered-${index}">Mark as answered${of}</button>` : ""}
        <button class="button compact ghost" type="button" data-action="close-${index}">${status === "closed" ? "Reopen" : "Close"}${of}</button>
      </div>
      ${canReply ? replyForm(message, replies, index) : ""}
      <details>
        <summary>Delete${of}</summary>
        <form data-form="delete-${index}">
          <p>This removes the message and the emails under it from the site for good. What was emailed to you stays in your inbox.</p>
          <button class="button compact danger" type="submit">Delete message</button>
        </form>
      </details>
    </li>`;
}

// chosen is the id of the message to go to, if there is one.
export function showMessages(page, options, chosen) {
  const { messages, canReply, replies } = page.data;
  page.showTab("messages", html`
    <h2 class="admin-title" tabindex="-1">Messages</h2>
    <p class="account-hint">Everything sent with the contact form, newest first. Each one is deleted after 12 months.${messages.length >= 500 ? " Only 500 show here." : ""}${canReply ? "" : " To answer from this page, see “Messages” in the repository's README."}</p>
    ${messages.length ? "" : html`<section class="panel"><h3>No messages yet</h3><p>When someone writes, you get an email and the message shows up here.</p><a class="button compact" href="/contact/">Open the contact form</a></section>`}
    ${filterBar(Object.entries(STATUS), messages.map(({ status }) => status))}
    <ul class="admin-list">${messages.map((message, index) => messageCard(message, index, page.data))}</ul>
  `, options);
  watchFilters(page.view);
  messages.forEach(({ id, name, status, conversation }, index) => {
    const markAs = (next, message = MARKED[next]) => async () => {
      await callAccount("/admin/messages/mark", { id, status: next });
      await page.go("#messages", message);
    };
    page.onClick(`answered-${index}`, markAs(status === "new" ? "answered" : status, MARKED.answered));
    page.onClick(`close-${index}`, markAs(status === "closed" ? "new" : "closed"));
    page.onSubmit(`delete-${index}`, async () => {
      await callAccount("/admin/messages/delete", { id });
      drafts.delete(id);
      await page.go("#messages", "Message deleted.");
    });
    if (!canReply) return;
    const form = page.view.querySelector(`[data-form="answer-${index}"]`);
    const { text } = form.elements;
    watchReplyMenu(form, replies, name);
    text.addEventListener("input", () => (text.value.trim() ? drafts.set(id, text.value) : drafts.delete(id)));
    page.onSubmit(`answer-${index}`, async () => {
      await callAccount("/admin/messages/reply", { id, text: text.value, seen: conversation.at(-1)?.id });
      drafts.delete(id);
      await page.go("#messages", `Sent to ${name}.`);
    });
  });
  if (chosen) page.view.querySelector(`#message-${CSS.escape(chosen)}`)?.focus();
}
