-- =====================================================================
-- AirGuard — PostgreSQL schema
-- Target: PostgreSQL 14+ (uses gen_random_uuid(), built in since PG13)
-- Run once on an empty database (docker-entrypoint or `npm run db:migrate`).
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS citext;   -- case-insensitive email column

-- ---------------------------------------------------------------------
-- Enumerated types: keep allowed values in the database, not only in code
-- ---------------------------------------------------------------------
CREATE TYPE data_mode           AS ENUM ('live', 'demo');
CREATE TYPE theme_pref          AS ENUM ('system', 'light', 'dark');
CREATE TYPE gender_type         AS ENUM ('male', 'female', 'other', 'prefer_not_to_say');
CREATE TYPE smoking_status      AS ENUM ('never', 'former', 'current');
CREATE TYPE activity_level      AS ENUM ('sedentary', 'light', 'moderate', 'active');
CREATE TYPE occupation_exposure AS ENUM ('indoor', 'mixed', 'outdoor', 'industrial');
-- Indian National AQI (CPCB) categories
CREATE TYPE aqi_category        AS ENUM ('good', 'satisfactory', 'moderate', 'poor', 'very_poor', 'severe');
CREATE TYPE risk_category       AS ENUM ('low', 'moderate', 'high', 'very_high');
CREATE TYPE alert_type          AS ENUM ('aqi_threshold_100', 'aqi_threshold_200', 'aqi_custom_threshold',
                                         'pm25_spike', 'rapid_deterioration', 'high_risk_estimate');
CREATE TYPE alert_severity      AS ENUM ('info', 'warning', 'critical');

-- ---------------------------------------------------------------------
-- Users & settings
-- ---------------------------------------------------------------------
CREATE TABLE users (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email          CITEXT NOT NULL UNIQUE,
    password_hash  TEXT   NOT NULL,                 -- bcrypt hash, never plaintext
    display_name   VARCHAR(60),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_login_at  TIMESTAMPTZ
);

CREATE TABLE locations (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(100) NOT NULL,
    state       VARCHAR(100),
    country     VARCHAR(100) NOT NULL DEFAULT 'India',
    latitude    NUMERIC(8,5) NOT NULL CHECK (latitude  BETWEEN -90  AND 90),
    longitude   NUMERIC(8,5) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    timezone    VARCHAR(64)  NOT NULL DEFAULT 'Asia/Kolkata',
    is_tracked  BOOLEAN      NOT NULL DEFAULT TRUE,  -- scheduler fetches tracked locations
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    UNIQUE (latitude, longitude)
);

