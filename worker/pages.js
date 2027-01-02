// Every page of the site as HTML. tools/build.mjs writes them to public/, and the Worker draws the ones with products
// again from the database (worker/shop.js).
import goesWith from "../content/goes-with.json" with { type: "json" };
import { escapeHtml } from "../public/js/html.js";
import { dollars } from "../public/js/price-rules.js";
import { cents, isSoldOut, photoPath } from "./catalog.js";
import { guidesFrom, paragraph } from "./guides.js";
import { kindOf, similarTo } from "./kinds.js";
import { amazonLink, amazonRel, DISCLOSURE, isListed } from "./selling.js";
import { setupsFrom } from "./setups.js";

const STAR = '<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5l3.3 6.9 7.5 1-5.5 5.2 1.4 7.5L12 18.5l-6.7 3.6 1.4-7.5L1.2 9.4l7.5-1z"/></svg>';
const LOGO = '<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path fill="currentColor" d="M0 2h22v4H0zM0 9h15v4H0z"/><path fill="#ff5a1f" d="M0 16h8v4H0z"/></svg>';
// The same outline as public/js/account/person-icon.js.
const PERSON = '<svg class="person-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.8" r="4.6"/><path d="M3.6 21.4a8.4 8.4 0 0 1 16.8 0"/></svg>';
const SEARCH = '<svg class="person-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.8"/><path d="M15.6 15.6l5 5"/></svg>';
const price = (product) => dollars(cents(product.price));

