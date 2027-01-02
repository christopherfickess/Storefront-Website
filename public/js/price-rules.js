// What an order costs and what may be in it, for a given list of products. The pages (pricing.js) and the Worker
// (worker/orders.js) both use this, so the price a visitor sees is the price the Worker works out for itself.
// All amounts are in cents.
export const dollars = (cents) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

// What a discount takes off products that cost this much. Something is always left to pay, because Stripe can't take nothing.
const LEAST_TO_PAY = 100;
export function takenOff(discount, items) {
  if (!discount || items < discount.least) return 0;
  return Math.max(0, Math.min(discount.percent ? Math.round((items * discount.percent) / 100) : discount.amount, items - LEAST_TO_PAY));
}

export function pricesFor({ shop, products }) {
  const findProduct = (id) => products.find((product) => product.id === id);

  // The most of one product that an order can have. left is only there when few are.
  const mostOf = (id) => Math.min(shop.maxOfOneProduct, findProduct(id)?.left ?? Infinity);

  // A line of an order from anything a browser sent or stored, or null if it can't be bought.
  function readLine(value) {
    const product = findProduct(value?.id), quantity = value?.quantity;
    if (!product || product.soldOut || !Number.isInteger(quantity) || quantity < 1 || quantity > shop.maxOfOneProduct) return null;
    return { id: product.id, quantity };
  }

  const priceOfLine = ({ id, quantity }) => findProduct(id).price * quantity;

  function totals(lines, discount) {
    const items = lines.reduce((sum, line) => sum + priceOfLine(line), 0);
    const delivery = items === 0 || items >= shop.delivery.freeFrom ? 0 : shop.delivery.price;
    const off = takenOff(discount, items);
    return { items, ...(off && { discount: off }), delivery, total: items - off + delivery };
  }

  return { findProduct, mostOf, readLine, priceOfLine, totals };
}
