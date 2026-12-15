// Historical archive reads are independent of current authorization/audit semantics.
use super::*;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct FilePage { space:String,term:String,file:String,expected_revision:i64,limit:i64,after:Option<i64> }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct GlobalPage { limit:i64,after:Option<i64> }
async fn read_page(tx:&mut db::Transaction<'_>,scope:Option<(&str,&str,&str)>,limit:i64,after:Option<i64>)->laravel::Result<Value>{
 laravel::abort_unless((1..=20).contains(&limit)&&after.is_none_or(|a|a>=0),422)?;
 let manifest=tx.query("SELECT record_count,source_checksum,source_revision FROM scoped_legacy_manifest WHERE id=1").select_one().await?;
 let Some(manifest)=manifest else{return Ok(json!({"historical":true,"items":[],"nextAfter":null,"imported":false}))};
 let cursor=after.unwrap_or(-1);
 let rows=if let Some((space,term,file))=scope{
  if after.is_some(){laravel::abort_unless(tx.query("SELECT ordinal FROM scoped_legacy_records WHERE space=? AND term=? AND file=? AND ordinal=?").bind(space).bind(term).bind(file).bind(cursor).select_one().await?.is_some(),422)?;}
  tx.query("SELECT ordinal,record_key,body FROM scoped_legacy_records WHERE space=? AND term=? AND file=? AND ordinal>? ORDER BY ordinal LIMIT ?").bind(space).bind(term).bind(file).bind(cursor).bind(limit+1).select().await?
 }else{
  if after.is_some(){laravel::abort_unless(tx.query("SELECT ordinal FROM scoped_legacy_records WHERE space IS NULL AND ordinal=?").bind(cursor).select_one().await?.is_some(),422)?;}
  tx.query("SELECT ordinal,record_key,body FROM scoped_legacy_records WHERE space IS NULL AND ordinal>? ORDER BY ordinal LIMIT ?").bind(cursor).bind(limit+1).select().await?
 };
 let mut items=Vec::new();let mut size=0usize;
 for row in rows.iter().take(limit as usize){
  let key:String=row.try_get("record_key")?;let body:String=row.try_get("body")?;
  size=size.checked_add(key.len()+body.len()).ok_or_else(||std::io::Error::other("legacy page size"))?;
  laravel::abort_unless(size<=1024*1024,422)?;
  items.push(json!({"ordinal":row.try_get::<i64>("ordinal")?,"key":serde_json::from_str::<Value>(&key)?,"body":serde_json::from_str::<Value>(&body)?}));
 }
 let next=if rows.len()>limit as usize{items.last().expect("nonempty page")["ordinal"].clone()}else{Value::Null};
 // Global source metadata and counts never appear in a scoped member response.
 let mut value=json!({"historical":true,"imported":true,"items":items,"nextAfter":next});
 if scope.is_none(){value["manifest"]=json!({"recordCount":manifest.try_get::<i64>("record_count")?,"sourceRevision":manifest.try_get::<i64>("source_revision")?,"sourceChecksum":manifest.try_get::<String>("source_checksum")?});}
 Ok(value)
}
pub(super) async fn file_page(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:FilePage=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev)=access(tx,&token,&input.space).await?;
  file_value(tx,&input.space,&input.term,&input.file).await?;
  laravel::abort_unless(rev==input.expected_revision,409)?;
  read_page(tx,Some((&input.space,&input.term,&input.file)),input.limit,input.after).await
 }).await?;Ok(reply(v))
}
pub(super) async fn global_page(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:GlobalPage=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,role)=actor(tx,&token).await?;laravel::abort_unless(role=="root",403)?;
  read_page(tx,None,input.limit,input.after).await
 }).await?;Ok(reply(v))
}
