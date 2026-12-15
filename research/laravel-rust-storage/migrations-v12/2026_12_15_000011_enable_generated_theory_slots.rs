use laravel::db::Transaction;

// Forward-only copy/swap in one migration transaction; foreign keys stay enabled.
// Existing custom slot, section and audit IDs/columns are preserved verbatim.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
    for sql in [
        "CREATE TABLE timing_slots_v12 (term TEXT NOT NULL REFERENCES timing_profiles(term), id TEXT NOT NULL, theory INTEGER NOT NULL CHECK(theory BETWEEN 0 AND 20), practical INTEGER NOT NULL CHECK(practical BETWEEN 0 AND 20), start_minute INTEGER NOT NULL CHECK(start_minute BETWEEN 0 AND 1439), end_minute INTEGER NOT NULL CHECK(end_minute BETWEEN 0 AND 1439), break_start INTEGER, break_end INTEGER, CHECK(practical>0 OR theory>=4 OR (theory BETWEEN 1 AND 3 AND practical=0 AND break_start IS NULL AND break_end IS NULL AND id GLOB 'T[123]_[0-9][0-9][0-9][0-9]')), CHECK(start_minute<end_minute), CHECK((break_start IS NULL AND break_end IS NULL) OR (break_start IS NOT NULL AND break_end IS NOT NULL AND start_minute<break_start AND break_start<break_end AND break_end<end_minute)), PRIMARY KEY(term,id)) STRICT",
        "CREATE TABLE draft_sections_v12 (term TEXT NOT NULL, id TEXT NOT NULL, course TEXT NOT NULL, instructor TEXT NOT NULL, day TEXT NOT NULL CHECK(day IN ('Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday')), slot TEXT NOT NULL, room TEXT, state TEXT NOT NULL CHECK(state IN ('draft','cancelled')), revision INTEGER NOT NULL CHECK((state='draft' AND revision=1) OR (state='cancelled' AND revision=2)), PRIMARY KEY(term,id), FOREIGN KEY(term,course) REFERENCES catalog_courses(term,id), FOREIGN KEY(term,instructor) REFERENCES catalog_instructors(term,id), FOREIGN KEY(term,slot) REFERENCES timing_slots_v12(term,id), FOREIGN KEY(term,room) REFERENCES resource_rooms(term,id)) STRICT",
        "CREATE TABLE section_audit_v12 (revision INTEGER PRIMARY KEY CHECK(revision>0), term TEXT NOT NULL, section TEXT NOT NULL, actor TEXT NOT NULL REFERENCES members(id), operation TEXT NOT NULL CHECK(operation IN ('create','cancel')), before_value TEXT NOT NULL CHECK(json_valid(before_value)), after_value TEXT NOT NULL CHECK(json_valid(after_value)), at INTEGER NOT NULL, FOREIGN KEY(term,section) REFERENCES draft_sections_v12(term,id), UNIQUE(term,section,operation)) STRICT",
        "INSERT INTO timing_slots_v12 SELECT * FROM timing_slots",
        "INSERT INTO draft_sections_v12 SELECT * FROM draft_sections",
        "INSERT INTO section_audit_v12 SELECT * FROM section_audit",
        "DROP TABLE section_audit",
        "DROP TABLE draft_sections",
        "DROP TABLE timing_slots",
        "ALTER TABLE timing_slots_v12 RENAME TO timing_slots",
        "ALTER TABLE draft_sections_v12 RENAME TO draft_sections",
        "ALTER TABLE section_audit_v12 RENAME TO section_audit",
        "CREATE INDEX draft_instructor ON draft_sections(term,instructor,day,slot) WHERE state='draft'",
        "CREATE INDEX draft_room ON draft_sections(term,room,day,slot) WHERE state='draft'",
        "CREATE INDEX draft_course ON draft_sections(term,course) WHERE state='draft'",
    ] {tx.query(sql).statement().await?;}
    laravel::abort_unless(tx.query("PRAGMA foreign_key_check").select_one().await?.is_none(),409)?;
    Ok(())
}
