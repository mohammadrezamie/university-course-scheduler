use laravel::db::Transaction;

// Provisional research sections; no final approval path exists.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()> {
    for sql in [
        "CREATE TABLE draft_sections (term TEXT NOT NULL, id TEXT NOT NULL, course TEXT NOT NULL, instructor TEXT NOT NULL, day TEXT NOT NULL CHECK(day IN ('Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday')), slot TEXT NOT NULL, room TEXT, state TEXT NOT NULL CHECK(state IN ('draft','cancelled')), revision INTEGER NOT NULL CHECK((state='draft' AND revision=1) OR (state='cancelled' AND revision=2)), PRIMARY KEY(term,id), FOREIGN KEY(term,course) REFERENCES catalog_courses(term,id), FOREIGN KEY(term,instructor) REFERENCES catalog_instructors(term,id), FOREIGN KEY(term,slot) REFERENCES timing_slots(term,id), FOREIGN KEY(term,room) REFERENCES resource_rooms(term,id)) STRICT",
        "CREATE INDEX draft_instructor ON draft_sections(term,instructor,day,slot) WHERE state='draft'",
        "CREATE INDEX draft_room ON draft_sections(term,room,day,slot) WHERE state='draft'",
        "CREATE INDEX draft_course ON draft_sections(term,course) WHERE state='draft'",
        "CREATE TABLE section_audit (revision INTEGER PRIMARY KEY CHECK(revision>0), term TEXT NOT NULL, section TEXT NOT NULL, actor TEXT NOT NULL REFERENCES members(id), operation TEXT NOT NULL CHECK(operation IN ('create','cancel')), before_value TEXT NOT NULL CHECK(json_valid(before_value)), after_value TEXT NOT NULL CHECK(json_valid(after_value)), at INTEGER NOT NULL, FOREIGN KEY(term,section) REFERENCES draft_sections(term,id), UNIQUE(term,section,operation)) STRICT",
    ] {tx.query(sql).statement().await?;}
    Ok(())
}
