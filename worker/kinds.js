// Products of one kind can be compared, like mice with mice. A category is too wide for that: a mouse and a speaker are both in "Home and desk".
import kinds from "../content/kinds.json" with { type: "json" };

const nameOf = (product) => Object.keys(kinds).find((name) => kinds[name].includes(product.id));

// The others on the list that it can be compared with.
export const similarTo = (product, listed) => listed.filter((other) => other !== product && nameOf(product) && nameOf(other) === nameOf(product));

// Empty when there is nothing to compare it with.
export const kindOf = (product, listed) => (similarTo(product, listed).length ? nameOf(product) : "");
