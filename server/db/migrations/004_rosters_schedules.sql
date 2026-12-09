-- Official team rosters and game results, read from each program's athletics site. One row per program per season;
-- the players / games themselves live in the data jsonb (they are only ever read whole, with the program page).
CREATE TABLE program_rosters (
  id text PRIMARY KEY,
  program_id text NOT NULL REFERENCES college_programs(id) ON DELETE CASCADE,
  season integer NOT NULL,
  verification_status text,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX program_rosters_program_idx ON program_rosters(program_id);

CREATE TABLE program_schedules (
  id text PRIMARY KEY,
  program_id text NOT NULL REFERENCES college_programs(id) ON DELETE CASCADE,
  season integer NOT NULL,
  verification_status text,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX program_schedules_program_idx ON program_schedules(program_id);
