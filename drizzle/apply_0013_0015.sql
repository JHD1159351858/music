-- 一次性应用 0013 / 0014 / 0015（Supabase SQL Editor 可直接粘贴执行）
-- 全部为新增操作，且都可重复执行（IF NOT EXISTS / DROP POLICY IF EXISTS）。

-- ===== 0013_score_library =====
CREATE TABLE IF NOT EXISTS score_folders (
  id varchar(36) PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id varchar(36) NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  UNIQUE(owner_id, name)
);

ALTER TABLE scores ADD COLUMN IF NOT EXISTS folder_name text;

CREATE TABLE IF NOT EXISTS score_strokes (
  id varchar(36) PRIMARY KEY,
  score_id varchar(36) NOT NULL REFERENCES scores(id) ON DELETE CASCADE,
  page_key text NOT NULL,
  tool text NOT NULL CHECK (tool IN ('marker','highlighter')),
  points jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS score_strokes_page_idx ON score_strokes(score_id, page_key);

ALTER TABLE score_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE score_strokes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON score_folders, score_strokes FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON score_folders, score_strokes TO service_role;

DROP POLICY IF EXISTS score_folders_backend ON score_folders;
CREATE POLICY score_folders_backend ON score_folders TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS score_strokes_backend ON score_strokes;
CREATE POLICY score_strokes_backend ON score_strokes TO service_role USING (true) WITH CHECK (true);

-- ===== 0014_learning_activity =====
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS ranking_class_id varchar(36) REFERENCES classes(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS student_visits (
  id varchar(36) PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id varchar(36) NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CONSTRAINT student_visits_kind_check CHECK(kind IN ('assistant', 'map')),
  visit_key varchar(36) NOT NULL,
  visit_date date NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS student_visits_event_unique ON student_visits(user_id,kind,visit_key);
CREATE INDEX IF NOT EXISTS student_visits_date_idx ON student_visits(visit_date);

ALTER TABLE student_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON student_visits FROM PUBLIC, anon, authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON student_visits TO service_role;

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS free_choice boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS practice_minutes integer CHECK(practice_minutes > 0);

ALTER TABLE practice_records ADD COLUMN IF NOT EXISTS task_id varchar(36) REFERENCES tasks(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS practice_task_student_idx ON practice_records(task_id,user_id);

DROP POLICY IF EXISTS student_visits_read ON student_visits;
CREATE POLICY student_visits_read ON student_visits FOR SELECT TO service_role USING(true);
DROP POLICY IF EXISTS student_visits_insert ON student_visits;
CREATE POLICY student_visits_insert ON student_visits FOR INSERT TO service_role WITH CHECK(true);
DROP POLICY IF EXISTS student_visits_update ON student_visits;
CREATE POLICY student_visits_update ON student_visits FOR UPDATE TO service_role USING(true) WITH CHECK(true);
DROP POLICY IF EXISTS student_visits_delete ON student_visits;
CREATE POLICY student_visits_delete ON student_visits FOR DELETE TO service_role USING(true);

-- ===== 0015_map_locations =====
CREATE TABLE IF NOT EXISTS map_locations (
  id varchar(36) PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id varchar(36) NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  musician_id text NOT NULL,
  label text NOT NULL,
  x double precision NOT NULL CONSTRAINT map_locations_x_check CHECK (x BETWEEN 0 AND 100),
  y double precision NOT NULL CONSTRAINT map_locations_y_check CHECK (y BETWEEN 0 AND 100)
);

CREATE UNIQUE INDEX IF NOT EXISTS map_locations_class_person ON map_locations(class_id, musician_id);

ALTER TABLE map_locations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON map_locations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON map_locations TO service_role;

DROP POLICY IF EXISTS map_locations_service ON map_locations;
CREATE POLICY map_locations_service ON map_locations FOR ALL TO service_role USING (true) WITH CHECK (true);
