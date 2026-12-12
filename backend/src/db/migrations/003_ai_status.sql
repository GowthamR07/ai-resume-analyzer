-- 003_ai_status.sql: record how the AI part of each analysis ended, so failures are explicit and retryable.
ALTER TABLE analyses
  ADD COLUMN ai_error_code TEXT CHECK (ai_error_code IS NULL OR char_length(ai_error_code) <= 40),
  ADD COLUMN ai_model      TEXT CHECK (ai_model IS NULL OR char_length(ai_model) <= 100),
  ADD COLUMN ai_attempts   SMALLINT CHECK (ai_attempts IS NULL OR ai_attempts >= 0),
  -- A stored AI result and a stored AI error are mutually exclusive.
  ADD CONSTRAINT analyses_ai_result_xor_error CHECK (ai_result IS NULL OR ai_error IS NULL);
