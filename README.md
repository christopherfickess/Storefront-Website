# Shortlist

A demo online shop for popular tech. It is a website template, not a real business: nothing is sold, and
payments only work in Stripe's test mode. The products are real, the prices are samples.

It is plain HTML, CSS and JavaScript, plus a small Cloudflare Worker that keeps the products and demo orders
in a database and runs the demo accounts, messages and the admin page. Three packages run in the Worker: `@simplewebauthn/server` checks passkeys, `uqr` draws a QR code and
`postal-mime` reads emails.
`libheif-js` opens HEIC photos in the browser. The others in `package.json` are only for checking and deploying.

## Run it on your computer

Needs Node 22 (the exact version is in `.node-version`).

```bash
npm install
npm run dev        # builds, then serves the pages at http://localhost:4489 with made-up order answers
npm run preview    # the whole shop as Cloudflare runs it, at http://localhost:8787, with a database of its own
npm run build      # checks content/ and rewrites the pages
npm test           # tests of prices, orders, content and the setup script
npm run check:all  # everything the pull request checks run
```

The browser checks need Chrome: run `npx playwright-core install chromium` once, or set `CHROME_PATH` to a
Chrome you already have.

## Change the shop

**Products** are changed on the [admin page](#admin-page) once the site is live, and show at once.

For the rest, edit the files in `content/`, run `npm run build`, and commit the result.

- `content/shop.json`: the name, words, delivery price and questions
- `content/affiliate.json`: the words when it links to Amazon
- `content/setups.json`: the goals on the Setups page, and which products go with each. Products that aren't on the list
  are left out, and so is a goal with fewer than two parts left
- `content/guides.json`: the guides. `[words](product-id)` links to a product, and turns into plain text while the product
  isn't on the list. A guide needs at least two products on the list to show
- `content/goes-with.json`: products that go well together. Each pair works both ways, so write it once
- `content/kinds.json`: which products can be compared with each other, like mice with mice. A kind shows once two of its products are on the list
- `content/search-words.json`: other words people may type for a product, like "nas"
- `content/products.json`: the products a new database starts with, and what visitors see if the database is
  down. Changing it later does nothing to products that are in the database already. Each needs two square photos with a see-through background,
  `public/img/products/<id>-400.webp` and `<id>-900.webp`, the photo's author and license, its code on Amazon
  (`asin`, the ten letters and digits after `/dp/` in its address), and where its rating was reported. A product with price 0 and no rating only shows when the shop links to Amazon. The build says what is
  missing. To add products to a shop that is live, write a migration too, like `migrations/0007_more_products.sql`.

Photos must be free to use. Amazon's own photos, descriptions and reviews are not.

## Deploying

`.github/workflows/deploy.yml` runs on every merge to `main`. It builds and checks the site, creates the
database, and deploys to the address in `wrangler.jsonc`. It only adds what is missing, so it is safe to run again.

1. **Get a Cloudflare API token.** The one from the portfolio, the travel site or Fox & Fern works here too, if you
   saved it. To make a new one, open [this link](https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_routes%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22dns%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22zone%22%2C%22type%22%3A%22read%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%2C%7B%22key%22%3A%22d1%22%2C%22type%22%3A%22edit%22%7D%5D&accountId=%2A&zoneId=all&name=Storefront%20deploy).
   It fills in the first six permissions. Add the last four yourself, and choose only `starlight-dogfood.me` under
   Zone Resources.

   | Scope | Permission | Access | Why |
   | --- | --- | --- | --- |
   | Account | Workers Scripts | Edit | Deploy the site |
   | Account | Account Settings | Read | Deploy the site |
   | Zone | Workers Routes | Edit | Connect the address |
   | Zone | DNS | Edit | Add DNS records |
   | Zone | Zone | Read | Find the domain |
   | Account | D1 | Edit | Create and update the database |
   | Account | **Turnstile** | Edit | Create the bot check for sign-up and messages |
   | Account | **Email Sending** | Edit | Send messages to your inbox |
   | Account | **Email Routing Addresses** | Edit | Register your inbox |
   | Zone | **Email Routing Rules** | Edit | Bring answers to your replies back to the shop |

2. **Add it as a secret** named `CLOUDFLARE_API_TOKEN` in [this repository's Actions secrets](https://github.com/christopherfickess/Storefront-Website/settings/secrets/actions).
3. **Run it.** Merging to `main` starts it, or use **Run workflow** on the
   [Deploy page](https://github.com/christopherfickess/Storefront-Website/actions/workflows/deploy.yml).

### Optional extras

The shop works without these. Add the secrets in the same place, then run the workflow again.

| What it turns on | Secret | Where it comes from |
| --- | --- | --- |
| An email to you when someone writes | `CONTACT_TO` | Your inbox. If it is new to Cloudflare, it gets an email with a link to click once |
| PINs, password resets, security alerts and your replies by email | `RESEND_API_KEY` | A [Resend key](https://resend.com/api-keys) with sending access to `mail.starlight-dogfood.me`, the domain the portfolio, the travel site and Fox & Fern use too |
| Stripe's test payment page | `STRIPE_SECRET_KEY` | A [test key](https://dashboard.stripe.com/test/apikeys), which starts with `sk_test_` |

Without `CONTACT_TO`, messages still show on the admin page. Without Resend, visitors can still sign up and sign in, and use a backup code if they forget their password.
Without Stripe an order is saved with no payment step. The workflow tells Stripe where to send payment notices.
A key that takes real money stops the deploy, and the site ignores one too.

## How an order works

1. The bag stays in the visitor's browser until they check out.
2. The Worker works out the price itself from the products in the database, so a changed page can't change what is
   charged. If the owner changed a price in the meantime, the visitor sees the new total before ordering.
3. The order is saved under a long random key. Its page, `/order/?key=...`, can only be opened with that key,
   and doesn't show the email address or street.
4. With test payments on, Stripe's signed notice marks the order as paid.

Orders are deleted after 12 months, and unpaid ones after three days.

Stock counts and discount codes are optional, and set on the admin page. An order takes its products and its use of a code
in one step, so two people can't buy the last one. An order that is never paid gives both back.

## Accounts

Visitors can sign up with a passkey or a password. An account holds saved products and setups, the orders placed while
signed in, and optional details and a photo. In its security settings are passkeys, signed-in devices, an
authenticator app, backup codes, a data download and a delete button.

- Passwords are hashed with scrypt in a Durable Object, because that takes longer than a free Worker may run.
- Session tokens, backup codes, PINs and reset links are stored only as hashes.
- Sign-up has Cloudflare's bot check, Turnstile. The deploy creates it.
- `worker/account/` started on the travel site and is nearly the same on all four sites, so a fix in one belongs in all.

`npm run accounts` tests all of it in a browser with a pretend fingerprint reader.

## Admin page

`/admin/` is for the people who run the shop.

- **Who sees it.** Only admins. Everyone else gets the normal "page not found", and the account page shows an
  **Admin page** button to admins only.
- **Adding or removing an admin.** Create a normal account on the shop first. Then open the
  [Admins workflow](https://github.com/christopherfickess/Storefront-Website/actions/workflows/admins.yml), choose
  **Run workflow**, and type the username. Only people who can change this repository can run it, and nothing on
  the site itself can make an admin. The log is public, so it never shows the username. Admins of the owner's
  other sites aren't admins here.
- **Two steps.** An admin with a password also has to turn on the authenticator app. A passkey is enough by itself.
- **Orders** move from ordered to packed, shipped and delivered. The order's page and the customer's account follow.
- **Products** can be added with a photo, changed, reordered, marked as sold out, hidden or deleted. The browser
  shrinks photos before it sends them, and they are kept in the database.
- **Discounts** are codes for the demo checkout: a percentage or an amount, with an optional smallest order, last day
  and number of orders.
- **How the shop sells** (on Products) switches between the demo checkout and Amazon links (see below).
- **Messages** are what the contact form sent, and can be answered there (see below).
- **Replies** are answers you send often. Pick one under a message, and it starts with the customer's first name.
- **Visitors** has the page views of the last 90 days. They are counted without cookies, and nothing about the
  visitor is kept (`worker/visits.js`).
- **Search** looks through orders, messages, products and saved replies, and downloads orders, messages, customers
  and products as spreadsheets.
- **Activity** lists what admins changed, for 12 months.

`npm run admin` tests all of it in a browser.

## Amazon links

Instead of the demo checkout, the shop can send visitors to Amazon and earn its owner a commission. Switch it on the
admin page, under **Products**, **How the shop sells**. Nothing is lost by switching back.

- **Without an Associates ID** the links work and earn nothing, so the shop can be set up before you apply.
- **With one**, every link carries it, and every page has the sentence Amazon requires.
- **Each product** can have its address on Amazon and your own reason for listing it. Without an address, its button
  searches Amazon for the maker and name. With "Various makers" as the maker, it searches for the name only.
- **No prices or star ratings.** Amazon only allows them through its own service, which needs sales first, so this
  mode leaves them out. If the database is down, visitors see the last build, which is the demo shop.
- **Before you apply**, take the demo notes off the site (the banner and footer in `worker/pages.js`) and read
  [Amazon's rules](https://affiliate-program.amazon.com/help/operating/policies).

The words for this mode are in `content/affiliate.json`, and the code is in `worker/selling.js`.

## Messages

The contact form at `/contact/` keeps each message in the database for 12 months and emails you a copy. Visitors
without an account pass the bot check first.

- **Your reply** goes out through Resend and counts toward its free 100 emails a day.
- **Their answer** goes to `REPLY_ADDRESS` (`wrangler.jsonc`) with a key after a `+` that says which message it is
  about. Cloudflare's Email Routing hands it to `worker/conversation/`, which keeps it under the message and emails
  you that it came. Files aren't kept: the original email is forwarded to `CONTACT_TO`, and so is any answer that
  can't be saved.
- **In their account**, visitors who were signed in when they wrote also see the replies and can answer there, up to
  20 times a day.
- **Setup** is done by the deploy: `tools/setup-cloudflare.mjs` registers your inbox and `tools/setup-replies.mjs`
  sends the reply address to the shop. Email Routing and its **subaddressing** setting have to be on for the domain,
  and they are since the owner's other sites use them. Until replies work, **Reply by email** opens your own mail program.
- `worker/conversation/` is the same on all four sites, except for `site.js`.

## Structure

```
content/            words, prices and products; edit these
public/             the site, published as it is. The build writes the pages, js/catalog.js,
                    sitemap.xml and robots.txt
  _headers          security headers, and how long browsers keep photos and fonts
  js/account/       the account pages
  js/admin/         the admin page
worker/             server code: shop.js (products), pages.js (every page as HTML), orders.js, stripe.js, and
                    index.js with every /api/ address
  messages.js       the contact form
  visits.js         counts page views
  selling.js        the demo checkout or Amazon links
  conversation/     replies to messages, and the answers
  admin/            the admin page's server code, and who may open it
  account/          visitor accounts
migrations/         the database, one file per change
tools/              the build, Cloudflare setup, deploy and checks
wrangler.jsonc      Cloudflare settings: address, database, rate limits
.github/workflows/  deploy.yml deploys main, quality.yml checks pull requests, admins.yml
                    adds and removes admins
docs/               the font's license
```

Photo credits are on the site's `/credits/` page. `/security/` tells visitors how the site is protected. It leaves out exact
limits, the admin page and Cloudflare's rules on purpose, and its text is in `worker/pages.js`.
