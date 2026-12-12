-- 002_user_profile.sql: profile fields that the Profile screen edits (previously session-only).
ALTER TABLE users
  ADD COLUMN title       TEXT CHECK (title IS NULL OR char_length(title) <= 80),
  ADD COLUMN location    TEXT CHECK (location IS NULL OR char_length(location) <= 80),
  ADD COLUMN preferences TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(preferences) <= 20);
