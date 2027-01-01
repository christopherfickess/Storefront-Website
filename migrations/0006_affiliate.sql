-- Selling through Amazon links instead of the demo checkout (worker/selling.js).

-- What the owner set on the admin page: selling is demo or affiliate, and tag is their Amazon Associates ID.
CREATE TABLE settings (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- asin is Amazon's own code for a product. Empty means the link searches Amazon for its name.
-- why is the owner's own reason for listing it.
ALTER TABLE products ADD COLUMN asin TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN why TEXT NOT NULL DEFAULT '';
