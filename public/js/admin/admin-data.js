// Works things out from what the admin page loaded. Nothing here touches the page, so the tests can run it.

const fold = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
// Whether every word that was typed is somewhere in the texts.
export function matches(typed, texts) {
  const all = fold(texts.filter(Boolean).join(" "));
  return fold(typed).split(/\s+/).filter(Boolean).every((word) => all.includes(word));
}

// {name} in a saved reply becomes the customer's first name.
export const fillReply = (text, name) => text.replaceAll("{name}", () => name.trim().split(/\s+/)[0] || "there");

// Everyone who ordered or wrote, by email address, the latest first. Orders that weren't paid don't count.
export function customersOf({ orders, messages }) {
  const customers = new Map();
  const add = ({ email, name, account, createdAt }) => {
    const key = email.toLowerCase();
    const known = customers.get(key) ?? { email: key, name, account: "", orders: 0, spent: 0, messages: 0, latest: 0 };
    if (createdAt > known.latest) Object.assign(known, { name, latest: createdAt });
    known.account ||= account ?? "";
    customers.set(key, known);
    return known;
  };
  for (const order of orders.filter(({ payment }) => payment !== "waiting")) {
    const customer = add(order);
    customer.orders += 1;
    customer.spent += order.total;
  }
  for (const message of messages) add(message).messages += 1;
  return [...customers.values()].sort((one, other) => other.latest - one.latest);
}

// A spreadsheet file. A cell that starts like a formula gets a ' in front, because visitors write some of these texts.
export function spreadsheet(columns, rows) {
  const cell = (value) => {
    const text = String(value ?? "");
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
  };
  return `\ufeff${[Object.values(columns), ...rows.map((row) => Object.keys(columns).map((name) => row[name]))].map((cells) => cells.map(cell).join(",")).join("\r\n")}\r\n`;
}
