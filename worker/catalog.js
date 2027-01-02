import { isListed } from "./selling.js";

// The short list of products that the visitor's browser and the order code work with, made from the full one.
// It counts in cents, so sums are exact.
export const cents = (amount) => Math.round(amount * 100);

// Photos of the first products are files in public/. The ones uploaded on the admin page are in the database.
export const photoPath = ({ id, photo }) => photo.path || `/img/products/${id}`;

// stock is null when nobody counts it.
export const isSoldOut = ({ state, stock }) => state === "sold-out" || stock === 0;

export function catalogOf({ shop, products }) {
  const { affiliate, delivery, maxOfOneProduct, name } = shop;
  const listed = products.filter((product) => isListed(product, shop));
  if (affiliate) return { shop: { name, affiliate }, products: listed.map((product) => ({ id: product.id, name: product.name, photo: photoPath(product) })) };
  return {
    shop: { name, maxOfOneProduct, delivery: { price: cents(delivery.price), freeFrom: cents(delivery.freeFrom) } },
    products: listed.map((product) => ({ id: product.id, name: product.name, price: cents(product.price), photo: photoPath(product), ...(isSoldOut(product) && { soldOut: true }), ...(product.stock > 0 && product.stock < maxOfOneProduct && { left: product.stock }) })),
  };
}

export const catalogScript = (catalog) =>
  `// Written from the list of products (worker/catalog.js). Amounts are in cents.\n${Object.entries(catalog).map(([key, value]) => `export const ${key} = ${JSON.stringify(value, null, 2)};\n`).join("")}`;
