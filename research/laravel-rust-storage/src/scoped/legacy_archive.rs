// Historical archive reads are independent of current authorization/audit semantics.
use super::*;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct FileCursor { space:String,term:String,file:String,after:i64 }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct FilePage { space:String,term:String,file:String,expected_revision:i64,limit:i64,after:Option<FileCursor> }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct GlobalPage { limit:i64,after:Option<i64> }
async fn read_page(tx:&mut db::Transaction<'_>,scope:Option<(&str,&str,&str)>,limit:i64,after:Option<i64>)->laravel::Result<Value>{
 laravel::abort_unless((1..=20).contains(&limit)&&after.is_none_or(|a|a>=0),422)?;
 let cursor=after.unwrap_or(-1);
 let rows=if let Some((space,term,file))=scope{
  if after.is_some(){laravel::abort_unless(tx.query("SELECT local_ordinal FROM scoped_legacy_records WHERE space=? AND term=? AND file=? AND local_ordinal=?").bind(space).bind(term).bind(file).bind(cursor).select_one().await?.is_some(),422)?;}
  tx.query("SELECT local_ordinal,record_key,body FROM scoped_legacy_records WHERE space=? AND term=? AND file=? AND local_ordinal>? ORDER BY local_ordinal LIMIT ?").bind(space).bind(term).bind(file).bind(cursor).bind(limit+1).select().await?
 }else{
  if after.is_some(){laravel::abort_unless(tx.query("SELECT local_ordinal FROM scoped_legacy_records WHERE space IS NULL AND local_ordinal=?").bind(cursor).select_one().await?.is_some(),422)?;}
  tx.query("SELECT local_ordinal,record_key,body FROM scoped_legacy_records WHERE space IS NULL AND local_ordinal>? ORDER BY local_ordinal LIMIT ?").bind(cursor).bind(limit+1).select().await?
 };
 let mut items=Vec::new();let mut size=0usize;
 for row in rows.iter().take(limit as usize){
  let key:String=row.try_get("record_key")?;let body:String=row.try_get("body")?;
  size+=key.len()+body.len();
  laravel::abort_unless(size<=1024*1024,422)?;
  items.push(json!({"ordinal":row.try_get::<i64>("local_ordinal")?,"key":serde_json::from_str::<Value>(&key)?,"body":serde_json::from_str::<Value>(&body)?}));
 }
 let next=if rows.len()>limit as usize{
  let after=items.last().expect("nonempty page")["ordinal"].clone();
  if let Some((space,term,file))=scope{json!({"space":space,"term":term,"file":file,"after":after})}else{after}
 }else{Value::Null};
 // Do not leak global row count, offsets or import existence through a member route.
 let mut value=json!({"historical":true,"imported":!items.is_empty()||after.is_some(),"items":items,"nextAfter":next});
 if scope.is_none(){
  if let Some(manifest)=tx.query("SELECT record_count,source_checksum,source_revision FROM scoped_legacy_manifest WHERE id=1").select_one().await?{
   value["manifest"]=json!({"recordCount":manifest.try_get::<i64>("record_count")?,"sourceRevision":manifest.try_get::<i64>("source_revision")?,"sourceChecksum":manifest.try_get::<String>("source_checksum")?});
  }
 }
 Ok(value)
}
pub(super) async fn file_page(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:FilePage=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,_,rev)=access(tx,&token,&input.space).await?;
  file_value(tx,&input.space,&input.term,&input.file).await?;
  laravel::abort_unless(rev==input.expected_revision,409)?;
  let after=if let Some(c)=&input.after{
   laravel::abort_unless(c.space==input.space&&c.term==input.term&&c.file==input.file,422)?;Some(c.after)
  }else{None};
  read_page(tx,Some((&input.space,&input.term,&input.file)),input.limit,after).await
 }).await?;Ok(reply(v))
}
pub(super) async fn global_page(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:GlobalPage=request.parse()?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  let (_,role)=actor(tx,&token).await?;laravel::abort_unless(role=="root",403)?;
  read_page(tx,None,input.limit,input.after).await
 }).await?;Ok(reply(v))
}
