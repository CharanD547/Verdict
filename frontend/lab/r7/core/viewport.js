/* Shared handle on the routed content area. */

let node = null;

export function attachViewport(element) {
  node = element;
}

/** The routed content area, shared by every screen module. */
export const viewport = {
  get innerHTML() { return node.innerHTML; },
  set innerHTML(value) { node.innerHTML = value; },
  querySelector: (selector) => node.querySelector(selector),
  querySelectorAll: (selector) => node.querySelectorAll(selector),
  setAttribute: (name, value) => node.setAttribute(name, value),
};
