-- 001_initial_schema.sql
-- Lumina AI Resume Analyzer: persistent storage schema (PostgreSQL 13+).
--
-- Design notes (useful for interviews):
--  * UUID primary keys (gen_random_uuid is built in from PG 13) so ids are not guessable/enumerable.
--  * Every user-owned table carries user_id. Child tables use COMPOSITE foreign keys
--    (child_id, user_id) -> parent(id, user_id), so the database itself guarantees a
--    resume version can never belong to a different user than its resume.
--  * ON DELETE CASCADE from users downwards: deleting an account removes all its data.
--  * Analyses keep a snapshot of the JD text and the algorithm_version used, so an old
--    result stays explainable even after the scoring algorithm or the saved JD changes.

CREATE TABLE users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email          TEXT        NOT NULL CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 254),
  name           TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  password_hash  TEXT        NOT NULL,
  -- NULL = keep data until the user deletes it; otherwise data older than N days is purged.
  retention_days INTEGER     CHECK (retention_days IS NULL OR retention_days BETWEEN 1 AND 3650),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_email_uq UNIQUE (email)
);

CREATE TABLE resumes (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT resumes_id_user_uq UNIQUE (id, user_id)   -- target for composite FKs
);
CREATE INDEX resumes_user_updated_idx ON resumes (user_id, updated_at DESC);

CREATE TABLE resume_versions (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resume_id        UUID        NOT NULL,
  user_id          UUID        NOT NULL,
  version_number   INTEGER     NOT NULL CHECK (version_number > 0),
  original_filename TEXT       NOT NULL,
  file_size        INTEGER     NOT NULL CHECK (file_size >= 0),
  content_hash     CHAR(64)    NOT NULL,                 -- sha256 of extracted text, used to skip duplicate versions
  word_count       INTEGER     NOT NULL CHECK (word_count >= 0),
  extracted_text   TEXT        NOT NULL,
  file_data        BYTEA,                                -- original PDF, NULL if the user chose not to store it
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT resume_versions_resume_fk FOREIGN KEY (resume_id, user_id)
    REFERENCES resumes (id, user_id) ON DELETE CASCADE,
  CONSTRAINT resume_versions_user_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT resume_versions_number_uq UNIQUE (resume_id, version_number),
  CONSTRAINT resume_versions_id_user_uq UNIQUE (id, user_id)
);
CREATE INDEX resume_versions_user_created_idx ON resume_versions (user_id, created_at DESC);
CREATE INDEX resume_versions_resume_hash_idx  ON resume_versions (resume_id, content_hash);

CREATE TABLE job_descriptions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT        NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  company    TEXT        CHECK (company IS NULL OR char_length(company) <= 120),
  content    TEXT        NOT NULL CHECK (char_length(content) BETWEEN 30 AND 5000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT job_descriptions_id_user_uq UNIQUE (id, user_id)
);
CREATE INDEX job_descriptions_user_updated_idx ON job_descriptions (user_id, updated_at DESC);

CREATE TABLE analyses (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  resume_version_id   UUID        NOT NULL,
  job_description_id  UUID        REFERENCES job_descriptions(id) ON DELETE SET NULL,
  jd_snapshot         TEXT,                               -- exact JD text scored against (NULL = generic mode)
  algorithm_version   TEXT        NOT NULL,               -- ATS scoring algorithm version, for the audit trail
  total_score         NUMERIC(4,1) NOT NULL CHECK (total_score BETWEEN 0 AND 100),
  ats_result          JSONB       NOT NULL,               -- full explainable breakdown
  skill_gap           JSONB,                              -- essential / preferred / optional tiers (JD mode only)
  ai_result           JSONB,                              -- Gemini output, NULL if AI was unavailable
  ai_error            TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT analyses_version_fk FOREIGN KEY (resume_version_id, user_id)
    REFERENCES resume_versions (id, user_id) ON DELETE CASCADE
);
CREATE INDEX analyses_user_created_idx     ON analyses (user_id, created_at DESC);
CREATE INDEX analyses_version_created_idx  ON analyses (resume_version_id, created_at DESC);
CREATE INDEX analyses_jd_idx               ON analyses (job_description_id) WHERE job_description_id IS NOT NULL;

-- Append-only audit trail: who did what, when, under which algorithm version.
-- Stores ids and counts only, never resume content, so it survives resume deletion safely.
CREATE TABLE audit_events (
  id                BIGSERIAL PRIMARY KEY,
  user_id           UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type        TEXT        NOT NULL,
  entity_type       TEXT,
  entity_id         UUID,
  algorithm_version TEXT,
  metadata          JSONB       NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_user_created_idx ON audit_events (user_id, created_at DESC);
