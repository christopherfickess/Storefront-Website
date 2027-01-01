// How often the shop's pages are opened. The counts hold nothing about who opened them (worker/visits.js).
import { callAccount } from "../account/account-api.js";
import { html } from "../account/core.js";
import { counted } from "./admin-parts.js";

const PERIODS = [7, 30, 90];
const WIDTH = 600, HEIGHT = 120;
// The days are UTC, like the counts.
const inWords = (day, style = { dateStyle: "medium" }) => new Date(`${day}T00:00Z`).toLocaleDateString("en-US", { ...style, timeZone: "UTC" });
const short = (day) => inWords(day, { month: "short", day: "numeric" });

// One column a day. The numbers are also in the table under it, for anyone who can't use the picture.
function columns(days) {
  const most = Math.max(...days.map(({ views }) => views));
  const step = WIDTH / days.length;
  const width = Math.min(step - 2, 24);
  return html`
    <figure class="visit-chart">
      <p class="security-when" data-reading>Busiest day: ${counted(most, "view")}</p>
      <svg viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true">
        ${days.map(({ views }, index) => {
          const height = views ? Math.max((views / most) * HEIGHT, 2) : 0;
          return html`<g data-day="${index}"><rect class="visit-hit" x="${index * step}" y="0" width="${step}" height="${HEIGHT}" /><rect class="visit-bar" x="${index * step + (step - width) / 2}" y="${HEIGHT - height}" width="${width}" height="${height}" /></g>`;
        })}
      </svg>
      <figcaption><span>${short(days[0].day)}</span><span>${short(days.at(-1).day)}</span></figcaption>
    </figure>`;
}

const table = (caption, first, rows) => html`
  <table class="visit-table">
    <caption>${caption}</caption>
    <thead><tr><th scope="col">${first}</th><th scope="col">Views</th></tr></thead>
    <tbody>${rows.map(([name, count]) => html`<tr><th scope="row">${name}</th><td>${count.toLocaleString("en-US")}</td></tr>`)}</tbody>
  </table>`;
const rowsOf = (list) => list.map(({ name, views }) => [name, views]);

export async function showVisitors(page, period, options) {
  const length = PERIODS.includes(Number(period)) ? Number(period) : 30;
  const { days, pages, sources } = await callAccount(`/admin/visitors?days=${length}`);
  const total = days.reduce((sum, { views }) => sum + views, 0);
  page.showTab("visitors", html`
    <h2 class="admin-title" tabindex="-1">Visitors</h2>
    <p class="account-hint">Page views, counted without cookies and kept for 90 days. Visitors whose browser asks not to be tracked aren't in here. Days start at midnight UTC.</p>
    <nav class="chips" aria-label="Period">${PERIODS.map((count) => html`<a href="#visitors=${count}"${count === length ? html` aria-current="true"` : ""}>${count} days</a>`)}</nav>
    ${total ? html`
      <section class="panel admin-wide" aria-labelledby="views-title">
        <h3 id="views-title">${counted(total, "page view")} in ${length} days</h3>
        ${columns(days)}
        <details><summary>Views for each day</summary>${table("Page views for each day", "Day", days.toReversed().map(({ day, views }) => [inWords(day), views]))}</details>
      </section>
      <section class="panel admin-wide">${table("Most viewed pages", "Page", rowsOf(pages))}</section>
      <section class="panel admin-wide">${sources.length ? table("Where visitors came from", "Site", rowsOf(sources)) : html`<p>Nobody came from a link on another site in this time.</p>`}</section>`
      : html`<section class="panel"><h3>No views in this time</h3><p>Every page somebody opens is counted here, with the site they came from.</p></section>`}
  `, options);

  const chart = page.view.querySelector(".visit-chart svg");
  if (!chart) return;
  const reading = page.view.querySelector("[data-reading]");
  const start = reading.textContent;
  chart.addEventListener("pointerover", ({ target }) => {
    const shown = days[target.closest("[data-day]")?.dataset.day];
    reading.textContent = shown ? `${inWords(shown.day)}: ${counted(shown.views, "view")}` : start;
  });
  chart.addEventListener("pointerleave", () => (reading.textContent = start));
}
