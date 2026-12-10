CREATE TABLE score_folders (
  id varchar(36) PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id varchar(36) NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  UNIQUE(owner_id, name)
);
--> statement-breakpoint
ALTER TABLE scores ADD COLUMN folder_name text;
--> statement-breakpoint
CREATE TABLE score_strokes (
  id varchar(36) PRIMARY KEY,
  score_id varchar(36) NOT NULL REFERENCES scores(id) ON DELETE CASCADE,
  page_key text NOT NULL,
  tool text NOT NULL CHECK (tool IN ('marker','highlighter')),
  points jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX score_strokes_page_idx ON score_strokes(score_id, page_key);
--> statement-breakpoint
ALTER TABLE score_folders ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE score_strokes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON score_folders, score_strokes FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON score_folders, score_strokes TO service_role;
--> statement-breakpoint
CREATE POLICY score_folders_backend ON score_folders TO service_role USING (true) WITH CHECK (true);
--> statement-breakpoint
CREATE POLICY score_strokes_backend ON score_strokes TO service_role USING (true) WITH CHECK (true);
