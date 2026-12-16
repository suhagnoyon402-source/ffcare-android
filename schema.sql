PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admins (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_sessions (
 token_hash TEXT PRIMARY KEY, admin_id TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS support_requests (
 request_id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
 player_name TEXT NOT NULL, uid TEXT NOT NULL, region TEXT NOT NULL, category TEXT NOT NULL,
 registered_email TEXT NOT NULL DEFAULT '', contact_email TEXT NOT NULL, description TEXT NOT NULL,
 additional_info TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Pending',
 admin_response TEXT NOT NULL DEFAULT '', internal_notes TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, response_deadline TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_requests_status ON support_requests(status);
CREATE INDEX IF NOT EXISTS idx_requests_uid ON support_requests(uid);
CREATE INDEX IF NOT EXISTS idx_requests_created ON support_requests(created_at);
CREATE TABLE IF NOT EXISTS request_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT, request_id TEXT NOT NULL REFERENCES support_requests(request_id) ON DELETE CASCADE,
 previous_status TEXT NOT NULL, new_status TEXT NOT NULL, changed_by TEXT NOT NULL, timestamp TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tracking_codes (
 request_id TEXT PRIMARY KEY REFERENCES support_requests(request_id) ON DELETE CASCADE,
 code_hash TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS track_sessions (
 token_hash TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES support_requests(request_id) ON DELETE CASCADE,
 expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS request_sequences (
 day TEXT PRIMARY KEY, sequence INTEGER NOT NULL
);
