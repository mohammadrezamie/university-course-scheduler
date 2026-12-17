use laravel::db::Transaction;

// Preserve the old group-count field and all existing rows. Student mode
// cannot accidentally be interpreted as a requested physical group count.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 tx.query("ALTER TABLE scoped_course_demand ADD COLUMN requested_students INTEGER CHECK(requested_students BETWEEN 0 AND 1000000)").statement().await?;
 tx.query("ALTER TABLE scoped_course_demand ADD COLUMN demand_mode TEXT NOT NULL DEFAULT 'groups' CHECK((demand_mode='groups' AND requested_students IS NULL) OR (demand_mode='students' AND requested IS NULL))").statement().await?;
 Ok(())
}
