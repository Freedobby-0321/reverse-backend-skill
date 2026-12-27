CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT,
  session_version INTEGER NOT NULL DEFAULT 1, reset_token_hash TEXT, reset_expires_at INTEGER,
  disabled_at INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS workspaces (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'free',
  settings TEXT NOT NULL DEFAULT '{}', deleted_at INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id), user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (workspace_id, user_id)
);
CREATE TABLE IF NOT EXISTS role_overrides (
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id), role TEXT NOT NULL, permission TEXT NOT NULL,
  PRIMARY KEY (workspace_id, role, permission)
);
CREATE TABLE IF NOT EXISTS invitations (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL REFERENCES workspaces(id), email TEXT NOT NULL,
  role TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, invited_by INTEGER NOT NULL, expires_at INTEGER NOT NULL,
  accepted_at INTEGER
);
CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL REFERENCES workspaces(id), name TEXT NOT NULL,
  role TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, created_by INTEGER NOT NULL, revoked_at INTEGER,
  last_used_at INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_providers (
  workspace_id INTEGER PRIMARY KEY REFERENCES workspaces(id), authorize_url TEXT NOT NULL, token_url TEXT NOT NULL,
  client_id TEXT NOT NULL, client_secret TEXT NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL REFERENCES workspaces(id), name TEXT NOT NULL,
  description TEXT, visibility TEXT NOT NULL DEFAULT 'workspace', created_by INTEGER NOT NULL,
  archived_at INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS project_members (
  project_id INTEGER NOT NULL REFERENCES projects(id), user_id INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (project_id, user_id)
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL, project_id INTEGER NOT NULL REFERENCES projects(id),
  title TEXT NOT NULL, body TEXT, status TEXT NOT NULL DEFAULT 'open', priority INTEGER NOT NULL DEFAULT 3,
  assignee_id INTEGER REFERENCES users(id), due_at INTEGER, created_by INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL REFERENCES tasks(id), author_id INTEGER NOT NULL,
  body TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL REFERENCES workspaces(id), title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '', visibility TEXT NOT NULL DEFAULT 'workspace', owner_id INTEGER NOT NULL,
  updated_at INTEGER NOT NULL, deleted_at INTEGER
);
CREATE TABLE IF NOT EXISTS shares (
  id INTEGER PRIMARY KEY, document_id INTEGER NOT NULL REFERENCES documents(id), created_by INTEGER NOT NULL,
  revoked_at INTEGER, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS search_index (
  document_id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
  visibility TEXT NOT NULL, owner_id INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL, task_id INTEGER NOT NULL REFERENCES tasks(id),
  filename TEXT NOT NULL, size INTEGER NOT NULL, uploaded_by INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS views (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL, owner_id INTEGER NOT NULL, name TEXT NOT NULL,
  filters TEXT NOT NULL DEFAULT '[]', sort TEXT NOT NULL DEFAULT 'created', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS exports (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL, requested_by INTEGER NOT NULL, status TEXT NOT NULL,
  content TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS webhooks (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL, url TEXT NOT NULL, events TEXT NOT NULL,
  secret TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id INTEGER PRIMARY KEY, webhook_id INTEGER NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE, event TEXT NOT NULL,
  status INTEGER, response TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL, client_email TEXT NOT NULL, total INTEGER NOT NULL,
  amount_paid INTEGER NOT NULL DEFAULT 0, amount_refunded INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'open',
  provider_ref TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS billing_events (id TEXT PRIMARY KEY, type TEXT NOT NULL, received_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY, workspace_id INTEGER NOT NULL, actor_id INTEGER, type TEXT NOT NULL, subject TEXT,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY, type TEXT NOT NULL, payload TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
  error TEXT, created_at INTEGER NOT NULL
);
