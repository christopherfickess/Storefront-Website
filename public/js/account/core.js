// The base of the account pages: a template that escapes what it is given, and a custom element that draws itself.
import { escapeHtml } from "../html.js";

// Marks a string as already-safe markup so html`` won't escape it.
class SafeHtml {
  constructor(value) {
    this.value = value;
  }
  toString() {
    return this.value;
  }
}

// Interpolated values are escaped, arrays are joined, null, undefined and false
// render nothing, and nested html`` stays as markup.
export function html(strings, ...values) {
  return new SafeHtml(strings.reduce((out, text, index) => out + text + toMarkup(values[index]), ""));
}

function toMarkup(value) {
  if (value == null || value === false) return "";
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(toMarkup).join("");
  return escapeHtml(value);
}

// Subclasses set a tag name, return markup from render(), and wire it up in afterRender().
export class Component extends HTMLElement {
  static define() {
    customElements.define(this.tag, this);
  }

  connectedCallback() {
    this.innerHTML = String(this.render());
    this.afterRender();
  }
}
