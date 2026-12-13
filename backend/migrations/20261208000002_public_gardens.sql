ALTER TABLE users
    ADD COLUMN is_public BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN public_slug TEXT UNIQUE;

CREATE INDEX idx_users_public_slug
    ON users (public_slug)
    WHERE is_public = TRUE AND public_slug IS NOT NULL;
