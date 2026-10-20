-- Schema bootstrap for libSQL/Turso development

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL DEFAULT 'User',
  email_verified INTEGER NOT NULL DEFAULT 0,
  first_name TEXT,
  last_name TEXT,
  profile_image_url TEXT,
  example_seeded_at TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  user_id TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  ip_address TEXT,
  user_agent TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user_id ON auth_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_token ON auth_sessions(token);

CREATE TABLE IF NOT EXISTS auth_accounts (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  user_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  access_token TEXT,
  refresh_token TEXT,
  id_token TEXT,
  access_token_expires_at TEXT,
  refresh_token_expires_at TEXT,
  scope TEXT,
  password TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (provider_id, account_id)
);
CREATE INDEX IF NOT EXISTS idx_auth_accounts_user_id ON auth_accounts(user_id);

CREATE TABLE IF NOT EXISTS auth_verifications (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP)
);
CREATE INDEX IF NOT EXISTS idx_auth_verifications_identifier ON auth_verifications(identifier);

CREATE TABLE IF NOT EXISTS addresses (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  street TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT,
  zip_code TEXT,
  country TEXT NOT NULL DEFAULT 'United States',
  is_default INTEGER NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 0,
  show_name_public INTEGER NOT NULL DEFAULT 1,
  show_street_public INTEGER NOT NULL DEFAULT 0,
  show_city_public INTEGER NOT NULL DEFAULT 1,
  show_state_public INTEGER NOT NULL DEFAULT 1,
  show_zip_code_public INTEGER NOT NULL DEFAULT 0,
  show_country_public INTEGER NOT NULL DEFAULT 0,
  floorplan_url TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON addresses(user_id);

CREATE TABLE IF NOT EXISTS address_memberships (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  address_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  scope TEXT NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (address_id) REFERENCES addresses(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (address_id, user_id)
);

CREATE TABLE IF NOT EXISTS address_invitations (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  address_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',
  invited_by TEXT NOT NULL,
  scope TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (address_id) REFERENCES addresses(id) ON DELETE CASCADE,
  FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  address_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  owner_id TEXT NOT NULL,
  floorplan_url TEXT,
  featured_image_url TEXT,
  starting_image_url TEXT,
  is_example INTEGER NOT NULL DEFAULT 0,
  estimated_budget NUMERIC(12,2),
  actual_budget NUMERIC(12,2),
  showcase_copy JSONB,
  use_address_floorplan INTEGER NOT NULL DEFAULT 1,
  is_default INTEGER NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 0,
  auto_publish INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (address_id) REFERENCES addresses(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_projects_address_id ON projects(address_id);
CREATE INDEX IF NOT EXISTS idx_projects_owner_id ON projects(owner_id);

CREATE TABLE IF NOT EXISTS phases (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  progress INTEGER NOT NULL DEFAULT 0,
  featured_photo_url TEXT,
  is_diy INTEGER NOT NULL DEFAULT 0,
  diy_savings REAL NOT NULL DEFAULT 0,
  estimated_cost REAL NOT NULL DEFAULT 0,
  "order" INTEGER NOT NULL DEFAULT 0,
  start_date TEXT,
  end_date TEXT,
  is_public INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_phases_project_id ON phases(project_id);

CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  user_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  business_name TEXT NOT NULL,
  contact_name TEXT,
  email TEXT,
  phone TEXT,
  website TEXT,
  logo_url TEXT,
  description TEXT,
  show_price_public INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  project_id TEXT NOT NULL,
  phase_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  progress INTEGER NOT NULL DEFAULT 0,
  start_date TEXT,
  end_date TEXT,
  is_public INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (phase_id) REFERENCES phases(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_phase_id ON tasks(phase_id);

CREATE TABLE IF NOT EXISTS floorplan_rooms (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  address_id TEXT NOT NULL,
  project_id TEXT,
  name TEXT NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  polygon TEXT,
  color TEXT DEFAULT '#3b82f6',
  phase_id TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (address_id) REFERENCES addresses(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (phase_id) REFERENCES phases(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_floorplan_rooms_project_id ON floorplan_rooms(project_id);
CREATE INDEX IF NOT EXISTS idx_floorplan_rooms_address_id ON floorplan_rooms(address_id);

CREATE TABLE IF NOT EXISTS task_rooms (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  task_id TEXT NOT NULL,
  room_id TEXT NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (room_id) REFERENCES floorplan_rooms(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_photos (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  task_id TEXT NOT NULL,
  photo_url TEXT NOT NULL,
  caption TEXT,
  photo_type TEXT,
  "order" INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_costs (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  task_id TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  description TEXT,
  paid_date TEXT,
  vendor_id TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_task_costs_task_id ON task_costs(task_id);
CREATE INDEX IF NOT EXISTS idx_task_costs_vendor_id ON task_costs(vendor_id);

CREATE TABLE IF NOT EXISTS floorplan_assets (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  address_id TEXT NOT NULL,
  project_id TEXT,
  uploaded_by TEXT,
  label TEXT,
  url TEXT NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (address_id) REFERENCES addresses(id) ON DELETE CASCADE,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_floorplan_assets_address_id ON floorplan_assets(address_id);

CREATE TABLE IF NOT EXISTS asset_metadata (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  address_id TEXT,
  project_id TEXT,
  uploaded_by TEXT,
  original_filename TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE,
  mime_type TEXT,
  size INTEGER NOT NULL,
  asset_type TEXT NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (address_id) REFERENCES addresses(id) ON DELETE SET NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL,
  FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_asset_metadata_project_id ON asset_metadata(project_id);
CREATE INDEX IF NOT EXISTS idx_asset_metadata_address_id ON asset_metadata(address_id);

CREATE TABLE IF NOT EXISTS ideas (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  project_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  image_urls TEXT,
  estimated_cost REAL NOT NULL DEFAULT 0,
  actual_cost REAL DEFAULT 0,
  planned_date TEXT,
  reported_at TEXT,
  created_by_id TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0,
  is_public INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_ideas_project_id ON ideas(project_id);

CREATE TABLE IF NOT EXISTS featured_items (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  idea_id TEXT NOT NULL,
  task_id TEXT,
  source_url TEXT,
  renovote_affiliate INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  description TEXT,
  image_url TEXT,
  retailer_name TEXT,
  observed_price REAL,
  purchased_price REAL,
  currency TEXT NOT NULL DEFAULT 'USD',
  is_public INTEGER NOT NULL DEFAULT 0,
  scraped_at TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (idea_id) REFERENCES ideas(id) ON DELETE CASCADE,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_featured_items_idea_id ON featured_items(idea_id);
CREATE INDEX IF NOT EXISTS idx_featured_items_task_id ON featured_items(task_id);

CREATE TABLE IF NOT EXISTS cost_items (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  phase_id TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  estimated_cost REAL NOT NULL DEFAULT 0,
  actual_cost REAL DEFAULT 0,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (phase_id) REFERENCES phases(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_cost_items_phase_id ON cost_items(phase_id);

CREATE TABLE IF NOT EXISTS project_visibility_settings (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  project_id TEXT NOT NULL UNIQUE,
  default_new_items_public INTEGER NOT NULL DEFAULT 0,
  show_prices_public INTEGER NOT NULL DEFAULT 1,
  show_progress_public INTEGER NOT NULL DEFAULT 1,
  show_dates_public INTEGER NOT NULL DEFAULT 1,
  show_phases_public INTEGER NOT NULL DEFAULT 1,
  show_tasks_public INTEGER NOT NULL DEFAULT 1,
  show_ideas_public INTEGER NOT NULL DEFAULT 1,
  show_vendors_public INTEGER NOT NULL DEFAULT 0,
  show_cost_items_public INTEGER NOT NULL DEFAULT 0,
  show_floorplan_public INTEGER NOT NULL DEFAULT 1,
  show_footer_public INTEGER NOT NULL DEFAULT 1,
  hero_display_mode TEXT NOT NULL DEFAULT 'static',
  footer_contact_email TEXT,
  footer_instagram_url TEXT,
  footer_pinterest_url TEXT,
  show_renovote_credit INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS phase_visibility_overrides (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  phase_id TEXT NOT NULL UNIQUE,
  show_price INTEGER,
  show_progress INTEGER,
  show_dates INTEGER,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (phase_id) REFERENCES phases(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_visibility_overrides (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  task_id TEXT NOT NULL UNIQUE,
  show_price INTEGER,
  show_progress INTEGER,
  show_dates INTEGER,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS idea_visibility_overrides (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  idea_id TEXT NOT NULL UNIQUE,
  show_price INTEGER,
  show_dates INTEGER,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (idea_id) REFERENCES ideas(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS published_versions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  project_id TEXT NOT NULL,
  label TEXT,
  visibility_settings TEXT,
  phase_overrides TEXT,
  task_overrides TEXT,
  idea_overrides TEXT,
  project_snapshot TEXT NOT NULL DEFAULT '{}',
  cost_items TEXT NOT NULL DEFAULT '[]',
  task_costs TEXT NOT NULL DEFAULT '[]',
  featured_items TEXT NOT NULL DEFAULT '[]',
  task_photos TEXT NOT NULL DEFAULT '[]',
  floorplan_rooms TEXT NOT NULL DEFAULT '[]',
  published_by TEXT NOT NULL,
  version_number INTEGER NOT NULL DEFAULT 1,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_published_versions_project_id ON published_versions(project_id);

CREATE TABLE IF NOT EXISTS draft_snapshots (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  snapshot TEXT NOT NULL,
  saved_by TEXT NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (saved_by) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS affiliate_lookups (
  clean_url TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending',
  affiliate_url TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  checked_at TEXT
);

CREATE TABLE IF NOT EXISTS entitlement_reconciliations (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  archived_project_ids TEXT NOT NULL,
  unpublished_project_ids TEXT NOT NULL,
  archived_items TEXT NOT NULL,
  acknowledged_at TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP)
);

CREATE TABLE IF NOT EXISTS project_members (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  project_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  scope TEXT NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE (project_id, user_id)
);

CREATE TABLE IF NOT EXISTS project_invitations (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  project_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending',
  invited_by TEXT NOT NULL,
  scope TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS idea_vendors (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  idea_id TEXT NOT NULL,
  vendor_id TEXT NOT NULL,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (idea_id) REFERENCES ideas(id) ON DELETE CASCADE,
  FOREIGN KEY (vendor_id) REFERENCES vendors(id) ON DELETE CASCADE,
  UNIQUE (idea_id, vendor_id)
);

CREATE TABLE IF NOT EXISTS email_template_overrides (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  template_key TEXT NOT NULL UNIQUE,
  subject TEXT,
  heading TEXT,
  body_text TEXT,
  cta_label TEXT,
  updated_by TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  updated_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

-- API tokens for MCP clients (Claude Code, MCP Inspector). Only a SHA-256 hash of
-- the secret is stored; the secret itself is shown once, when the token is made.
CREATE TABLE IF NOT EXISTS mcp_tokens (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'read_only',
  token_hash TEXT NOT NULL UNIQUE,
  token_prefix TEXT NOT NULL,
  expires_at TEXT,
  last_used_at TEXT,
  revoked_at TEXT,
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_mcp_tokens_user ON mcp_tokens(user_id);

-- What an MCP client changed: one row per write.
CREATE TABLE IF NOT EXISTS mcp_audit_log (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  token_id TEXT,
  user_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'token',
  created_at TEXT DEFAULT (CURRENT_TIMESTAMP),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_mcp_audit_user ON mcp_audit_log(user_id, created_at);

-- Ids of signed help-chat requests that made a change, so a replay inside the request's short life is refused.
CREATE TABLE IF NOT EXISTS mcp_delegation_jtis (
  jti TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);
