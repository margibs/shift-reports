-- Branch Shift Reports: initial schema (D1 / SQLite)
-- Money is INTEGER centavos. Meter readings and liters are INTEGER hundredths (x100).
-- The report body is stored as JSON as decimal strings (exact); the Worker recomputes
-- totals with src/shared/calc.ts on every save and stores them in the totals columns.

-- ---------- Better Auth tables (core + username plugin) ----------
CREATE TABLE "user" (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  emailVerified INTEGER NOT NULL DEFAULT 0,
  image TEXT,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL,
  username TEXT UNIQUE,
  displayUsername TEXT,
  -- app columns
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'accounting', 'staff')),
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE "session" (
  id TEXT PRIMARY KEY,
  expiresAt DATE NOT NULL,
  token TEXT NOT NULL UNIQUE,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL,
  ipAddress TEXT,
  userAgent TEXT,
  userId TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE
);
CREATE INDEX session_userId_idx ON "session"(userId);

CREATE TABLE "account" (
  id TEXT PRIMARY KEY,
  accountId TEXT NOT NULL,
  providerId TEXT NOT NULL,
  userId TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  accessToken TEXT,
  refreshToken TEXT,
  idToken TEXT,
  accessTokenExpiresAt DATE,
  refreshTokenExpiresAt DATE,
  scope TEXT,
  password TEXT,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL
);
CREATE INDEX account_userId_idx ON "account"(userId);

CREATE TABLE "verification" (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expiresAt DATE NOT NULL,
  createdAt DATE NOT NULL,
  updatedAt DATE NOT NULL
);
CREATE INDEX verification_identifier_idx ON "verification"(identifier);

-- ---------- Configuration ----------
CREATE TABLE branches (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  shifts_per_day INTEGER NOT NULL DEFAULT 2 CHECK (shifts_per_day IN (1, 2)),
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE branch_fuels (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  fuel_name TEXT NOT NULL,
  pump_count INTEGER NOT NULL DEFAULT 6 CHECK (pump_count BETWEEN 1 AND 20),
  default_price TEXT NOT NULL DEFAULT '0.00',
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (branch_id, fuel_name)
);

CREATE TABLE user_branches (
  user_id TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, branch_id)
);

CREATE TABLE expense_categories (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- ---------- Shift reports ----------
CREATE TABLE shift_reports (
  id INTEGER PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id),
  report_date TEXT NOT NULL,              -- YYYY-MM-DD, Asia/Manila
  shift_no INTEGER NOT NULL CHECK (shift_no IN (1, 2)),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'returned', 'checked')),
  return_comment TEXT,
  body TEXT NOT NULL,                     -- JSON ReportBody (decimal strings)
  version INTEGER NOT NULL DEFAULT 1,     -- optimistic lock
  carried_from_report_id INTEGER,
  -- totals, written by the Worker from calc.ts (centavos; liters x100)
  total_liters INTEGER NOT NULL DEFAULT 0,
  gross INTEGER NOT NULL DEFAULT 0,
  deductions INTEGER NOT NULL DEFAULT 0,
  expected_cash INTEGER NOT NULL DEFAULT 0,
  actual_cash INTEGER NOT NULL DEFAULT 0,
  short_over INTEGER NOT NULL DEFAULT 0,
  collections INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES "user"(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_by TEXT REFERENCES "user"(id),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  submitted_by TEXT REFERENCES "user"(id),
  submitted_at TEXT,
  checked_by TEXT REFERENCES "user"(id),
  checked_at TEXT,
  UNIQUE (branch_id, report_date, shift_no)
);
CREATE INDEX shift_reports_date_idx ON shift_reports(report_date);
CREATE INDEX shift_reports_status_idx ON shift_reports(status);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY,
  report_id INTEGER NOT NULL REFERENCES shift_reports(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES "user"(id),
  action TEXT NOT NULL,                   -- create | edit | submit | check | return | uncheck
  detail TEXT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX audit_log_report_idx ON audit_log(report_id);
