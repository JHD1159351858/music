ALTER TABLE profiles ADD COLUMN ranking_class_id varchar(36) REFERENCES classes(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE TABLE student_visits (
  id varchar(36) PRIMARY KEY DEFAULT gen_random_uuid(), user_id varchar(36) NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CONSTRAINT student_visits_kind_check CHECK(kind IN ('assistant', 'map')),
  visit_key varchar(36) NOT NULL, visit_date date NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX student_visits_event_unique ON student_visits(user_id,kind,visit_key);
--> statement-breakpoint
CREATE INDEX student_visits_date_idx ON student_visits(visit_date);
--> statement-breakpoint
ALTER TABLE student_visits ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON student_visits FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE,DELETE ON student_visits TO service_role;
--> statement-breakpoint
ALTER TABLE tasks ADD COLUMN free_choice boolean NOT NULL DEFAULT false, ADD COLUMN practice_minutes integer CHECK(practice_minutes > 0);
--> statement-breakpoint
ALTER TABLE practice_records ADD COLUMN task_id varchar(36) REFERENCES tasks(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX practice_task_student_idx ON practice_records(task_id,user_id);
--> statement-breakpoint
CREATE POLICY student_visits_read ON student_visits FOR SELECT TO service_role USING(true);
--> statement-breakpoint
CREATE POLICY student_visits_insert ON student_visits FOR INSERT TO service_role WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY student_visits_update ON student_visits FOR UPDATE TO service_role USING(true) WITH CHECK(true);
--> statement-breakpoint
CREATE POLICY student_visits_delete ON student_visits FOR DELETE TO service_role USING(true);
