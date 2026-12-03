-- Rate-limit counters shared by all server instances (needed on serverless hosting,
-- where each instance has its own memory). Safe to run repeatedly.
CREATE TABLE IF NOT EXISTS rate_limits (
    key       VARCHAR(200) PRIMARY KEY,   -- "<limiter>:<client ip>"
    hits      INT          NOT NULL,
    reset_at  TIMESTAMPTZ  NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits (reset_at);
