-- A chat message can carry one file (kept in the private R2 bucket CHAT_FILES).
ALTER TABLE messages ADD COLUMN att_key TEXT;
ALTER TABLE messages ADD COLUMN att_name TEXT;
ALTER TABLE messages ADD COLUMN att_type TEXT;
ALTER TABLE messages ADD COLUMN att_size INTEGER;
