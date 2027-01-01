CREATE TABLE organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
) STRICT;

CREATE TABLE members (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id),
  subject TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','agent','customer')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1,
  UNIQUE (org_id,id),
  UNIQUE (org_id,email)
) STRICT;

CREATE TABLE login_flows (
  state_hash TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  verifier TEXT NOT NULL,
  subject TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE authorization_codes (
  code_hash TEXT PRIMARY KEY,
  state_hash TEXT NOT NULL UNIQUE,
  subject TEXT NOT NULL,
  challenge TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE TABLE sessions (
  sid_hash TEXT PRIMARY KEY,
  member_id TEXT NOT NULL REFERENCES members(id),
  csrf TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX sessions_member ON sessions(member_id);

CREATE TABLE tickets (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id),
  ticket_no INTEGER NOT NULL,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 3 AND 140),
  description TEXT NOT NULL CHECK(length(description) BETWEEN 3 AND 8000),
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','working','resolved','closed')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high','urgent')),
  requester_id TEXT NOT NULL,
  assignee_id TEXT,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version>0),
  client_key TEXT NOT NULL,
  UNIQUE (org_id,id),
  UNIQUE (org_id,ticket_no),
  UNIQUE (org_id,created_by,client_key),
  FOREIGN KEY (org_id,requester_id) REFERENCES members(org_id,id),
  FOREIGN KEY (org_id,assignee_id) REFERENCES members(org_id,id),
  FOREIGN KEY (org_id,created_by) REFERENCES members(org_id,id)
) STRICT;
CREATE INDEX inbox_open ON tickets(org_id,status,updated_at DESC);
CREATE INDEX inbox_person ON tickets(org_id,requester_id,updated_at DESC);
CREATE INDEX inbox_agent ON tickets(org_id,assignee_id,updated_at DESC);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  ticket_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 8000),
  internal INTEGER NOT NULL CHECK(internal IN (0,1)),
  created_at INTEGER NOT NULL,
  client_key TEXT NOT NULL,
  UNIQUE(org_id,ticket_id,author_id,client_key),
  FOREIGN KEY(org_id,ticket_id) REFERENCES tickets(org_id,id),
  FOREIGN KEY(org_id,author_id) REFERENCES members(org_id,id)
) STRICT;
CREATE INDEX ticket_messages ON messages(org_id,ticket_id,created_at);

CREATE TABLE attachments (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  ticket_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  object_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 1048576),
  created_at INTEGER NOT NULL,
  FOREIGN KEY(org_id,ticket_id) REFERENCES tickets(org_id,id),
  FOREIGN KEY(org_id,author_id) REFERENCES members(org_id,id)
) STRICT;
CREATE INDEX ticket_files ON attachments(org_id,ticket_id,created_at);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  ticket_id TEXT,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (org_id,id),
  FOREIGN KEY(org_id,ticket_id) REFERENCES tickets(org_id,id),
  FOREIGN KEY(org_id,actor_id) REFERENCES members(org_id,id)
) STRICT;
CREATE INDEX recent_events ON audit_events(org_id,created_at DESC);

CREATE TABLE outbox (
  event_id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','queued','delivered','failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY(org_id,event_id) REFERENCES audit_events(org_id,id),
  FOREIGN KEY(org_id,recipient_id) REFERENCES members(org_id,id)
) STRICT;
CREATE INDEX outbox_recovery ON outbox(state,updated_at);
CREATE INDEX outbox_admin ON outbox(org_id,updated_at DESC);
CREATE TABLE mail_sink (
  event_id TEXT PRIMARY KEY REFERENCES outbox(event_id),
  org_id TEXT NOT NULL,
  recipient_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  delivered_at INTEGER NOT NULL,
  FOREIGN KEY(org_id,event_id) REFERENCES audit_events(org_id,id),
  FOREIGN KEY(org_id,recipient_id) REFERENCES members(org_id,id)
) STRICT;
CREATE INDEX mail_owner ON mail_sink(org_id,recipient_id,delivered_at DESC);

CREATE TABLE templates (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id),
  label TEXT NOT NULL,
  body TEXT NOT NULL
) STRICT;
