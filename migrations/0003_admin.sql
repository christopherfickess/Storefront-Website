-- The products and the admin page (worker/shop.js and worker/admin/). Times are Unix seconds and amounts are cents.

-- What the shop sells. The Worker fills this from content/products.json when it is empty. From then on it is the
-- real list, and the admin page changes it.
-- position is the place on the list. state is selling, sold-out or hidden.
-- details is a JSON list of { name, value }. photo is { alt, by, page, license } and, for an uploaded one, path.
-- rating is { stars, count, source, link, date }.
CREATE TABLE products (
  id TEXT PRIMARY KEY,
  position INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'selling',
  name TEXT NOT NULL,
  maker TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL,
  description TEXT NOT NULL,
  details TEXT NOT NULL,
  photo TEXT NOT NULL,
  rating TEXT NOT NULL
);

-- Photos uploaded on the admin page, in the two sizes the pages use. Ones that no product uses are deleted after a day.
CREATE TABLE product_photos (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  small BLOB NOT NULL,
  large BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

-- Who may open the admin page. Rows only come from .github/workflows/admins.yml, never from the site.
CREATE TABLE admins (
  user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  since INTEGER NOT NULL
);

-- What admins did, for the activity list. It holds no names: who and what are looked up when it is shown.
CREATE TABLE admin_activity (
  id INTEGER PRIMARY KEY,
  user_id TEXT REFERENCES users (id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  subject TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
