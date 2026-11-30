-- Full feedback of each session (scores, coach comments, audience chat) so the user can reopen it later.
ALTER TABLE sessions ADD COLUMN review TEXT;

-- Wrong admin PIN attempts, for the login lockout.
CREATE TABLE IF NOT EXISTS admin_login_fail (ts INTEGER NOT NULL, ip TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS admin_login_fail_ts ON admin_login_fail (ts);
