// What an order costs and what may be in it, for a given list of products. The pages (pricing.js) and the Worker
// (worker/orders.js) both use this, so the price a visitor sees is the price the Worker works out for itself.
// All amounts are in cents.
export const dollars = (cents) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

export function pricesFor({ shop, products }) {
  const findProduct = (id) => products.find((product) => product.id === id);

  // A line of an order from anything a browser sent or stored, or null if it can't be bought.
  function readLine(value) {
    const product = findProduct(value?.id), quantity = value?.quantity;
    if (!product || product.soldOut || !Number.isInteger(quantity) || quantity < 1 || quantity > shop.maxOfOneProduct) return null;
    return { id: product.id, quantity };
  }

  const priceOfLine = ({ id, quantity }) => findProduct(id).price * quantity;

  function totals(lines) {
    const items = lines.reduce((sum, line) => sum + priceOfLine(line), 0);
    const delivery = items === 0 || items >= shop.delivery.freeFrom ? 0 : shop.delivery.price;
    return { items, delivery, total: items + delivery };
  }

  return { findProduct, readLine, priceOfLine, totals };
}
