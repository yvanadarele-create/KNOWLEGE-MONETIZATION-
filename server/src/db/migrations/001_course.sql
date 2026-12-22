-- The course platform: people, sessions, lessons, access and submitted work.
--
-- One database login is enough to run this (a free host gives you one). The
-- protection comes from a second role, km_app, that the server switches to
-- for every learner request (SET LOCAL ROLE km_app). km_app:
--
--   * cannot touch people, passwords or sessions at all;
--   * can read lessons, and lesson content only where row security allows:
--     published, and free or covered by the asker's own live entitlement;
--   * can never create, change or remove an entitlement, so a browser can
--     never unlock paid content, whatever it sends;
--   * can only add submissions, its own, never change or delete them.
--
-- Account, sign-in and admin work run as the owner, in code that never takes
-- a learner's input as SQL.
--
-- Limit, stated plainly: because the server logs in as the owner and only
-- switches role, SQL that could run arbitrary statements could RESET ROLE.
-- This protects against a handler asking for the wrong rows, not against SQL
-- injection; injection is prevented by passing every value as a parameter.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

/* ---------------------------------------------------- the restricted role -- */

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'km_app') THEN
    CREATE ROLE km_app NOLOGIN NOINHERIT;
  END IF;
END
$$;

-- The login that runs the server must be able to switch to km_app. On
-- PostgreSQL 16+ a role's creator may not hold SET on it by default.
DO $$
BEGIN
  BEGIN
    EXECUTE format('GRANT km_app TO %I WITH SET TRUE, INHERIT FALSE', current_user);
  EXCEPTION WHEN syntax_error OR feature_not_supported THEN
    EXECUTE format('GRANT km_app TO %I', current_user);
  END;
END
$$;

GRANT USAGE ON SCHEMA public TO km_app;

CREATE OR REPLACE FUNCTION km_current_user() RETURNS uuid
  LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('km.user_id', true), '')::uuid $$;
GRANT EXECUTE ON FUNCTION km_current_user() TO km_app;

/* ------------------------------------------------- people and sessions -- */

CREATE TABLE users (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email          text        NOT NULL CHECK (email ~ '^[^@\s]+@[^@\s]+$'),
  full_name      text,
  password_hash  text        NOT NULL,
  password_salt  text        NOT NULL,
  locale         text        NOT NULL DEFAULT 'fr' CHECK (locale IN ('fr', 'en')),
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE sessions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Only the SHA-256 of the token is stored; the token lives in the cookie.
  token_hash  text        NOT NULL UNIQUE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

-- What was done, by whom, and why: grants, revocations, sign-ups. Append-only
-- in practice; km_app has no access.
CREATE TABLE audit_events (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor       text        NOT NULL,
  action      text        NOT NULL,
  target_type text,
  target_id   text,
  reason      text,
  metadata    jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

/* --------------------------------------------------------------- lessons -- */

-- Catalogue metadata, the same for everyone. km_app may read it only.
CREATE TABLE lessons (
  id                text        NOT NULL CHECK (id ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  locale            text        NOT NULL CHECK (locale IN ('fr', 'en')),
  series            text        NOT NULL,
  stage             text        NOT NULL,
  position          int         NOT NULL CHECK (position > 0),
  access            text        NOT NULL CHECK (access IN ('free', 'paid')),
  product           text        NOT NULL,
  status            text        NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft', 'review', 'published', 'archived')),
  title             text        NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  central_question  text        NOT NULL,
  objective         text        NOT NULL,
  duration_label    text,
  -- Null until a video is hosted; the lesson page says so.
  video_url         text        CHECK (video_url IS NULL OR video_url ~ '^https://'),
  current_version   int         NOT NULL DEFAULT 1 CHECK (current_version > 0),
  published_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, locale),
  UNIQUE (series, locale, position),
  CHECK (status <> 'published' OR published_at IS NOT NULL)
);

-- Versioned: an edit adds a version, so earlier work still points at the
-- text the learner actually read.
CREATE TABLE lesson_contents (
  lesson_id   text        NOT NULL,
  locale      text        NOT NULL,
  version     int         NOT NULL CHECK (version > 0),
  body_md     text        NOT NULL,
  assignment  jsonb       NOT NULL CHECK (jsonb_typeof(assignment) = 'object'),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lesson_id, locale, version),
  FOREIGN KEY (lesson_id, locale) REFERENCES lessons (id, locale) ON DELETE CASCADE
);

/* ---------------------------------------------------------- entitlements -- */

CREATE TABLE entitlements (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product     text        NOT NULL,
  -- payment: a server-verified payment confirmation (later).
  -- admin_grant: an administrator, by name, with a reason, through the CLI.
  source      text        NOT NULL CHECK (source IN ('payment', 'admin_grant')),
  reference   text        NOT NULL CHECK (length(btrim(reference)) > 0),
  granted_by  text        NOT NULL CHECK (length(btrim(granted_by)) > 0),
  granted_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz,
  revoked_reason text,
  CHECK (revoked_at IS NULL OR length(btrim(coalesce(revoked_reason, ''))) > 0)
);
CREATE UNIQUE INDEX entitlements_live_key ON entitlements (user_id, product) WHERE revoked_at IS NULL;

/* ----------------------------------------------------------- submissions -- */

CREATE TABLE submissions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid        NOT NULL DEFAULT km_current_user() REFERENCES users(id) ON DELETE CASCADE,
  lesson_id        text        NOT NULL,
  locale           text        NOT NULL,
  content_version  int         NOT NULL,
  revision         int         NOT NULL CHECK (revision > 0),
  answers          jsonb       NOT NULL CHECK (jsonb_typeof(answers) = 'object'),
  -- Decided by the server from the assignment's checks, never by the client.
  meets_criteria   boolean     NOT NULL,
  criteria_report  jsonb       NOT NULL CHECK (jsonb_typeof(criteria_report) = 'array'),
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, lesson_id, locale, revision),
  FOREIGN KEY (lesson_id, locale, content_version) REFERENCES lesson_contents (lesson_id, locale, version)
);
CREATE INDEX submissions_user_idx ON submissions (user_id, lesson_id, locale);

