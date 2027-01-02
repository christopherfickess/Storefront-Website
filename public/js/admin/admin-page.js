import { callAccount } from "../account/account-api.js";
import { AccountView } from "../account/account-view.js";
import { html } from "../account/core.js";
import { dollars } from "../price-rules.js";
import { showDiscounts } from "./admin-discounts.js";
import { needsAnswer, showMessages } from "./admin-messages.js";
import { showOrders, stageOf } from "./admin-orders.js";
import { activityList, day, icon } from "./admin-parts.js";
import { showProduct, showProducts } from "./admin-products.js";
import { showReplies } from "./admin-replies.js";
import { showSearch } from "./admin-search.js";
import { showSelling } from "./admin-selling.js";
import { showVisitors } from "./admin-visitors.js";

const TABS = [["overview", "Overview"], ["orders", "Orders"], ["messages", "Messages"], ["products", "Products"], ["discounts", "Discounts"], ["replies", "Replies"], ["visitors", "Visitors"], ["search", "Search"], ["activity", "Activity"]];
const MONTH = 30 * 24 * 60 * 60;

// <shop-admin>
// The admins' page. This file has the menu and the overview, and the other views have files of their own.
// Which view shows is in the address after the #. The server checks who is asking every
// time (worker/admin/access.js), so nothing here has to be secret.
export class AdminPage extends AccountView {
  static tag = "shop-admin";

  afterRender() {
    super.afterRender();
    window.addEventListener("hashchange", () => this.load().catch((error) => this.say(error.message)));
    // Typing that isn't saved: the browser asks before the page closes, and a link inside it needs a second press.
    this.addEventListener("input", ({ target }) => (this.unsaved ||= Boolean(target.closest("[data-keep]"))));
    window.addEventListener("beforeunload", (event) => this.unsaved && event.preventDefault());
    this.addEventListener("click", (event) => {
      if (!this.unsaved || !event.target.closest('a[href^="#"]')) return;
      event.preventDefault();
      this.unsaved = false;
      this.say("You have changes that aren't saved. Save them first, or press the link again to leave without them.");
    });
  }

  // Shows a view with the menu above it. tab is the menu entry it belongs to.
  showTab(tab, view, options) {
    this.unsaved = false;
    const waiting = { orders: this.data.orders.filter((order) => stageOf(order) === "ordered").length, messages: this.data.messages.filter(needsAnswer).length };
    this.show(html`
      <nav class="admin-tabs" aria-label="Admin">
        ${TABS.map(([name, label]) => html`<a href="#${name}"${name === tab ? html` aria-current="page"` : ""}>${icon(name)}<span>${label}</span>${waiting[name] ? html`<span class="admin-count">${waiting[name]}<span class="unseen"> waiting</span></span>` : ""}</a>`)}
      </nav>
      ${view}
    `, options);
  }

  // Goes to another view of this page, and says what was done.
  async go(hash, message) {
    this.unsaved = false;
    history.replaceState(null, "", hash);
    await this.load();
    this.say(message);
  }

