-- Messages from visitors, and the emails that follow (worker/messages.js and worker/conversation/). Times are Unix seconds.

-- What the contact form sent, for the admins to work from. user_id is set when it was sent while signed in.
-- order_number is what the visitor typed, and isn't checked. status is new, answered or closed.
-- reply_key is in the address a visitor's answer goes to, and says which message it is about. It is made with the first reply.
-- waiting is 1 while their latest answer hasn't been dealt with. unread is 1 while they haven't opened our latest reply.
CREATE TABLE messages (
  id INTEGER PRIMARY KEY,
  user_id TEXT REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  order_number TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  reply_key TEXT UNIQUE,
  waiting INTEGER NOT NULL DEFAULT 0,
  unread INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX messages_by_user ON messages (user_id);
CREATE INDEX messages_by_time ON messages (created_at);

-- The sender's own list, which they can clear. received_id is the message above, and is empty once that is deleted.
CREATE TABLE sent_messages (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  order_number TEXT NOT NULL,
  received_id INTEGER REFERENCES messages (id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX sent_messages_by_user ON sent_messages (user_id);
CREATE INDEX sent_messages_by_received ON sent_messages (received_id);

-- sender is only set when an answer came from another address than the message. email_id is the visitor's own
-- Message-ID, to keep the emails together in their inbox. files has the names of attachments.
CREATE TABLE conversation (
  id INTEGER PRIMARY KEY,
  parent_id INTEGER NOT NULL REFERENCES messages (id) ON DELETE CASCADE,
  from_visitor INTEGER NOT NULL,
  sender TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  files TEXT NOT NULL DEFAULT '',
  email_id TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX conversation_by_parent ON conversation (parent_id);
