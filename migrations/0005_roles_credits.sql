-- Roles (admin / creator / seller), prepaid credits (1 credit = 1 minute) and Stripe payments
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'seller';
ALTER TABLE users ADD COLUMN credits INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN recommended INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN note TEXT;
ALTER TABLE users ADD COLUMN trial_given INTEGER NOT NULL DEFAULT 0;

-- every change to a user's credits, with the reason
CREATE TABLE IF NOT EXISTS credit_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,        -- trial | purchase | session | refund | admin
  ref TEXT,                    -- session id or Stripe checkout session id
  balance_after INTEGER
);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON credit_ledger(user_id, ts);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,         -- Stripe checkout session id
  user_id TEXT NOT NULL,
  credits INTEGER NOT NULL,
  amount_thb INTEGER NOT NULL,
  status TEXT NOT NULL,        -- open | paid | expired
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  livemode INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id, created_at);

-- per-session credits and results for the dashboards
ALTER TABLE sessions ADD COLUMN reserved INTEGER;
ALTER TABLE sessions ADD COLUMN refunded INTEGER;
ALTER TABLE sessions ADD COLUMN items INTEGER;
ALTER TABLE sessions ADD COLUMN sales_thb INTEGER;
ALTER TABLE sessions ADD COLUMN missions_done INTEGER;
ALTER TABLE sessions ADD COLUMN missions_total INTEGER;
ALTER TABLE sessions ADD COLUMN advice TEXT;
