-- Stock counts and discount codes (worker/orders.js, worker/discounts.js). Amounts are cents and times are Unix seconds.

-- How many are left. Empty means nobody counts them. An order that would take more than there are breaks the check, and then
-- nothing of the order is saved.
ALTER TABLE products ADD COLUMN stock INTEGER CHECK (stock IS NULL OR stock >= 0);

-- A code takes off a percentage or an amount, and the other one is 0. least is what the products have to add up to.
-- ends_at and most, the number of orders it is good for, can be empty.
CREATE TABLE discounts (
  code TEXT PRIMARY KEY,
  percent INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  least INTEGER NOT NULL,
  ends_at INTEGER,
  most INTEGER,
  used INTEGER NOT NULL DEFAULT 0,
  paused INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  CHECK (most IS NULL OR used <= most)
);

ALTER TABLE orders ADD COLUMN code TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN discount INTEGER NOT NULL DEFAULT 0;
