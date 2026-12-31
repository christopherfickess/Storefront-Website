// What an order costs and what may be in it. The pages and the Worker (worker/orders.js) both use this,
// so the price a visitor sees is the price the Worker works out for itself. All amounts are in cents.
import { products, shop } from "./catalog.js";

export const findProduct = (id) => products.find((product) => product.id === id);
export const dollars = (cents) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

// A line of an order from anything a browser sent or stored, or null if it can't be bought.
export function readLine(value) {
  const product = findProduct(value?.id), quantity = value?.quantity;
  if (!product || !Number.isInteger(quantity) || quantity < 1 || quantity > shop.maxOfOneProduct) return null;
  return { id: product.id, quantity };
}

export const priceOfLine = ({ id, quantity }) => findProduct(id).price * quantity;

export function totals(lines) {
  const items = lines.reduce((sum, line) => sum + priceOfLine(line), 0);
  const delivery = items === 0 || items >= shop.delivery.freeFrom ? 0 : shop.delivery.price;
  return { items, delivery, total: items + delivery };
}
