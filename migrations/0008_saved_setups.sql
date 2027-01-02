-- Setups that people saved in their account (worker/setups.js). parts is the ids of the products, with commas between.
CREATE TABLE saved_setups (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  goal TEXT NOT NULL,
  parts TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, goal, parts)
);