// Fields: path, title, description, main, scripts, and either listed (in the sitemap) or hidden from search.
function page(site, origin, { path, title, description, main, scripts = [], listed = false, head = "" }) {
  const fullTitle = title ? `${title} | ${site.name}` : `${site.name} | ${site.tagline}`;
  // main is a function, so a page is only drawn when somebody asks for its html.
  return { path, listed, get html() { return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(fullTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  ${listed ? `<link rel="canonical" href="${origin}${path}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${escapeHtml(site.name)}">
  <meta property="og:title" content="${escapeHtml(title || site.tagline)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${origin}${path}">
  <meta property="og:image" content="${origin}/img/link-preview.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">` : '<meta name="robots" content="noindex">'}
  <meta name="theme-color" content="#121212">
  <link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
  <link rel="preload" href="/fonts/geist.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/css/style.css">${head}
  ${["main", ...scripts].map((name) => `<script type="module" src="/js/${name}.js"></script>`).join("\n  ")}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <aside class="demo" aria-label="About this website"><strong>Demo website template.</strong> Not a real business.</aside>
  <header>
    <a class="logo" href="/">${LOGO}${escapeHtml(site.name)}</a>
    <nav aria-label="Main"><a href="/shop/">Shop</a>${site.setups ? '<a href="/setups/">Setups</a>' : ""}${site.guides ? '<a href="/guides/" class="wide">Guides</a>' : ""}<a href="/help/" class="wide">Help</a>${site.affiliate ? "" : '<a href="/bag/">Bag <span id="bag-count"></span></a>'}<a href="/shop/" id="search-link" aria-label="Search">${SEARCH}</a><a href="/account/" id="account-link" aria-label="Your account">${PERSON}</a></nav>
  </header>
  <main id="main">
${main()}
  </main>
  <footer class="band">
    <nav aria-label="Footer"><a href="/shop/">Shop</a>${site.setups ? '<a href="/setups/">Setups</a>' : ""}${site.guides ? '<a href="/guides/">Guides</a>' : ""}<a href="/help/">${site.affiliate ? "How it works" : "Delivery and returns"}</a><a href="/contact/">Contact</a><a href="/privacy/">Privacy</a><a href="/security/">Security</a><a href="/credits/">Photo credits</a></nav>
    ${site.tag ? `<p>${DISCLOSURE}</p>` : ""}<p class="small">${site.affiliate ? "A demo website. The products are real, and their names belong to their makers, who don't run this site." : "A demo with sample prices and policies. The products are real, and their names belong to their makers, who have nothing to do with this site."}</p>
  </footer>
</body>
</html>
`; } };
}

const rating = ({ stars, count }) => `<span class="rating">${STAR}<span><b>${stars}</b> from ${escapeHtml(count)} on Amazon</span></span>`;

const card = (product, { affiliate }) => affiliate ? `<a class="card" href="/shop/${product.id}/" data-in="${escapeHtml(product.category)}">
        <span class="tile"><img src="${photoPath(product)}-400.webp" alt="" width="400" height="400" loading="lazy"></span>
        <b>${escapeHtml(product.name)}</b><span class="small">${escapeHtml(product.maker)}</span>
      </a>` : `<a class="card" href="/shop/${product.id}/" data-in="${escapeHtml(product.category)}" data-price="${product.price}" data-stars="${product.rating.stars}">
        <span class="tile"><img src="${photoPath(product)}-400.webp" alt="" width="400" height="400" loading="lazy"></span>
        <span class="card-top"><b>${escapeHtml(product.name)}</b><span>${isSoldOut(product) ? "Sold out" : price(product)}</span></span>
        ${rating(product.rating)}
      </a>`;
const cards = (products, shop) => products.map((product) => card(product, shop)).join("\n      ");

// The big photo is of one product. When the owner hides it, the first one on the list takes its place.
function heroFigure(shop, products) {
  const chosen = products.find(({ id }) => id === shop.hero);
  const hero = chosen ?? products[0];
  if (!hero) return "";
  const photo = chosen ? 'src="/img/hero.webp" srcset="/img/hero-640.webp 640w, /img/hero.webp 1016w" sizes="(max-width: 760px) 90vw, 55vw"' : `src="${photoPath(hero)}-900.webp"`;
  return `
      <figure>
        <img ${photo} alt="${escapeHtml(hero.photo.alt)}" width="${chosen ? 1016 : 900}" height="${chosen ? 820 : 900}" fetchpriority="high">
        <figcaption><a href="/shop/${hero.id}/">${escapeHtml(hero.name)}</a>${shop.affiliate ? "" : `, ${price(hero)}`}</figcaption>
      </figure>`;
}

const guideCards = (guides) => `<ul class="guides">
        ${guides.map(({ id, title, description }) => `<li><a href="/guides/${id}/"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(description)}</p></a></li>`).join("\n        ")}
      </ul>`;

function home({ shop, products, setups, guides }) {
  const best = (shop.affiliate ? products : products.filter((product) => !isSoldOut(product)).sort((a, b) => b.rating.stars - a.rating.stars)).slice(0, 4);
  const promises = shop.promises ?? [
    { title: `Free delivery from $${shop.delivery.freeFrom}`, text: `$${shop.delivery.price} below that, anywhere in the US.` },
    { title: "30 days to change your mind", text: "Send it back for a full refund." },
    { title: "The rating behind every pick", text: "With where it came from, and when." },
  ];
  return `    <section class="hero band">
      <div>
        <h1>${escapeHtml(shop.tagline)}</h1>
        <p>${escapeHtml(shop.lead ?? "Every product is rated 4.5 stars or more by thousands of buyers. No endless scrolling, no mystery brands.")}</p>
        <a class="button" href="/shop/">See the list</a>
      </div>${heroFigure(shop, products)}
    </section>
    <section class="band promises" aria-label="What you get">
      ${promises.map(({ title, text }) => `<p><b>${escapeHtml(title)}</b>${escapeHtml(text)}</p>`).join("\n      ")}
    </section>
    <section class="band">
      <div class="section-top"><h2>Top of the list</h2><a class="text-link" href="/shop/">See all ${products.length}</a></div>
      <div class="grid">
      ${cards(best, shop)}
      </div>
    </section>
    ${setups.length ? `<section class="band setups-band">
      <div><h2>Building something?</h2><p>Start from a goal, choose the parts, and share the setup with a link.</p></div>
      <ul class="links">${setups.map(({ id, name }) => `<li><a class="button ghost" href="/setups/${id}/">${escapeHtml(name)}</a></li>`).join("")}</ul>
    </section>` : ""}
    ${guides.length ? `<section class="band setups-band">
      <div class="section-top"><h2>Read before you buy</h2><a class="text-link" href="/guides/">All guides</a></div>
      ${guideCards(guides.slice(0, 3))}
    </section>` : ""}
    <section class="band dark how">
      <h2>How something gets on the list</h2>
      <ul>${shop.howItWorks.map(({ title, text }) => `<li><h3>${escapeHtml(title)}</h3><p>${escapeHtml(text)}</p></li>`).join("")}</ul>
    </section>`;
}

const tick = ({ id, name }, kind) => (kind ? `<label class="tick"><input type="checkbox" name="compare" value="${id}" data-kind="${escapeHtml(kind)}">Compare<span class="unseen"> ${escapeHtml(name)}</span></label>` : "");

function list({ shop, products }) {
  const categories = [...new Set(products.map(({ category }) => category))];
  return `    <section class="band">
      <h1>The list</h1>${shop.tag ? `\n      <p class="small disclosure">${DISCLOSURE}</p>` : ""}
      <div class="section-top filters">
        <div class="chips" role="group" aria-label="Category"><button type="button" data-category="" aria-pressed="true">All</button>${categories.map((name) => `<button type="button" data-category="${escapeHtml(name)}" aria-pressed="false">${escapeHtml(name)}</button>`).join("")}</div>
        ${shop.affiliate ? "" : `<select id="sort" aria-label="Sort"><option value="ours">Our order</option><option value="stars">Highest rated</option><option value="low">Price, low to high</option><option value="high">Price, high to low</option></select>`}
      </div>
      <p class="compare-start"><a class="text-link" href="/compare/">Compare similar products</a></p>
      <p id="count" class="unseen" role="status"></p>
      <div class="grid" id="products">
      ${products.map((product) => `<div class="item">${card(product, shop)}${tick(product, kindOf(product, products))}</div>`).join("\n      ")}
      </div>
      <div id="compare-bar" class="compare-bar" role="region" aria-label="Compare" hidden><p role="status"></p><a class="button compact" href="/compare/">Compare</a><button type="button" class="text-button">Clear</button></div>
    </section>`;
}

const FEW = 5;
const buy = ({ id, stock }) => `${stock && stock <= FEW ? `<p class="few">Only ${stock} left.</p>\n          ` : ""}<form id="buy" data-product="${id}">
            <div class="stepper"><button type="button" data-step="-1" aria-label="One fewer">−</button><b id="quantity" aria-live="polite">1</b><button type="button" data-step="1" aria-label="One more">+</button></div>
            <button class="button">Add to bag</button>
          </form>`;

const onAmazon = (product, { tag }) => `<div class="amazon"><a class="button" href="${escapeHtml(amazonLink(product, tag))}" rel="${amazonRel(tag)}">View on Amazon</a>
            <p class="small">${tag ? `Paid link. ${DISCLOSURE} ` : ""}You see today's price there, and buy it from Amazon.</p></div>`;

// Works both ways: a switch goes with a cable, so the cable goes with the switch.
const partners = ({ id }, products) => [...new Set([...(goesWith[id] ?? []), ...Object.keys(goesWith).filter((other) => goesWith[other].includes(id))])].map((other) => products.find((product) => product.id === other)).filter(Boolean).slice(0, 4);

const compare = (shop) => `    <section class="band">
      <a class="text-link" href="/shop/">Back to the list</a>
      <h1 tabindex="-1">Compare</h1>${shop.tag ? `\n      <p class="small disclosure">${DISCLOSURE}</p>` : ""}
      <div id="comparison"><noscript><p>Comparing needs JavaScript.</p></noscript></div>
    </section>`;

function detail(product, products, shop, guides) {
  const reads = guides.filter((guide) => guide.products.includes(product));
  const sameCategory = (other) => Number(other.category === product.category);
  const together = partners(product, products);
  const similar = similarTo(product, products).slice(0, 3);
  const others = products.filter((other) => other !== product && !together.includes(other)).sort((a, b) => sameCategory(b) - sameCategory(a)).slice(0, 4);
  return `    <section class="band product-band">
      <a class="text-link" href="/shop/">Back to the list</a>
      <div class="product">
        <div class="tile" id="photo"><img src="${photoPath(product)}-900.webp" srcset="${photoPath(product)}-400.webp 400w, ${photoPath(product)}-900.webp 900w" sizes="(max-width: 760px) 80vw, 45vw" alt="${escapeHtml(product.photo.alt)}" width="900" height="900" fetchpriority="high"><button type="button" class="zoom-button" aria-label="Look closer at the photo" hidden>${SEARCH}</button></div>
        <div class="product-text">
          <div><p class="small">${escapeHtml(product.maker)}</p><h1 tabindex="-1">${escapeHtml(product.name)}</h1></div>
${shop.affiliate ? "" : `          <p class="price">${price(product)}</p>\n`}          <p>${escapeHtml(product.description)}</p>
          ${product.why ? `<div><h2>Why it's on the list</h2><p>${escapeHtml(product.why)}</p></div>\n          ` : ""}${shop.affiliate ? onAmazon(product, shop) : isSoldOut(product) ? `<p class="box"><b>Sold out right now.</b> Save it for later, and it will be in your account.</p>` : buy(product)}
          <div id="added" role="status"></div>
          <p class="save"><button type="button" class="text-button" id="save" data-product="${product.id}">Save for later</button><span id="saved" role="status"></span></p>
${shop.affiliate ? "" : `          <div class="box">${rating(product.rating)}<p class="small">As reported by <a href="${escapeHtml(product.rating.link)}">${escapeHtml(product.rating.source)}</a>, ${escapeHtml(product.rating.date)}.</p></div>\n`}          <dl>${product.details.map(({ name, value }) => `<div><dt>${escapeHtml(name)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>${reads.length ? `\n          <p class="small">Read more: ${reads.map(({ id, title }) => `<a href="/guides/${id}/">${escapeHtml(title)}</a>`).join(", ")}</p>` : ""}
        </div>
      </div>
    </section>
${together.length ? `    <section class="band also">
      <div class="section-top"><h2>Goes well with</h2></div>
      <div class="grid">
      ${cards(together, shop)}
      </div>
    </section>\n` : ""}    <section class="band also">
      <div class="section-top"><h2>Also on the list</h2>${similar.length ? `<a class="text-link" href="/compare/?products=${[product, ...similar].map(({ id }) => id).join(",")}">Compare with similar</a>` : ""}</div>
      <div class="grid">
      ${cards(others, shop)}
      </div>
    </section>
    <section class="band also" id="seen" hidden>
      <div class="section-top"><h2>You looked at</h2><button type="button" class="text-button">Clear</button></div>
      <div class="grid"></div>
    </section>`;
}

const setupList = ({ setups }) => `    <section class="band">
      <h1>Build a setup</h1>
      <p class="lead">Start from what you want to do. Pick the parts, then save the setup or send it to a friend.</p>
      <ul class="goals">
        ${setups.map(({ id, name, text, parts }) => {
          const pictures = [...new Set(parts.map(({ products: [first] }) => first))].slice(0, 3);
          return `<li><a href="/setups/${id}/"><span class="goal-photos">${pictures.map((product) => `<img src="${photoPath(product)}-400.webp" alt="" width="400" height="400" loading="lazy">`).join("")}</span><h2>${escapeHtml(name)}</h2><p>${escapeHtml(text)}</p></a></li>`;
        }).join("\n        ")}
      </ul>
    </section>`;

const setupPage = ({ id, name, text, parts }, shop) => `    <section class="band">
      <a class="text-link" href="/setups/">All setups</a>
      <h1>${escapeHtml(name)}</h1>
      <p class="lead">${escapeHtml(text)}</p>
      <div class="two setup">
        <form id="setup" data-goal="${id}">
          ${parts.map((part, index) => `<fieldset${part.hint ? ` aria-describedby="hint-${index}"` : ""}>
            <legend>${escapeHtml(part.name)}</legend>${part.hint ? `\n            <p class="small" id="hint-${index}">${escapeHtml(part.hint)}</p>` : ""}
            <ul class="choices">
              ${part.products.map((product) => `<li><label><span class="tile"><img src="${photoPath(product)}-400.webp" alt="" width="400" height="400" loading="lazy"></span><span class="choice-name"><input type="checkbox" name="part" value="${product.id}" data-name="${escapeHtml(product.name)}"${shop.affiliate ? ` data-amazon="${escapeHtml(amazonLink(product, shop.tag))}" data-rel="${amazonRel(shop.tag)}"` : ""}><span><b>${escapeHtml(product.name)}</b><span class="small">${shop.affiliate ? escapeHtml(product.maker) : isSoldOut(product) ? "Sold out" : price(product)}</span></span></span></label><a class="small" href="/shop/${product.id}/">Details<span class="unseen"> of ${escapeHtml(product.name)}</span></a></li>`).join("\n              ")}
            </ul>
          </fieldset>`).join("\n          ")}
        </form>
        <aside class="box" aria-labelledby="chosen-title">
          <h2 id="chosen-title">Your setup</h2>
          <div id="chosen"><noscript><p>Building a setup needs JavaScript.</p></noscript></div>
          ${shop.affiliate ? "" : '<button type="button" class="button" id="setup-bag" data-needs-parts disabled>Add all to bag</button>\n          '}<div class="setup-actions"><button type="button" class="text-button" id="setup-share" data-needs-parts disabled>Copy link</button><button type="button" class="text-button" id="setup-save" data-needs-parts disabled>Save to account</button></div>
          <input id="setup-link" aria-label="Link to this setup" readonly hidden>
          <p id="setup-status" role="status"></p>${shop.tag ? `\n          <p class="small">Paid links. ${DISCLOSURE}</p>` : ""}
        </aside>
      </div>
    </section>`;

const guideList = ({ guides }) => `    <section class="band">
      <h1>Guides</h1>
      <p class="lead">Short reads that help you choose, and sometimes help you not to buy.</p>
      ${guideCards(guides)}
    </section>`;

const monthOf = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const guidePage = ({ title, description, updated, sections, products, setup }, { shop, setups }) => `    <article class="band text guide">
      <a class="text-link" href="/guides/">All guides</a>
      <h1>${escapeHtml(title)}</h1>
      <p class="lead">${escapeHtml(description)}</p>
      <p class="small">Updated <time datetime="${updated}">${monthOf(updated)}</time>. Written from the makers' specifications and public advice. We haven't tested these products ourselves.${shop.tag ? ` ${DISCLOSURE}` : ""}</p>
${sections.map((section) => `      <h2>${escapeHtml(section.title)}</h2>
${section.text.map((text) => `      <p>${paragraph(text, products)}</p>`).join("\n")}`).join("\n")}${setups.some(({ id }) => id === setup) ? `\n      <p class="more"><a class="button" href="/setups/${setup}/">Build this setup</a></p>` : ""}
    </article>
    <section class="band also">
      <div class="section-top"><h2>In this guide</h2></div>
      <div class="grid">
      ${cards(products, shop)}
      </div>
    </section>`;

const bag = `    <section class="band">
      <h1 tabindex="-1">Your bag</h1>
      <div id="empty">
        <p class="lead">There's nothing in it yet.</p>
        <a class="button" href="/shop/">See the list</a>
      </div>
      <div id="full" class="two" hidden>
        <ul id="lines"></ul>
        <div class="box"><div id="sums"></div><a class="button" href="/checkout/">Check out</a></div>
      </div>
    </section>`;

const field = ({ name, label, autocomplete, type = "text", more = "" }) => `<div class="field ${name}"><label for="${name}">${label}</label><input id="${name}" name="${name}" type="${type}" autocomplete="${autocomplete}" aria-describedby="${name}-error" required ${more}><p id="${name}-error" class="error"></p></div>`;
const checkout = `    <section class="band">
      <h1>Check out</h1>
      <div class="two">
        <form id="checkout" novalidate>
          <p class="box"><span><b>This is a demo form.</b> Nothing is sold or sent, so please don't enter your real address.</span><button type="button" id="sample" class="text-button">Fill in sample details for me</button></p>
          <h2>Delivery</h2>
          ${[
            { name: "email", label: "Email", autocomplete: "email", type: "email", more: 'maxlength="200"' },
            { name: "name", label: "Full name", autocomplete: "name", more: 'maxlength="100"' },
            { name: "street", label: "Street address", autocomplete: "street-address", more: 'maxlength="200"' },
            { name: "city", label: "City", autocomplete: "address-level2", more: 'maxlength="100"' },
            { name: "state", label: "State", autocomplete: "address-level1", more: 'maxlength="2" pattern="[A-Za-z]{2}" autocapitalize="characters"' },
            { name: "zip", label: "ZIP code", autocomplete: "postal-code", more: 'maxlength="5" pattern="[0-9]{5}" inputmode="numeric"' },
          ].map(field).join("\n          ")}
          <div class="unseen" aria-hidden="true"><label for="website">Leave this empty</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div>
          <div id="code-field" hidden><label for="code">Discount code <span class="small">(optional)</span></label><div class="code-row"><input id="code" name="code" maxlength="30" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-describedby="code-said"><button type="button" class="button ghost" id="use-code">Use it</button></div><p id="code-said" role="status"></p></div>
          <h2>Payment</h2>
          <p id="payment">There is no payment step on this demo. The order is saved, and no money moves.</p>
          <button class="button" id="place" disabled>Place demo order</button>
          <p id="message" role="status"></p>
          <noscript><p>Checking out needs JavaScript.</p></noscript>
        </form>
        <div class="box" id="sums"></div>
      </div>
    </section>`;

const order = `    <section class="band">
      <h1>Looking up your order</h1>
      <p id="intro" class="lead" role="status"></p>
      <div id="details"></div>
      <a class="button" href="/shop/">Back to the list</a>
    </section>`;

const ACCOUNT_CSS = '\n  <link rel="stylesheet" href="/css/account.css">';
const accountPage = (title, content, before = "") => `    <section class="band account">
      ${before}<h1>${title}</h1>
      <noscript><p>Accounts need JavaScript.</p></noscript>
      ${content}
    </section>`;
const account = accountPage("Your account", "<shop-account></shop-account>", `<p class="box demo-note"><span><b>Demo accounts only.</b> Use a password you use nowhere else, and never enter card numbers. <a href="/privacy/#accounts">What we keep</a> and <a href="/security/">how it is protected</a>.</span></p>
      `);
const security = accountPage("Security settings", "<shop-security></shop-security>", `<p><a class="text-link account-back" href="/account/">Your account</a></p>
      `);

const contact = accountPage("Write to us", "<shop-contact></shop-contact>").replace("Accounts need", "This form needs");

const help = ({ shop }) => `    <section class="band">
      <h1>${shop.affiliate ? "How it works" : "Delivery and returns"}</h1>
      <div class="questions">${[...shop.questions, ...(shop.affiliate ? [{ question: "Do you earn money from this?", answer: shop.tag ? `Yes. ${DISCLOSURE} You pay the same either way.` : "No. This is a template, and its links to Amazon don't earn anything." }] : [])].map(({ question, answer }) => `<div><h2>${escapeHtml(question)}</h2><p>${escapeHtml(answer)}</p></div>`).join("")}</div>
      <p class="lead more">Is your question not here? <a href="/contact/">Write to us</a>.</p>
    </section>`;

const privacy = ({ shop: { affiliate, tag } }) => `    <article class="band text">
      <h1>Privacy</h1>
      <p class="lead">This is a demo shop, so please don't enter real details. Here is what happens to what you type.</p>
${affiliate ? `      <h2>Links to Amazon</h2>
      <p>You buy on Amazon, not here. When you follow a link there, Amazon learns that you came from this site${tag ? ", and may set a cookie so that we earn a commission" : ""}. Amazon's own privacy notice covers what happens next.${tag ? " Amazon tells us what was bought through our links, but not by whom." : ""}</p>
      <h2>Demo orders</h2>
      <p>This shop takes no orders. It may still hold demo orders from when it had a practice checkout: the email address, name, delivery address and products that were typed in. Each one is deleted 12 months after it was placed, and one in an account is deleted with it. The database can be put back to an earlier moment for up to 30 days, so a deleted order can remain there that long.</p>` : `      <h2>Your bag</h2>
      <p>What you put in your bag stays in your browser. We only receive it when you place an order.</p>
      <h2>Demo orders</h2>
      <p>When you place a demo order we save the email address, name, delivery address and products, so its page can show them. If you use a discount code, the order keeps that too. We don't email you, and nobody else gets your details. The people who run the shop see it on their own page, to follow the order. An order is deleted after 12 months, or after three days if its test payment was never made. The database can be put back to an earlier moment for up to 30 days, so a deleted order can remain there that long.</p>
      <p>If you are signed in when you order, the order is also in your account, and is deleted with it.</p>`}
      <h2>Products you looked at</h2>
      <p>Your browser remembers the last five, so a product's page can show them again. The list stays in your browser, and the Clear button next to it deletes it.</p>
      <h2>Messages</h2>
      <p>When you write to us we keep your name, email address, order number and message for 12 months, so we can answer. We get a copy by email. If we answer from the site, it keeps the emails between us with your message, and deletes them together. Our answers go out through Resend and yours come back through Cloudflare. Files you attach only go to our inbox.</p>
      <p>If you were signed in, the message and our answers are also in your account, and are deleted with it. If you weren't, Cloudflare's Turnstile looks at your browser to tell people from bots.</p>
      <h2 id="accounts">Demo accounts</h2>
      <p>An account is optional. It asks for a username and an email address. Your full name, phone number, home city and photo are optional. We only email you about the account to confirm the address, to reset your password, and to warn you about sign-ins and changes. Those emails go through Resend.</p>
      <p>The account also holds a scrambled copy of your password that can't be turned back, the public half of each passkey, scrambled copies of your backup codes, the secret for your authenticator app if you turn one on, the browser and time of each sign-in, the products and setups you save, your orders and your messages. Your fingerprint or face stays on your device and is never sent to us.</p>
      <p>Creating an account runs Cloudflare's Turnstile, which looks at your browser to tell people from bots. To stop abuse we also keep a scrambled copy of your network address for about a day. The security settings have a button to download your data and one to delete the account at once.</p>
${affiliate ? "" : `      <h2>Payments</h2>
      <p>If the test payment page is switched on, it is run by Stripe in its test mode. It takes pretend cards only, and we never see a card number. Stripe receives your email address and the products.</p>\n`}      <h2>Cookies and tracking</h2>
      <p>Without an account there are no cookies. Signing in sets one that keeps you signed in for up to 30 days, one that recognizes this browser for up to a year, so we can warn you about a new one, and one that lasts a few minutes while your sign-in is checked. Your browser also keeps a note that you are signed in, which shows your photo at the top of the page.</p>
      <p>We count how often each page is opened. The count has the page and, if you came from a link on another site, that site's name. It has nothing about you, stores nothing in your browser, and is deleted after 90 days. If your browser sends Do Not Track or Global Privacy Control, your visit isn't counted.</p>
      <p>${affiliate ? "Nothing on this site follows you around." : "There is no advertising, and nothing follows you around."} The site is hosted by Cloudflare, which handles your IP address to deliver pages and stop abuse.</p>
    </article>`;

// This page is public: it says what is protected and why, but not exact limits, the admin page or Cloudflare's rules.
// It describes the rest of worker/, public/_headers and .github/workflows/, so change it when they do.
const protections = (items) => `<ul>${items.map(([name, text]) => `<li><b>${name}</b> ${text}</li>`).join("")}</ul>`;
const protection = ({ shop: { affiliate } }) => `    <article class="band text">
      <h1>How this site is protected</h1>
      <p class="lead">Shortlist is a demo shop, but the protection is real. This is how it works, and what happens when part of it fails.</p>
      <h2>Signing in</h2>
      ${protections([
        ["Passkey or password.", "With a passkey, your fingerprint or face stays on your device and we hold only the public half of the key. There is no password to steal, and the passkey won't work on a look-alike site."],
        ["A second step.", "You can add an authenticator app. Each of its codes works only once."],
        ["Scrambled, not stored.", "Passwords go through scrypt, a one-way scramble that is slow on purpose, so stolen data is expensive to guess from. Sign-ins, backup codes and reset links are kept only as one-way scrambles too."],
        ["Proof again for big changes.", "Changing how you sign in, or deleting the account, needs a recent sign-in."],
        ["A warning by email.", "A sign-in from a new device or a changed password sends an email to your confirmed address."],
        ["No hints for strangers.", "A wrong password and an unknown username get the same answer. So does asking for a reset link, whether or not the account exists."],
      ])}
${affiliate ? `      <h2>Buying</h2>
      ${protections([
        ["You buy on Amazon.", "No card number or delivery address is ever typed in here."],
        ["Links say where they go.", "They lead straight to amazon.com, without a stop in between."],
      ])}` : `      <h2>Orders and payments</h2>
      ${protections([
        ["No real money.", "This demo has no payment step, or Stripe's test mode, which only takes pretend cards. If somebody adds a key for real payments, the site refuses to use it."],
        ["Card details never reach the site.", "When the test payment is on, you pay on Stripe's own page."],
        ["The site sets the price.", "It adds up the order itself from its own list, so changing the page in your browser doesn't change the total."],
        ["Payment notices are checked.", "An order only counts as paid when Stripe's signature on the notice is right, so nobody can fake a payment."],
        ["A private link for each order.", "Its key is long and random, so it can't be worked out from the order number. The page leaves out your email address and street, in case you pass the link on."],
      ])}`}
      <h2>Slowing down abuse</h2>
      <p>${affiliate ? "Messages" : "Orders, messages"} and accounts limit how many requests one network can send, and refuse requests sent from other websites. Creating an account, or writing to us without one, also needs Cloudflare's Turnstile, which tells people from bots. Account emails have limits too, so nobody can use the site to flood an inbox.</p>
      <p>Wrong passwords are counted by account and by network. Too many pause password sign-in for a while. Passkeys and backup codes keep working, so someone else's guessing doesn't lock you out.</p>
      <h2>What your browser is told to refuse</h2>
      <p>The pages come with security headers, which are instructions for your browser.</p>
      ${protections([
        ["Content-Security-Policy.", "Scripts, styles, fonts and images load only from this site, and code written into a page doesn't run. The one outside script you can meet is the Turnstile check, on the account and contact pages."],
        ["Strict-Transport-Security.", "After your first visit, your browser refuses to open the site without encryption."],
        ["X-Frame-Options.", "No site can show these pages inside its own to trick you into clicking something."],
        ["Permissions-Policy.", "The site gives up access to your camera, microphone, location and other device features."],
        ["X-Content-Type-Options.", "Browsers treat each file as the type we say it is, so a harmless-looking file can't run as a script."],
        ["Referrer-Policy.", "When you follow a link to another site, it learns which site you came from, but not which page. From an order's page it learns nothing at all."],
      ])}
      <h2>When something fails</h2>
      ${protections([
        ["The bot check.", "New accounts, and messages sent without one, wait until it is back. Nobody gets through unchecked, and existing accounts sign in as usual."],
        ["The database.", `Signing in${affiliate ? "" : ", ordering"} and writing to us stop, and the page says that it didn't work. The shop shows its last published list, so you can still look around.`],
        ...(affiliate ? [] : [["Stripe.", "The order isn't placed, and your bag stays as it was."]]),
        ["Emails to you.", "Signing in still works, and a backup code covers a forgotten password. Our answers also show in your account if you were signed in when you wrote."],
        ["A test.", "Tests try to break these rules on every change, and again before it goes live. If one fails then, the version that is already live stays up."],
      ])}
      <h2>A trade-off we chose</h2>
      <p>A backup code gets you in without the authenticator app, because a lost phone usually takes the app with it. That makes each code as valuable as a key. The codes are long, random, shown once and work once, but please keep them somewhere safe.</p>
      <h2>Your data</h2>
      <p>The <a href="/privacy/">privacy page</a> lists what we keep and how to have it deleted. If you find a security problem, please <a href="/contact/">tell us</a>.</p>
    </article>`;

// The owner's own photos, uploaded on the admin page, may have no author to name.
const credits = ({ products }) => `    <article class="band text">
      <h1>Photo credits</h1>
      <p class="lead">The first photos in this shop come from Wikimedia Commons and Unsplash. We removed the backgrounds and adjusted some colors, and took an engraving off the AirPods case. The edited photos keep the license of the original.</p>
      <ul>${products.filter(({ photo }) => photo.by).map(({ name, photo }) => `<li>${escapeHtml(name)}: ${photo.page ? `<a href="${escapeHtml(photo.page)}">photo by ${escapeHtml(photo.by)}</a>` : `photo by ${escapeHtml(photo.by)}`}${photo.license ? `, ${escapeHtml(photo.license)}` : ""}</li>`).join("")}</ul>
    </article>`;

const notFound = `    <section class="band">
      <h1>This page isn't on the list</h1>
      <p class="lead">The address may have a typo, or the product came off the list. The rest of it is still here.</p>
      <a class="button" href="/shop/">See the list</a>
    </section>`;

const admin = accountPage("Admin", "<shop-admin></shop-admin>");

export function pages(content, origin) {
  const products = content.products.filter((product) => isListed(product, content.shop));
  const setups = setupsFrom(products);
  const guides = guidesFrom(products);
  const shop = { ...content.shop, setups: setups.length, guides: guides.length };
  const shown = { shop, products, setups, guides };
  const make = (fields) => page(shop, origin, fields);
  const productData = (product) => `\n  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: product.name, brand: product.maker.split(",")[0], description: product.description, image: `${origin}${photoPath(product)}-900.webp` }).replace(/</g, "\\u003c")}</script>`;
  return [
    make({ path: "/", description: shop.description, main: () => home(shown), listed: true }),
    make({ path: "/shop/", title: "The list", description: `All ${products.length} products, ${shop.affiliate ? "with links to buy them on Amazon" : "with prices and where each rating comes from"}.`, main: () => list(shown), scripts: ["shop"], listed: true }),
    ...products.map((product) => make({ path: `/shop/${product.id}/`, title: product.name, description: product.description, main: () => detail(product, products, shop, guides), scripts: ["product"], listed: true, head: productData(product) })),
    make({ path: "/compare/", title: "Compare", description: "Two to four products of the same kind next to each other.", main: () => compare(shop), scripts: ["compare"] }),
    ...(setups.length ? [
      make({ path: "/setups/", title: "Build a setup", description: "Pick a goal, choose the parts, and share the whole setup with a link.", main: () => setupList({ setups }), listed: true }),
      ...setups.map((setup) => make({ path: `/setups/${setup.id}/`, title: `${setup.name} setup`, description: setup.text, main: () => setupPage(setup, shop), scripts: ["setup"], listed: true })),
    ] : []),
    ...(guides.length ? [
      make({ path: "/guides/", title: "Guides", description: "Short guides to home servers, storage, Wi-Fi, controllers and more.", main: () => guideList(shown), listed: true }),
      ...guides.map((guide) => make({ path: `/guides/${guide.id}/`, title: guide.title, description: guide.description, main: () => guidePage(guide, shown), listed: true })),
    ] : []),
    ...(shop.affiliate ? [] : [
      make({ path: "/bag/", title: "Your bag", description: "What you picked so far.", main: () => bag, scripts: ["bag-page"] }),
      make({ path: "/checkout/", title: "Check out", description: "Place a demo order.", main: () => checkout, scripts: ["checkout"] }),
    ]),
    make({ path: "/order/", title: "Your order", description: "Where your demo order is.", main: () => order, scripts: ["order"] }),
    make({ path: "/account/", title: "Your account", description: "Sign in, or create a demo account.", main: () => account, scripts: ["account"], head: ACCOUNT_CSS }),
    make({ path: "/account/security/", title: "Security settings", description: "Passkeys, devices, backup codes and your data.", main: () => security, scripts: ["account"], head: ACCOUNT_CSS }),
    make({ path: "/admin/", title: "Admin", description: "For the people who run the shop.", main: () => admin, scripts: ["admin"], head: `${ACCOUNT_CSS}\n  <link rel="stylesheet" href="/css/admin.css">` }),
    make({ path: "/help/", title: shop.affiliate ? "How it works" : "Delivery and returns", description: shop.affiliate ? "How buying on Amazon works, and what this site earns." : "Delivery times and costs, returns, and where the ratings come from.", main: () => help(shown), listed: true }),
    make({ path: "/contact/", title: "Write to us", description: `Ask about a product${shop.affiliate ? "" : " or a demo order"}.`, main: () => contact, scripts: ["contact"], head: ACCOUNT_CSS, listed: true }),
    make({ path: "/privacy/", title: "Privacy", description: "What this demo shop does with what you type.", main: () => privacy(shown), listed: true }),
    make({ path: "/security/", title: "How this site is protected", description: "How this demo shop protects accounts and orders, and what happens when part of it fails.", main: () => protection(shown), listed: true }),
    make({ path: "/credits/", title: "Photo credits", description: "Who took the photos in this shop, and their licenses.", main: () => credits(shown), listed: true }),
    make({ path: "/404.html", title: "Page not found", description: "This page does not exist.", main: () => notFound }),
  ];
}

export const sitemap = (pages, origin) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.filter(({ listed }) => listed).map(({ path }) => `  <url><loc>${origin}${path}</loc></url>`).join("\n")}
</urlset>
`;