CREATE TABLE user_settings (
    user_id              UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    data_mode            data_mode  NOT NULL DEFAULT 'demo',
    default_location_id  INT REFERENCES locations(id) ON DELETE SET NULL,
    theme                theme_pref NOT NULL DEFAULT 'system',
    aqi_alert_threshold  SMALLINT   NOT NULL DEFAULT 200 CHECK (aqi_alert_threshold BETWEEN 50 AND 500),
    alerts_enabled       BOOLEAN    NOT NULL DEFAULT TRUE,
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Stable, slowly-changing health information only. Current symptoms are
-- stored per prediction (they change day to day). Age instead of DOB to
-- minimise sensitive data.
CREATE TABLE health_profiles (
    user_id                   UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    age                       SMALLINT NOT NULL CHECK (age BETWEEN 10 AND 100),
    gender                    gender_type         NOT NULL,
    smoking_status            smoking_status      NOT NULL,
    activity_level            activity_level      NOT NULL,
    occupation_exposure       occupation_exposure NOT NULL,
    outdoor_hours_per_day     NUMERIC(3,1) NOT NULL CHECK (outdoor_hours_per_day BETWEEN 0 AND 24),
    has_asthma                BOOLEAN NOT NULL DEFAULT FALSE,
    has_copd                  BOOLEAN NOT NULL DEFAULT FALSE,
    has_allergies             BOOLEAN NOT NULL DEFAULT FALSE,
    prior_respiratory_issues  BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Air-quality + weather readings (one row per location/source/timestamp)
-- Units: pm25, pm10, no2, so2, o3 in µg/m³; co in mg/m³ (CPCB convention)
-- ---------------------------------------------------------------------
CREATE TABLE aq_readings (
    id                  BIGSERIAL PRIMARY KEY,
    location_id         INT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
    source              data_mode   NOT NULL,          -- live vs demo are NEVER mixed
    provider            VARCHAR(40) NOT NULL,          -- 'open-meteo', 'openweather', 'simulator'
    observed_at         TIMESTAMPTZ NOT NULL,          -- timestamp the data refers to
    fetched_at          TIMESTAMPTZ NOT NULL DEFAULT now(), -- when we fetched/generated it
    pm25                NUMERIC(8,2),
    pm10                NUMERIC(8,2),
    co                  NUMERIC(8,3),
    no2                 NUMERIC(8,2),
    so2                 NUMERIC(8,2),
    o3                  NUMERIC(8,2),
    temperature_c       NUMERIC(5,2),
    humidity_pct        NUMERIC(5,2) CHECK (humidity_pct BETWEEN 0 AND 100),
    wind_speed_ms       NUMERIC(5,2) CHECK (wind_speed_ms >= 0),
    pressure_hpa        NUMERIC(6,1),
    aqi                 SMALLINT CHECK (aqi BETWEEN 0 AND 500),
    aqi_category        aqi_category,
    dominant_pollutant  VARCHAR(8),
    UNIQUE (location_id, source, observed_at)
);
CREATE INDEX idx_aq_readings_loc_src_time ON aq_readings (location_id, source, observed_at DESC);

-- ---------------------------------------------------------------------
-- ML model registry (filled by the backend from the ML service's metadata)
-- ---------------------------------------------------------------------
CREATE TABLE ml_models (
    version       VARCHAR(40) PRIMARY KEY,
    algorithm     VARCHAR(80) NOT NULL,
    dataset_name  VARCHAR(120) NOT NULL,
    metrics       JSONB NOT NULL,
    trained_at    TIMESTAMPTZ NOT NULL,
    is_active     BOOLEAN NOT NULL DEFAULT FALSE
);

-- ---------------------------------------------------------------------
-- Predictions: snapshot exactly what the model saw (reproducibility/audit)
-- ---------------------------------------------------------------------
CREATE TABLE predictions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    location_id       INT  REFERENCES locations(id) ON DELETE SET NULL,
    reading_id        BIGINT REFERENCES aq_readings(id) ON DELETE SET NULL,
    data_source       data_mode NOT NULL,
    symptoms          JSONB NOT NULL,
    profile_snapshot  JSONB NOT NULL,
    features          JSONB NOT NULL,
    risk_score        NUMERIC(5,2) NOT NULL CHECK (risk_score BETWEEN 0 AND 100),
    risk_category     risk_category NOT NULL,
    probabilities     JSONB NOT NULL,
    top_factors       JSONB NOT NULL,
    model_version     VARCHAR(40) NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_predictions_user_time ON predictions (user_id, created_at DESC);

-- ---------------------------------------------------------------------
-- Alerts (dedupe_key prevents the same alert every scheduler tick)
-- ---------------------------------------------------------------------
CREATE TABLE alerts (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    location_id  INT REFERENCES locations(id) ON DELETE SET NULL,
    type         alert_type     NOT NULL,
    severity     alert_severity NOT NULL,
    title        VARCHAR(120)   NOT NULL,
    message      TEXT           NOT NULL,
    metadata     JSONB          NOT NULL DEFAULT '{}'::jsonb,
    is_read      BOOLEAN        NOT NULL DEFAULT FALSE,
    dedupe_key   VARCHAR(160)   NOT NULL,
    created_at   TIMESTAMPTZ    NOT NULL DEFAULT now(),
    UNIQUE (user_id, dedupe_key)
);
CREATE INDEX idx_alerts_user_unread ON alerts (user_id, is_read, created_at DESC);

-- ---------------------------------------------------------------------
-- Historical daily summary (used by History/Analytics pages)
-- ---------------------------------------------------------------------
CREATE VIEW daily_aq_summary AS
SELECT
    r.location_id,
    r.source,
    (r.observed_at AT TIME ZONE l.timezone)::date AS day,
    ROUND(AVG(r.aqi))::int                         AS avg_aqi,
    MAX(r.aqi)                                     AS max_aqi,
    MIN(r.aqi)                                     AS min_aqi,
    ROUND(AVG(r.pm25), 2)                          AS avg_pm25,
    ROUND(AVG(r.pm10), 2)                          AS avg_pm10,
    ROUND(AVG(r.no2), 2)                           AS avg_no2,
    ROUND(AVG(r.so2), 2)                           AS avg_so2,
    ROUND(AVG(r.co), 3)                            AS avg_co,
    ROUND(AVG(r.o3), 2)                            AS avg_o3,
    ROUND(AVG(r.temperature_c), 1)                 AS avg_temperature_c,
    ROUND(AVG(r.humidity_pct), 1)                  AS avg_humidity_pct,
    ROUND(AVG(r.wind_speed_ms), 2)                 AS avg_wind_speed_ms,
    COUNT(*)                                       AS reading_count
FROM aq_readings r
JOIN locations l ON l.id = r.location_id
GROUP BY r.location_id, r.source, (r.observed_at AT TIME ZONE l.timezone)::date;
