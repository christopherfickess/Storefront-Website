// Tests for the search (public/js/find.js) on the shop's own products. Run: npm test
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { find, isNear } from "../../public/js/find.js";
import { fullListScript } from "../../worker/full-list.js";
import { shopWith } from "../../worker/selling.js";

const products = JSON.parse(readFileSync("content/products.json", "utf8")).map((product) => ({ state: "selling", ...product }));
const read = (way) => import(`data:text/javascript,${encodeURIComponent(fullListScript({ shop: shopWith({ way, tag: "" }), products }))}`);
const { products: list, pages } = await read("affiliate");
const first = (text) => find(list, text)[0]?.id;

test("search: the words people use find the right product first", () => {
  const expected = { nas: "synology-ds223j", "raspberry pi 5": "raspberry-pi-5", RAM: "kingston-fury-impact-ddr5", "wi-fi router": "tp-link-archer-ax10", wifi: "tp-link-archer-ax10", keychron: "keychron-k8", yubi: "yubikey-5-nfc", "samsung portable": "samsung-t7-shield", ups: "apc-back-ups", keybaord: "keychron-k8", tl: "tp-link-tl-sg1005d", "power bank": "anker-521-power-bank", ps5: "dualsense" };
  for (const [text, id] of Object.entries(expected)) assert.equal(first(text), id, text);
  for (const text of ["", " - ", "zzzz", "nas dualsense"]) assert.deepEqual(find(list, text), [], text);
  assert.equal(find(pages, "lab")[0].path, "/setups/home-lab/");
});

test("search: one wrong letter is near, two aren't", () => {
  for (const typed of ["moue", "mousse", "muose", "mause"]) assert.ok(isNear(typed, "mouse"), typed);
  for (const typed of ["mo", "meuze", "house2"]) assert.ok(!isNear(typed, "mouse"), typed);
});

test("search: the list has prices only when the shop sells", async () => {
  assert.ok(list.every((product) => !("price" in product)));
  assert.ok((await read("demo")).products.every(({ price }) => price > 0));
});
