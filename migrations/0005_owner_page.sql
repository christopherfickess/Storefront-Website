-- More for the admin page: page views (worker/visits.js) and saved replies (worker/admin/replies.js).

-- How often each page was opened on a day (UTC), and which sites visitors came from. Nothing in here is about one person.
-- kind is page or source. name is the page's path, or the other site's host name.
CREATE TABLE visits (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, kind, name)
) WITHOUT ROWID;

-- Answers the admins send often. {name} in the text stands for the customer's first name.
CREATE TABLE saved_replies (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  text TEXT NOT NULL
);
