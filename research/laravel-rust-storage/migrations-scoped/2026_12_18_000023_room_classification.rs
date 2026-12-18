use laravel::db::Transaction;
// Legacy rooms remain unclassified. Capacity is stored only in the room row.
pub async fn migrate(tx:&mut Transaction<'_>)->laravel::Result<()>{
 tx.query("CREATE TABLE scoped_room_classes(space TEXT NOT NULL,term TEXT NOT NULL,context TEXT NOT NULL,room TEXT NOT NULL,class TEXT NOT NULL CHECK(class IN ('small','medium','large')),revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),PRIMARY KEY(space,term,context,room),FOREIGN KEY(space,term,context,room) REFERENCES scoped_context_rooms(space,term,context,id)) STRICT").statement().await?;
 Ok(())
}
