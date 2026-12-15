use laravel::db::Transaction;

// Explicit research configuration; never seed or assume institutional policy.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()> {
    for sql in [
        "CREATE TABLE timing_profiles (term TEXT PRIMARY KEY NOT NULL REFERENCES academic_term_names(term), profile TEXT NOT NULL CHECK(json_valid(profile) AND json_type(profile)='object')) STRICT",
        "CREATE TABLE timing_slots (term TEXT NOT NULL REFERENCES timing_profiles(term), id TEXT NOT NULL, theory INTEGER NOT NULL CHECK(theory BETWEEN 0 AND 20), practical INTEGER NOT NULL CHECK(practical BETWEEN 0 AND 20), start_minute INTEGER NOT NULL CHECK(start_minute BETWEEN 0 AND 1439), end_minute INTEGER NOT NULL CHECK(end_minute BETWEEN 0 AND 1439), break_start INTEGER, break_end INTEGER, CHECK(practical>0 OR theory>=4), CHECK(start_minute<end_minute), CHECK((break_start IS NULL AND break_end IS NULL) OR (break_start IS NOT NULL AND break_end IS NOT NULL AND start_minute<break_start AND break_start<break_end AND break_end<end_minute)), PRIMARY KEY(term,id)) STRICT",
        "CREATE TABLE timing_audit (revision INTEGER PRIMARY KEY CHECK(revision>0), term TEXT NOT NULL REFERENCES timing_profiles(term), actor TEXT NOT NULL REFERENCES members(id), kind TEXT NOT NULL CHECK(kind IN ('profile','slot')), record TEXT NOT NULL, after_value TEXT NOT NULL CHECK(json_valid(after_value)), at INTEGER NOT NULL, UNIQUE(term,kind,record)) STRICT",
    ] {tx.query(sql).statement().await?;}
    Ok(())
}
