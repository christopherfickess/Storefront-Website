// Setups: a goal like "home lab", and the parts that go with it (content/setups.json). A visitor ticks products, and
// the page's address holds the choice, so a link shares it.
import goals from "../content/setups.json" with { type: "json" };

export const SETUP_PATHS = ["/setups/", ...goals.map(({ id }) => `/setups/${id}/`)];

// The goals with the products that are on the list now. One with a single part left is no setup.
export function setupsFrom(products) {
  const find = (id) => products.find((product) => product.id === id);
  return goals
    .map((goal) => ({ ...goal, parts: goal.parts.map((part) => ({ ...part, products: part.products.map(find).filter(Boolean) })).filter(({ products: found }) => found.length) }))
    .filter(({ parts }) => parts.length > 1);
}

export const findGoal = (id) => goals.find((goal) => goal.id === id);

// The chosen products that belong to the goal and pass the check, once each and in the goal's order.
export function partsOf(goal, chosen, isOnSale) {
  const wanted = new Set(Array.isArray(chosen) ? chosen : []);
  return [...new Set(goal.parts.flatMap(({ products }) => products))].filter((id) => wanted.has(id) && isOnSale(id));
}
