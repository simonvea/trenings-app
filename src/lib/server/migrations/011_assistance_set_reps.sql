-- Reps of each assistance set, so the next session can show "7 · 6 · 5". assistance_work keeps
-- its set count and total; rows logged before this migration have no sets here.
CREATE TABLE assistance_sets (
  assistance_work_id INTEGER NOT NULL,
  set_number INTEGER NOT NULL,
  reps INTEGER NOT NULL CHECK (reps > 0),
  PRIMARY KEY (assistance_work_id, set_number),
  FOREIGN KEY (assistance_work_id) REFERENCES assistance_work(id)
);
