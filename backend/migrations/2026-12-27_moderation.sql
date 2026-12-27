-- Moderation: posts/replies gain status + approval_mode
ALTER TABLE posts ADD COLUMN status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE posts ADD COLUMN approval_mode TEXT;
ALTER TABLE replies ADD COLUMN status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE replies ADD COLUMN approval_mode TEXT;
