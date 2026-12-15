use laravel::db::Transaction;
// Per-report-file draft metadata, not authority to change physical allocations.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 tx.query("CREATE TABLE scoped_report_details(space TEXT NOT NULL,term TEXT NOT NULL,file TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('header','offering','session','pending')),entity TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),signature TEXT NOT NULL CHECK(json_valid(signature)),body TEXT NOT NULL CHECK(json_valid(body)),CHECK((kind='header' AND entity='') OR (kind<>'header' AND length(entity)>0)),PRIMARY KEY(space,term,file,kind,entity),FOREIGN KEY(space,term,file) REFERENCES scope_files(space,term,id)) STRICT").statement().await?;
 Ok(())
}
