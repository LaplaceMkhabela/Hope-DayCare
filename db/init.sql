-- Initial schema for Hope Day Care.
-- The postgres image runs this once, when the data volume is first created.
-- Because this changes the previous users table shape, an existing dev database
-- must be recreated (docker compose down -v) or migrated manually.

CREATE TABLE IF NOT EXISTS users (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone                VARCHAR(20)  NOT NULL UNIQUE,
  email                VARCHAR(255) UNIQUE,
  password_hash        TEXT         NOT NULL,
  portal_role          VARCHAR(16)  NOT NULL CHECK (portal_role IN ('parent', 'staff')),
  first_name           VARCHAR(100) NOT NULL,
  surname              VARCHAR(100) NOT NULL,
  avatar_url           TEXT,
  is_active            BOOLEAN      NOT NULL DEFAULT true,
  must_change_password BOOLEAN      NOT NULL DEFAULT false,
  last_login_at        TIMESTAMPTZ,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now()
);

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
