CREATE TABLE map_locations (
  id varchar(36) PRIMARY KEY DEFAULT gen_random_uuid(),
  class_id varchar(36) NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  musician_id text NOT NULL, label text NOT NULL,
  x double precision NOT NULL CONSTRAINT map_locations_x_check CHECK (x BETWEEN 0 AND 100),
  y double precision NOT NULL CONSTRAINT map_locations_y_check CHECK (y BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE UNIQUE INDEX map_locations_class_person ON map_locations(class_id, musician_id);
--> statement-breakpoint
ALTER TABLE map_locations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON map_locations FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON map_locations TO service_role;
--> statement-breakpoint
CREATE POLICY map_locations_service ON map_locations FOR ALL TO service_role USING (true) WITH CHECK (true);
