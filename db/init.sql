-- Initial schema for Hope Day Care.
-- The postgres image runs this once, when the data volume is first created.
-- Every statement is idempotent, so the file can also be replayed against an
-- existing database with:
--   docker compose exec -T db psql -U hope -d hope_daycare < db/init.sql

CREATE TABLE IF NOT EXISTS users (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone                VARCHAR(20)  NOT NULL UNIQUE,
  email                VARCHAR(255) UNIQUE,
  password_hash        TEXT         NOT NULL,
  portal_role          VARCHAR(16)  NOT NULL CHECK (portal_role IN ('parent', 'staff')),
  first_name           VARCHAR(100) NOT NULL,
  surname              VARCHAR(100) NOT NULL,
  job_title            VARCHAR(100),
  avatar_url           TEXT,
  is_active            BOOLEAN      NOT NULL DEFAULT true,
  must_change_password BOOLEAN      NOT NULL DEFAULT false,
  last_login_at        TIMESTAMPTZ,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Profile fields for the parent portal. Added after the first release.
ALTER TABLE users ADD COLUMN IF NOT EXISTS address         TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS emergency_name  VARCHAR(200);
ALTER TABLE users ADD COLUMN IF NOT EXISTS emergency_phone VARCHAR(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS job_title       VARCHAR(100);

CREATE INDEX IF NOT EXISTS users_portal_role_idx ON users (portal_role);
CREATE INDEX IF NOT EXISTS users_created_at_idx ON users (created_at DESC);

-- Keep updated_at current on every row update.
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS users_set_updated_at ON users;
CREATE TRIGGER users_set_updated_at
BEFORE UPDATE ON users
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

-- Single-row fee configuration used by the staff dashboard and the seed script.
CREATE TABLE IF NOT EXISTS fee_settings (
  id           INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  base_fee     NUMERIC(10, 2) NOT NULL DEFAULT 2500.00 CHECK (base_fee >= 0),
  discount_pct NUMERIC(5, 2)  NOT NULL DEFAULT 10.00
                 CHECK (discount_pct >= 0 AND discount_pct <= 100),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO fee_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS fee_settings_set_updated_at ON fee_settings;
CREATE TRIGGER fee_settings_set_updated_at
BEFORE UPDATE ON fee_settings
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

-- Children enrolled (or applying) at the centre.
CREATE TABLE IF NOT EXISTS children (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name  VARCHAR(100) NOT NULL,
  surname     VARCHAR(100) NOT NULL,
  dob         DATE         NOT NULL,
  sex         VARCHAR(8)   NOT NULL CHECK (sex IN ('male', 'female')),
  allergies   TEXT,
  status      VARCHAR(16)  NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'enrolled', 'withdrawn')),
  enrolled_on DATE,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Makes seeding and duplicate checks natural; a child is the same person when
-- name and date of birth match.
CREATE UNIQUE INDEX IF NOT EXISTS children_identity_idx
  ON children (lower(first_name), lower(surname), dob);
CREATE INDEX IF NOT EXISTS children_status_idx ON children (status);

DROP TRIGGER IF EXISTS children_set_updated_at ON children;
CREATE TRIGGER children_set_updated_at
BEFORE UPDATE ON children
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

-- Links a parent account to a child. A child can have more than one guardian.
CREATE TABLE IF NOT EXISTS child_guardians (
  child_id   UUID NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  relation   VARCHAR(20) NOT NULL DEFAULT 'guardian'
               CHECK (relation IN ('guardian', 'mother', 'father', 'grandparent', 'other')),
  is_primary BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (child_id, user_id)
);

CREATE INDEX IF NOT EXISTS child_guardians_user_idx ON child_guardians (user_id);

-- One row per child per day.
CREATE TABLE IF NOT EXISTS attendance (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id        UUID NOT NULL REFERENCES children (id) ON DELETE CASCADE,
  attendance_date DATE NOT NULL,
  present         BOOLEAN NOT NULL DEFAULT false,
  checked_in_at   TIME,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (child_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS attendance_date_idx ON attendance (attendance_date);

-- One bill per parent per month. `billing_month` is always the first of the month.
CREATE TABLE IF NOT EXISTS payments (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  billing_month DATE NOT NULL CHECK (EXTRACT(DAY FROM billing_month) = 1),
  amount        NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
  status        VARCHAR(8) NOT NULL DEFAULT 'unpaid'
                  CHECK (status IN ('paid', 'unpaid')),
  method        VARCHAR(32),
  due_on        DATE NOT NULL,
  paid_on       DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (parent_id, billing_month)
);

CREATE INDEX IF NOT EXISTS payments_month_idx ON payments (billing_month);
CREATE INDEX IF NOT EXISTS payments_status_idx ON payments (status);

DROP TRIGGER IF EXISTS payments_set_updated_at ON payments;
CREATE TRIGGER payments_set_updated_at
BEFORE UPDATE ON payments
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();
