-- which speech-to-text produced the transcript: browser | server | none
ALTER TABLE sessions ADD COLUMN stt TEXT;
