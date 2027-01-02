// The price rules for the products on sale now. The Worker writes catalog.js from the database (worker/shop.js).
import { products, shop } from "./catalog.js";
import { pricesFor } from "./price-rules.js";

export { dollars } from "./price-rules.js";
export const { findProduct, mostOf, readLine, priceOfLine, totals } = pricesFor({ shop, products });