  async load(options) {
    try {
      this.data = await callAccount("/admin");
    } catch (error) {
      if (error.message !== "Not found.") throw error;
      return this.showClosed("signed-out");
    }
    if (this.data.state !== "ok") return this.showClosed(this.data.state);
    const [, name, value] = window.location.hash.match(/^#([a-z-]+)(?:=([\w-]+))?$/) || [];
    if (name === "orders") return showOrders(this, options, value);
    if (name === "messages") return showMessages(this, options, value);
    if (name === "products") return showProducts(this, options);
    if (name === "product" && value) return showProduct(this, value, options);
    if (name === "new-product") return showProduct(this, "", options);
    if (name === "selling") return showSelling(this, options);
    if (name === "discounts") return showDiscounts(this, options);
    if (name === "replies") return showReplies(this, options);
    if (name === "visitors") return showVisitors(this, value, options);
    if (name === "search") return showSearch(this, options);
    if (name === "activity") return this.showActivity(options);
    return this.showOverview(options);
  }

  // Only an admin gets this page at all (worker/admin/access.js), so these are the two ways it can still be closed.
  showClosed(state) {
    const noSecondStep = state === "needs-two-steps";
    this.show(html`
      <section class="panel account-form" aria-labelledby="closed-title">
        <h2 id="closed-title" tabindex="-1">${noSecondStep ? "One more step" : "You're signed out"}</h2>
        <p>${noSecondStep ? "This page shows other people's details, so a password alone doesn't open it. Set up the authenticator app in your security settings, and then come back." : "Sign in again to go on."}</p>
        <a class="button" href="${noSecondStep ? "/account/security/" : "/account/#sign-in"}">${noSecondStep ? "Open security settings" : "Go to sign in"}</a>
      </section>
    `, { focus: false });
  }

  showOverview(options) {
    const { messages, orders, products, views, selling, latest } = this.data;
    const unanswered = messages.filter(needsAnswer);
    const at = (stage) => orders.filter((order) => stageOf(order) === stage);
    const recent = orders.filter((order) => stageOf(order) !== "not-paid" && order.createdAt > Date.now() / 1000 - MONTH);
    const toDo = [...at("ordered"), ...at("packed")].sort((a, b) => a.id - b.id);
    const low = products.filter(({ state, stock }) => state === "selling" && stock !== null && stock !== undefined && stock <= 3).length;
    const tiles = [
      [unanswered.length, "to answer", "#messages"],
      // Without a checkout no new orders come in.
      ...(selling.way === "affiliate" && !toDo.length ? [] : [
        [at("ordered").length, "to pack", "#orders"],
        [at("packed").length, "to ship", "#orders"],
        [dollars(recent.reduce((sum, { total }) => sum + total, 0)), "demo sales in 30 days", "#orders"],
      ]),
      [products.filter(({ state }) => (selling.way === "affiliate" ? state !== "hidden" : state === "selling")).length, selling.way === "affiliate" ? "products listed" : "products for sale", "#products"],
      ...(selling.way === "demo" && low ? [[low, "running low or sold out", "#products"]] : []),
      [views.toLocaleString("en-US"), "page views in 30 days", "#visitors"],
    ];
    this.showTab("overview", html`
      <h2 class="admin-title" tabindex="-1">Overview</h2>
      <ul class="admin-tiles">${tiles.map(([count, label, hash]) => html`<li><a href="${hash}"><strong>${count}</strong> ${label}</a></li>`)}</ul>
      <div class="security-grid">
        <section class="panel" aria-labelledby="to-do-title">
          <h3 id="to-do-title">Next up</h3>
          ${toDo.length || unanswered.length ? html`<ul class="security-list">${unanswered.slice(0, 4).map(({ id, name, createdAt }) => html`<li><a href="#messages=${id}">Message from ${name}</a><p class="security-when">To answer, sent ${day(createdAt)}</p></li>`)}${toDo.slice(0, 6).map(({ id, number, name, status, createdAt }) => html`<li><a href="#orders=${id}">Order ${number}, ${name}</a><p class="security-when">${status === "ordered" ? "To pack" : "To ship"}, placed ${day(createdAt)}</p></li>`)}</ul>` : html`<p class="account-hint">All caught up. New orders and messages show up here.</p>`}
        </section>
        <section class="panel" aria-labelledby="latest-title">
          <h3 id="latest-title">Latest changes</h3>
          ${latest.length ? html`${activityList(latest)}<p><a href="#activity">All activity</a></p>` : html`<p class="account-hint">What admins change is listed here.</p>`}
        </section>
      </div>
    `, options);
  }

  async showActivity(options) {
    const { activity } = await callAccount("/admin/activity");
    this.showTab("activity", html`
      <h2 class="admin-title" tabindex="-1">Activity</h2>
      <p class="account-hint">What admins changed, newest first. It is kept for 12 months, and the newest 300 show here.</p>
      <section class="panel admin-wide">${activity.length ? activityList(activity) : html`<p>Nothing has changed yet.</p>`}</section>
    `, options);
  }
}
