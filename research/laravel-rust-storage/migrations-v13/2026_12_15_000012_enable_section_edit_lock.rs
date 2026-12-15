use laravel::db::Transaction;
// Preserve original section fields and audit bytes; initialize unlocked.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
    for sql in [
        "CREATE TABLE draft_sections_v13 (term TEXT NOT NULL, id TEXT NOT NULL, course TEXT NOT NULL, instructor TEXT NOT NULL, day TEXT NOT NULL CHECK(day IN ('Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday')), slot TEXT NOT NULL, room TEXT, state TEXT NOT NULL CHECK(state IN ('draft','cancelled')), revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991), locked INTEGER NOT NULL DEFAULT 0 CHECK(locked IN (0,1)), CHECK(state='draft' OR (locked=0 AND revision>=2)), PRIMARY KEY(term,id), FOREIGN KEY(term,course) REFERENCES catalog_courses(term,id), FOREIGN KEY(term,instructor) REFERENCES catalog_instructors(term,id), FOREIGN KEY(term,slot) REFERENCES timing_slots(term,id), FOREIGN KEY(term,room) REFERENCES resource_rooms(term,id)) STRICT",
        "CREATE TABLE section_audit_v13 (revision INTEGER PRIMARY KEY CHECK(revision>0), term TEXT NOT NULL, section TEXT NOT NULL, actor TEXT NOT NULL REFERENCES members(id), operation TEXT NOT NULL CHECK(operation IN ('create','cancel','update','lock','unlock')), before_value TEXT NOT NULL CHECK(json_valid(before_value)), after_value TEXT NOT NULL CHECK(json_valid(after_value)), at INTEGER NOT NULL, FOREIGN KEY(term,section) REFERENCES draft_sections_v13(term,id)) STRICT",
        "INSERT INTO draft_sections_v13 SELECT *,0 FROM draft_sections",
        "INSERT INTO section_audit_v13 SELECT * FROM section_audit",
        "DROP TABLE section_audit",
        "DROP TABLE draft_sections",
        "ALTER TABLE draft_sections_v13 RENAME TO draft_sections",
        "ALTER TABLE section_audit_v13 RENAME TO section_audit",
        "CREATE INDEX draft_instructor ON draft_sections(term,instructor,day,slot) WHERE state='draft'",
        "CREATE INDEX draft_room ON draft_sections(term,room,day,slot) WHERE state='draft'",
        "CREATE INDEX draft_course ON draft_sections(term,course) WHERE state='draft'",
        "CREATE INDEX section_history ON section_audit(term,section,revision)",
    ] {tx.query(sql).statement().await?;}
    laravel::abort_unless(tx.query("PRAGMA foreign_key_check").select_one().await?.is_none(),409)?;
    Ok(())
}
