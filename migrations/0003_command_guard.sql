-- Use unpredictable write tokens to couple a conditional update to its
-- audit row in one D1 batch. Failed versions produce neither event nor mail.
ALTER TABLE tickets ADD COLUMN write_token TEXT;
ALTER TABLE tickets ADD COLUMN create_fingerprint TEXT;
ALTER TABLE members ADD COLUMN write_token TEXT;
