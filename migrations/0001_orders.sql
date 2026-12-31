-- Demo orders (worker/orders.js). Times are Unix seconds and amounts are cents.
-- order_key is the secret in the address of an order's page.
-- lines is a JSON list of { id, name, quantity, price }, as they were when the order was placed. price is for the whole line.
-- status is ordered, packed, shipped or delivered.
-- payment is none (payments are off), waiting or paid.
CREATE TABLE orders (
  id INTEGER PRIMARY KEY,
  order_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'ordered',
  payment TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  street TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  zip TEXT NOT NULL,
  lines TEXT NOT NULL,
  items INTEGER NOT NULL,
  delivery INTEGER NOT NULL,
  total INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX orders_by_time ON orders (created_at);