/* ----------------------------------------------------------- row security -- */
-- FORCED, so the rules bind the owner too: the admin commands have to say
-- whose row they are writing.

ALTER TABLE entitlements ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_entitlements ON entitlements
  USING (user_id = km_current_user())
  WITH CHECK (user_id = km_current_user());
ALTER TABLE entitlements FORCE ROW LEVEL SECURITY;

ALTER TABLE lesson_contents ENABLE ROW LEVEL SECURITY;
CREATE POLICY readable_content ON lesson_contents FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM lessons l
     WHERE l.id = lesson_contents.lesson_id
       AND l.locale = lesson_contents.locale
       AND l.status = 'published'
       AND (l.access = 'free' OR EXISTS (
             SELECT 1 FROM entitlements e
              WHERE e.user_id = km_current_user()
                AND e.product = l.product
                AND e.revoked_at IS NULL))));
-- Written only by the import command, which sets km.content_author.
CREATE POLICY author_writes_content ON lesson_contents
  USING (current_setting('km.content_author', true) = 'on')
  WITH CHECK (current_setting('km.content_author', true) = 'on');
ALTER TABLE lesson_contents FORCE ROW LEVEL SECURITY;

ALTER TABLE submissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_submissions_read ON submissions FOR SELECT
  USING (user_id = km_current_user());
CREATE POLICY own_submissions_add ON submissions FOR INSERT
  WITH CHECK (
    user_id = km_current_user()
    AND EXISTS (SELECT 1 FROM lesson_contents c
                 WHERE c.lesson_id = submissions.lesson_id
                   AND c.locale = submissions.locale
                   AND c.version = submissions.content_version));
ALTER TABLE submissions FORCE ROW LEVEL SECURITY;

/* ---------------------------------------------------------------- grants -- */

GRANT SELECT ON lessons, lesson_contents, entitlements TO km_app;
GRANT SELECT, INSERT ON submissions TO km_app;
-- Nothing on users, sessions or audit_events.

COMMENT ON TABLE entitlements IS
  'Access to a paid product. Never created by the application: payment confirmation or audited admin grant only.';
COMMENT ON TABLE submissions IS
  'Learners'' exercise work. Append-only: every save is a new revision.';
