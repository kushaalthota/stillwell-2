CREATE TABLE schools (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, timezone TEXT NOT NULL,
  urgent TEXT NOT NULL, questions TEXT NOT NULL, retention_days INTEGER NOT NULL DEFAULT 365
);
CREATE TABLE users (
  id TEXT PRIMARY KEY, school TEXT NOT NULL REFERENCES schools(id), name TEXT NOT NULL,
  contact TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','counselor','parent')),
  status TEXT NOT NULL CHECK(status IN ('active','pending','disabled')),
  password TEXT, verified INTEGER NOT NULL DEFAULT 0, verification TEXT, verification_expires INTEGER,
  UNIQUE(school,contact)
);
CREATE TABLE auth (
  token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  channel TEXT NOT NULL CHECK(channel IN ('web','mobile')), expires INTEGER NOT NULL
);
CREATE TABLE students (
  id TEXT PRIMARY KEY, school TEXT NOT NULL REFERENCES schools(id), name TEXT NOT NULL,
  grade TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE links (
  id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES students(id),
  user_id TEXT NOT NULL REFERENCES users(id), kind TEXT NOT NULL CHECK(kind IN ('counselor','parent')),
  started TEXT NOT NULL, ended TEXT
);
CREATE UNIQUE INDEX one_active_link ON links (student,user_id,kind) WHERE ended IS NULL;
CREATE INDEX links_by_user ON links (user_id,ended);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES students(id), counselor TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL, start TEXT NOT NULL, duration INTEGER NOT NULL, type TEXT NOT NULL, canceled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE categories (id TEXT PRIMARY KEY, school TEXT NOT NULL REFERENCES schools(id), title TEXT NOT NULL, UNIQUE(school,title));
CREATE TABLE templates (
  id TEXT PRIMARY KEY, category TEXT NOT NULL REFERENCES categories(id), title TEXT NOT NULL, criteria TEXT NOT NULL
);
CREATE TABLE goals (
  id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES students(id), category TEXT NOT NULL REFERENCES categories(id),
  title TEXT NOT NULL, criteria TEXT NOT NULL, start TEXT NOT NULL, target TEXT NOT NULL,
  achieved INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE progress (
  id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES students(id), goal TEXT NOT NULL REFERENCES goals(id),
  author TEXT NOT NULL REFERENCES users(id), day TEXT NOT NULL, notes TEXT NOT NULL, summary TEXT NOT NULL
);
CREATE TABLE activities (
  id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES students(id), author TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL, instructions TEXT NOT NULL, due TEXT, created TEXT NOT NULL
);
CREATE TABLE conversations (
  id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES students(id), counselor TEXT NOT NULL REFERENCES users(id),
  UNIQUE(student,counselor)
);
CREATE TABLE messages (
  id TEXT PRIMARY KEY, conversation TEXT NOT NULL REFERENCES conversations(id), author TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL, body TEXT NOT NULL, activity TEXT REFERENCES activities(id), sent TEXT NOT NULL, recipient TEXT REFERENCES users(id)
);
CREATE TABLE attachments (
  id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES students(id), target_type TEXT NOT NULL,
  target_id TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL
);
CREATE INDEX attachments_target ON attachments (target_type,target_id);
CREATE TABLE plans (
  id TEXT PRIMARY KEY, student TEXT NOT NULL REFERENCES students(id), author TEXT NOT NULL REFERENCES users(id),
  version INTEGER NOT NULL, signs TEXT NOT NULL, steps TEXT NOT NULL, avoid TEXT NOT NULL,
  help TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','published')), updated TEXT NOT NULL,
  UNIQUE(student,version)
);
CREATE TABLE notifications (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), student TEXT REFERENCES students(id),
  title TEXT NOT NULL, created TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0, message TEXT REFERENCES messages(id)
);
CREATE TABLE audit (
  id TEXT PRIMARY KEY, school TEXT NOT NULL REFERENCES schools(id), actor TEXT NOT NULL,
  action TEXT NOT NULL, record TEXT, created TEXT NOT NULL
);
CREATE TABLE idempotency (
  actor TEXT NOT NULL, key TEXT NOT NULL, signature TEXT NOT NULL, result TEXT NOT NULL, created TEXT NOT NULL,
  PRIMARY KEY(actor,key)
);
