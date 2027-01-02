// Tests for tools/lib/check-content.mjs: a typo in content/ must stop the build. Run: npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkContent } from "../lib/check-content.mjs";

const publicFolder = new URL("../../public/", import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(`../../content/${name}.json`, import.meta.url), "utf8"));
const problemsAfter = (change) => {
  const content = { shop: read("shop"), products: read("products"), affiliate: read("affiliate"), setups: read("setups"), searchWords: read("search-words"), goesWith: read("goes-with"), kinds: read("kinds"), guides: read("guides") };
  change(content);
  return checkContent(content, publicFolder);
};

test("content: the shop's own content has no problems", () => assert.deepEqual(problemsAfter(() => {}), []));

test("content: mistakes are found", () => {
  const mistakes = {
    "a price as text": ({ products }) => { products[0].price = "79.99"; },
    "a missing photo": ({ products }) => { products[0].id = "no-such-photo"; },
    "the same product twice": ({ products }) => { products.push(products[0]); },
    "a hero that isn't sold": ({ shop }) => { shop.hero = "gold"; },
    "no source for the rating": ({ products }) => { delete products[0].rating.link; },
    "a price next to Amazon links": ({ affiliate }) => { affiliate.lead = "From $29."; },
    "a rating under 4.5": ({ products }) => { products[0].rating.stars = 4.2; },
    "a price without a rating": ({ products }) => { products[0].rating.stars = 0; },
    "a setup with a product that doesn't exist": ({ setups }) => { setups[0].parts[0].products.push("gold"); },
    "search words for a product that doesn't exist": ({ searchWords }) => { searchWords.gold = "shiny"; },
    "a product that goes with one that doesn't exist": ({ goesWith }) => { goesWith.airtag = ["gold"]; },
    "a product of two kinds": ({ kinds }) => { kinds.Memory.push("airtag"); kinds["Wi-Fi"].push("airtag"); },
    "a product that goes with itself": ({ goesWith }) => { goesWith.airtag = ["airtag"]; },
    "a guide with a link to a product that doesn't exist": ({ guides }) => { guides[0].sections[0].text[0] = "See [gold](gold)."; },
    "a guide that suggests a setup that doesn't exist": ({ guides }) => { guides[0].setup = "gold"; },
    "a price in a guide": ({ guides }) => { guides[0].description = "Under $50."; },
    "a product twice in one setup": ({ setups }) => { setups[0].parts[1].products.push(setups[0].parts[0].products[0]); },
    "a rating without a price": ({ products }) => { products[0].price = 0; },
  };
  for (const [name, change] of Object.entries(mistakes)) assert.notEqual(problemsAfter(change).length, 0, name);
});
