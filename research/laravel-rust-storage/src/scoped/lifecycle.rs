// Explicit draft lock/unlock/cancellation. No destructive edit or implicit restoration.
use super::*;
use std::collections::{BTreeMap,BTreeSet};
use teaching::FileRevision;
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct SessionChange{space:String,term:String,context:String,id:String,expected_revision:i64,expected_term_revision:i64,expected_session_revision:i64,files:Vec<FileRevision>,operation:String}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct OfferingCancel{space:String,term:String,id:String,expected_revision:i64,expected_term_revision:i64,expected_offering_revision:i64,files:Vec<FileRevision>}
async fn participant_files(tx:&mut db::Transaction<'_>,space:&str,term:&str,offering:&str)->laravel::Result<BTreeSet<String>>{
 let rows=tx.query("SELECT DISTINCT file FROM scoped_participations WHERE space=? AND term=? AND offering=?").bind(space).bind(term).bind(offering).select().await?;
 let mut files=BTreeSet::new();for row in rows{files.insert(row.try_get::<String>("file")?);}
 laravel::abort_unless(!files.is_empty(),409)?;Ok(files)
}
pub(super) async fn session_value(tx:&mut db::Transaction<'_>,space:&str,term:&str,context:&str,id:&str)->laravel::Result<Value>{
 let row=tx.query("SELECT offering,instructor_file,instructor,room,day,start_minute,end_minute,rules_checked,occupied_limit_known,cancelled,locked,revision,(SELECT c.component FROM scoped_session_components c WHERE c.space=scoped_draft_sessions.space AND c.term=scoped_draft_sessions.term AND c.context=scoped_draft_sessions.context AND c.session=scoped_draft_sessions.id) AS component FROM scoped_draft_sessions WHERE space=? AND term=? AND context=? AND id=?").bind(space).bind(term).bind(context).bind(id).select_one().await?;
 laravel::abort_unless(row.is_some(),404)?;let row=row.expect("scoped session");
 let start:i64=row.try_get("start_minute")?;let end:i64=row.try_get("end_minute")?;
 let mut value=json!({"id":id,"context":context,"offering":row.try_get::<String>("offering")?,"component":row.try_get::<Option<String>>("component")?,"instructorFile":row.try_get::<String>("instructor_file")?,"instructor":row.try_get::<String>("instructor")?,"room":row.try_get::<String>("room")?,"day":row.try_get::<i64>("day")?,"startMinute":start,"endMinute":end,"occupiedMinutes":end-start,"eligibilityAvailabilityChecked":row.try_get::<i64>("rules_checked")?==1,"occupiedLimitKnown":row.try_get::<i64>("occupied_limit_known")?==1,"officialWorkloadChecked":false,"state":if row.try_get::<i64>("cancelled")?==1{"cancelled"}else{"draft"},"locked":row.try_get::<i64>("locked")?==1,"revision":row.try_get::<i64>("revision")?,"publicationAllowed":false,"resourceBooking":false});
 value["policyTiming"]=policy::evidence(tx,space,term,context,id).await?;Ok(value)
}
fn exact_files(files:&BTreeMap<String,i64>,required:&BTreeSet<String>)->laravel::Result<()>{
 laravel::abort_unless(files.keys().eq(required.iter()),422)?;Ok(())
}
pub(super) async fn change_session(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:SessionChange=request.parse()?;let files=teaching::revisions(&input.files)?;
 laravel::abort_unless(matches!(input.operation.as_str(),"lock"|"unlock"|"cancel"),422)?;
 let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  teaching::context_exists(tx,&input.space,&input.term,&input.context).await?;
  let tr=teaching::term_revision(tx,&input.term,true).await?;
  let before=session_value(tx,&input.space,&input.term,&input.context,&input.id).await?;
  let sr=before["revision"].as_i64().expect("session revision");let locked=before["locked"]==true;
  laravel::abort_unless(before["state"]=="draft",403)?;
  laravel::abort_unless(sr==input.expected_session_revision&&sr<MAX_REV&&rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let (new_locked,cancelled,op)=match input.operation.as_str(){
   "lock" if !locked=>(true,false,"lockDraftSession"),
   "unlock" if locked=>(false,false,"unlockDraftSession"),
   "cancel" if !locked=>(false,true,"cancelDraftSession"),
   _=>{laravel::abort_unless(false,409)?;unreachable!()}
  };
  let mut required=participant_files(tx,&input.space,&input.term,before["offering"].as_str().expect("offering")).await?;
  required.insert(before["instructorFile"].as_str().expect("instructor file").to_owned());
  exact_files(&files,&required)?;
  let (before_files,after_files)=teaching::check_files(tx,&input.space,&input.term,&files).await?;
  let n=tx.query("UPDATE scoped_draft_sessions SET locked=?,cancelled=?,revision=revision+1 WHERE space=? AND term=? AND context=? AND id=? AND revision=? AND cancelled=0").bind(i64::from(new_locked)).bind(i64::from(cancelled)).bind(&input.space).bind(&input.term).bind(&input.context).bind(&input.id).bind(sr).update().await?;
  laravel::abort_unless(n==1,409)?;
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;teaching::bump_files(tx,&input.space,&input.term,&files).await?;
  let after=session_value(tx,&input.space,&input.term,&input.context,&input.id).await?;
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,op,&input.id,json!({"files":before_files,"session":before}),json!({"files":after_files,"session":after})).await?;
  let choice_review=choices::review_change(tx,&input.space,&input.term,&input.context,None).await?;
  let commitments=optimizer::current_commitments(tx,&input.space,&input.term,&input.context).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after_files,"session":after,"teachingChoiceReview":choice_review,"commitmentReview":commitments}))
 }).await?;Ok(reply(v))
}
pub(super) async fn cancel_offering(request:Request)->laravel::Result<Response>{
 let token=session(&request)?;let input:OfferingCancel=request.parse()?;let files=teaching::revisions(&input.files)?;let conn=db::default_connection()?;
 let v=conn.transaction(async |tx|{
  writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
  let tr=teaching::term_revision(tx,&input.term,true).await?;
  let before=offerings::value(tx,&input.space,&input.term,&input.id).await?;
  let offering_revision=before["revision"].as_i64().expect("offering revision");
  laravel::abort_unless(before["state"]=="draft",403)?;
  laravel::abort_unless(offering_revision==input.expected_offering_revision&&offering_revision<MAX_REV&&rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
  let required=participant_files(tx,&input.space,&input.term,&input.id).await?;
  exact_files(&files,&required)?;
  let (before_files,after_files)=teaching::check_files(tx,&input.space,&input.term,&files).await?;
  // No implicit cascade: locked or unlocked active sessions must be explicitly resolved.
  laravel::abort_unless(tx.query("SELECT id FROM scoped_draft_sessions WHERE space=? AND term=? AND offering=? AND cancelled=0 LIMIT 1").bind(&input.space).bind(&input.term).bind(&input.id).select_one().await?.is_none(),409)?;
  let n=tx.query("UPDATE scoped_offerings SET cancelled=1,revision=revision+1 WHERE space=? AND term=? AND id=? AND revision=? AND cancelled=0").bind(&input.space).bind(&input.term).bind(&input.id).bind(offering_revision).update().await?;
  laravel::abort_unless(n==1,409)?;
  let next=bump(tx,&input.space,rev,input.expected_revision).await?;teaching::bump_files(tx,&input.space,&input.term,&files).await?;
  let after=offerings::value(tx,&input.space,&input.term,&input.id).await?;
  event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"cancelDraftOffering",&input.id,json!({"files":before_files,"offering":before}),json!({"files":after_files,"offering":after})).await?;
  Ok(json!({"revision":next,"termRevision":tr,"files":after_files,"offering":after}))
 }).await?;Ok(reply(v))
}
