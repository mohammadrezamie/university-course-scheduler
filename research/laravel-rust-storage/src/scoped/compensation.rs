// A compensating edit restores only time. Never hydrate mutable rows from a report.
use super::*;

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Target {
    space:String, term:String, context:String, file:String, seq:i64, id:String,
    expected_revision:i64, expected_term_revision:i64, expected_session_revision:i64,
    files:Vec<teaching::FileRevision>,
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Confirmation { target:Target, review_digest:String, confirmed:bool }

async fn compensate(tx:&mut db::Transaction<'_>, token:&str, t:Target, confirmation:Option<String>)->laravel::Result<Value>{
    if confirmation.is_some(){writer(tx).await?;}
    let (actor,_,revision)=access(tx,token,&t.space).await?;
    let tr=teaching::term_revision(tx,&t.term,true).await?;
    laravel::abort_unless(revision==t.expected_revision && tr==t.expected_term_revision,409)?;
    let state=registration::active_round(tx,&t.space,&t.term).await?;
    laravel::abort_unless(state["state"]=="draft" && state["correction"]==true && state["finalizedSeq"]==t.seq,409)?;
    let files=teaching::revisions(&t.files)?;
    laravel::abort_unless(files.contains_key(&t.file),422)?;
    let row=tx.query("SELECT s.body,s.body_digest,e.manifest,e.manifest_digest FROM scoped_registration_snapshots s JOIN scoped_registration_editions e USING(space,term,seq) JOIN scoped_registration_finalizations f USING(space,term,seq) WHERE s.space=? AND s.term=? AND s.seq=? AND s.file=? AND s.audience='education' AND e.manifest_digest=f.manifest_digest")
        .bind(&t.space).bind(&t.term).bind(t.seq).bind(&t.file).select_one().await?;
    laravel::abort_unless(row.is_some(),404)?;
    let row=row.expect("checked snapshot");
    let raw:String=row.try_get("body")?;
    let hash:String=row.try_get("body_digest")?;
    let manifest:String=row.try_get("manifest")?;
    let mh:String=row.try_get("manifest_digest")?;
    laravel::abort_unless(digest(&raw)==hash && digest(&manifest)==mh,409)?;
    let m:Value=serde_json::from_str(&manifest)?;
    let body:Value=serde_json::from_str(&raw)?;
    laravel::abort_unless(m["space"]==t.space && m["term"]==t.term && m["seq"]==t.seq &&
        m["files"].as_array().is_some_and(|fs|fs.iter().any(|f|f["file"]==t.file && f["digests"]["education"]==hash && f["fileRevision"]==body["fileRevision"])) &&
        body["space"]==t.space && body["term"]==t.term && body["file"]==t.file && body["audience"]=="education" && body["publicationAllowed"]==false,409)?;
    let old=lifecycle::session_value(tx,&t.space,&t.term,&t.context,&t.id).await?;
    let mut matches=body["offerings"].as_array().into_iter().flatten()
        .filter(|o|o["id"]==old["offering"]).flat_map(|o|o["sessions"].as_array().into_iter().flatten())
        .filter(|s|s["id"]==t.id && s["component"].is_string() && s["component"]==old["component"]);
    let found=matches.next();
    laravel::abort_unless(found.is_some() && matches.next().is_none(),409)?;
    let historical=found.expect("checked historical identity");
    let edit=teaching::SessionCreate{
        space:t.space,term:t.term,context:t.context,files:t.files,
        expected_revision:revision,expected_term_revision:tr,
        offering:serde_json::from_value(old["offering"].clone())?,
        component:serde_json::from_value(old["component"].clone())?,
        instructor_file:serde_json::from_value(old["instructorFile"].clone())?,
        instructor:serde_json::from_value(old["instructor"].clone())?,
        room:serde_json::from_value(old["room"].clone())?,
        day:serde_json::from_value(historical["day"].clone())?,
        start_minute:serde_json::from_value(historical["startMinute"].clone())?,
        end_minute:serde_json::from_value(historical["endMinute"].clone())?,
    };
    let pin=Some((t.id.as_str(),t.expected_session_revision));
    let checks=teaching::save_session_inner(tx,token,&edit,pin,true,None,None).await?;
    laravel::abort_unless(checks["capacityUnresolved"]==false && checks["occupiedLimitKnown"]==true &&
        checks["eligibilityAvailabilityChecked"]==true && !checks["policyTiming"].is_null() &&
        checks["commitmentImpact"]["after"].as_array().is_some_and(|a|a.iter().all(|c|c["satisfied"]==true)) &&
        checks["teachingChoiceReview"].as_array().is_some_and(|a|a.iter().all(|c|c["satisfied"]==true)),409)?;
    let mut source=json!({"seq":t.seq,"file":t.file,"manifestDigest":mh,"snapshotDigest":hash});
    let review=json!({"schema":"registration-time-correction-v1","space":edit.space,"term":edit.term,
        "revision":revision,"termRevision":tr,"source":source,"files":files,"before":old,
        "after":{"day":edit.day,"startMinute":edit.start_minute,"endMinute":edit.end_minute},
        "checks":checks,"publicationAllowed":false});
    let text=serde_json::to_string(&json!([actor,review]))?;
    laravel::abort_unless(text.len()<=1024*1024,422)?;
    let hash=digest(&text);
    if let Some(expected)=confirmation{
        laravel::abort_unless(expected==hash,409)?;
        source["reviewDigest"]=json!(hash);
        let result=teaching::save_session_inner(tx,token,&edit,pin,false,None,Some(source)).await?;
        let schedule=teaching::schedule_review(tx,&edit.space,&edit.term,&edit.context).await?;
        laravel::abort_unless(schedule["valid"]==true,409)?;
        registration::recoverable_size(tx).await?;
        return Ok(result)
    }
    Ok(json!({"review":review,"reviewDigest":hash,"publicationAllowed":false}))
}

pub(super) async fn preview(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;
    let target:Target=request.parse()?;
    let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|compensate(tx,&token,target,None).await).await?;
    Ok(reply(v))
}
pub(super) async fn restore(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;
    let input:Confirmation=request.parse()?;
    laravel::abort_unless(input.confirmed,422)?;
    let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|compensate(tx,&token,input.target,Some(input.review_digest)).await).await?;
    Ok(reply(v))
}

#[cfg(test)]
#[tokio::test]
async fn restore_finalized_time_is_an_explicit_pinned_correction()->laravel::Result<()>{
 let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);app.command("migrate").await.assert_successful();
 let db=connection(&app).await?;let secret=accounts::seed(&db,"root","root","root").await?;let root=accounts::login_token(&app,"root",&secret).await;
 macro_rules! post {($path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,&root).json($body).await};}
 let created=post!("/scoped/v1/workspace/create",json!({"name":"Synthetic cross-file instructor scope"}));created.assert_ok();let space=created.json()["id"].as_str().unwrap().to_owned();
 let term_result=post!("/scoped/v1/term/publish",json!({"name":"Synthetic cross-file instructor term"}));term_result.assert_ok();let term=term_result.json()["id"].as_str().unwrap().to_owned();
 let a=post!("/scoped/v1/file/create",json!({"space":space,"term":term,"expectedRevision":1,"expectedTermRevision":1,"name":"File A"}));a.assert_ok();let file_a=a.json()["file"]["id"].as_str().unwrap().to_owned();
 let b=post!("/scoped/v1/file/create",json!({"space":space,"term":term,"expectedRevision":2,"expectedTermRevision":1,"name":"File B"}));b.assert_ok();let file_b=b.json()["file"]["id"].as_str().unwrap().to_owned();
 macro_rules! revision {()=>{db.query("SELECT revision FROM scope_spaces WHERE id=?").bind(&space).scalar::<i64>().await?.unwrap()};}
 macro_rules! file_revision {($file:expr)=>{db.query("SELECT revision FROM scope_files WHERE space=? AND term=? AND id=?").bind(&space).bind(&term).bind($file).scalar::<i64>().await?.unwrap()};}
 macro_rules! pins {()=>{vec![
  json!({"file":file_a,"expectedFileRevision":file_revision!(&file_a)}),
  json!({"file":file_b,"expectedFileRevision":file_revision!(&file_b)})
 ]};}
 let ca=post!("/scoped/v1/catalog/course/create",json!({"stamp":{"space":space,"term":term,"file":file_a,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedFileRevision":file_revision!(&file_a)},"code":"A01","name":"Synthetic course A","theory100":100,"practical100":0}));ca.assert_ok();let course_a=ca.json()["course"]["id"].as_str().unwrap().to_owned();
 let cb=post!("/scoped/v1/catalog/course/create",json!({"stamp":{"space":space,"term":term,"file":file_b,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedFileRevision":file_revision!(&file_b)},"code":"B01","name":"Synthetic course B","theory100":100,"practical100":0}));cb.assert_ok();let course_b=cb.json()["course"]["id"].as_str().unwrap().to_owned();
 let teacher=post!("/scoped/v1/catalog/instructor/create",json!({"stamp":{"space":space,"term":term,"file":file_a,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedFileRevision":file_revision!(&file_a)},"name":"Synthetic globally unique instructor","appointment":"faculty","department":null,"external":false,"max100":150}));teacher.assert_ok();let instructor=teacher.json()["instructor"]["id"].as_str().unwrap().to_owned();
 for (file,course) in [(&file_a,&course_a),(&file_b,&course_b)]{
  post!("/scoped/v1/demand/save",json!({"stamp":{"space":space,"term":term,"file":file,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedFileRevision":file_revision!(file)},"course":course,"expectedDemandRevision":0,"requested":1})).assert_ok();
 }
 let oa=post!("/scoped/v1/offering/create",json!({"space":space,"term":term,"expectedRevision":revision!(),"expectedTermRevision":1,"capacity":30,"participants":[{"file":file_a,"course":course_a,"expectedFileRevision":file_revision!(&file_a),"kind":"main","seats":30,"coverage":"common","approvalRef":"Synthetic","approver":"Synthetic","programLabel":"Program A","cohortLabel":"Cohort A"}]}));oa.assert_ok();let offering_a=oa.json()["offering"]["id"].as_str().unwrap().to_owned();
 post!("/scoped/v1/offering/components",json!({"space":space,"term":term,"offering":offering_a,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedOfferingRevision":1,"files":[{"file":file_a,"expectedFileRevision":file_revision!(&file_a)}],"components":[{"theory100":100,"practical100":0,"participants":[{"file":file_a,"course":course_a}],"evidenceRef":"synthetic-A"}]})).assert_ok();
 let component_a=db.query("SELECT id FROM scoped_offering_components WHERE space=? AND term=? AND offering=?").bind(&space).bind(&term).bind(&offering_a).scalar::<String>().await?.unwrap();
 let context_result=post!("/scoped/v1/teaching/context/create",json!({"space":space,"term":term,"expectedRevision":revision!(),"expectedTermRevision":1,"name":"Shared synthetic context","files":pins!(),"rooms":[{"name":"Room A","capacity":30},{"name":"Room B","capacity":30}]}));context_result.assert_ok();let context_value=context_result.json();
 let context=context_value["context"]["id"].as_str().unwrap().to_owned();
 let room_a=context_value["context"]["rooms"][0]["id"].as_str().unwrap().to_owned();
 let saved_policy=post!("/scoped/v1/teaching/policy/save",json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1,"expectedPolicyRevision":0,"files":pins!(),"policy":{"evidenceReference":"Synthetic global instructor cap","minutesPerTheoryCredit":50,"minutesPerPracticalCredit":100,"requireKnownCreditCap":true,"minimumDirectQuality":null,"templates":[{"day":0,"startMinute":480,"endMinute":530,"theory100":100,"practical100":0,"segments":[{"startMinute":480,"endMinute":530,"kind":"theory"}],"breaks":[]},{"day":0,"startMinute":540,"endMinute":590,"theory100":100,"practical100":0,"segments":[{"startMinute":540,"endMinute":590,"kind":"theory"}],"breaks":[]}],"cohorts":[]}}));saved_policy.assert_ok();
 let rules=post!("/scoped/v1/teaching/rules/create",json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1,"files":pins!(),"instructorFile":file_a,"instructor":instructor,"eligible":[{"file":file_a,"course":course_a},{"file":file_b,"course":course_b}],"availability":[{"day":0,"startMinute":480,"endMinute":600}],"maxOccupiedMinutes":100}));rules.assert_ok();
 let session_a=post!("/scoped/v1/teaching/session/create",json!({"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1,"files":[{"file":file_a,"expectedFileRevision":file_revision!(&file_a)}],"offering":offering_a,"component":component_a,"instructorFile":file_a,"instructor":instructor,"room":room_a,"day":0,"startMinute":480,"endMinute":530}));session_a.assert_ok();
 let id=session_a.json()["session"]["id"].clone();
 macro_rules! scope {()=>{json!({"space":space,"term":term,"expectedRevision":revision!(),"expectedTermRevision":1})};}
 macro_rules! edits {()=>{json!([{"file":file_a,"expectedFileRevision":file_revision!(&file_a)}])};}
 post!("/scoped/v1/registration/configure",json!({"scope":scope!(),"expectedPlanRevision":0,"rounds":[{"id":"m1","phase":"main","label":"Main","date":null}]})).assert_ok();
 let capture=json!({"scope":scope!(),"expectedPlanRevision":1,"expectedPrevious":0,"roundId":"m1","correction":false,"files":pins!()});
 let p=post!("/scoped/v1/registration/preview",capture.clone());p.assert_ok();
 let digest=p.json()["reviewDigest"].clone();
 post!("/scoped/v1/registration/checkpoint",json!({"capture":capture,"reviewDigest":digest,"confirmed":true})).assert_ok();
 let target=json!({"space":space,"term":term,"expectedRevision":revision!(),"expectedTermRevision":1,"seq":1,"manifestDigest":digest});
 let review=post!("/scoped/v1/registration/finalize-preview",target.clone());review.assert_ok();
 assert_eq!(review.json()["review"]["blockers"],json!([]));
 post!("/scoped/v1/registration/finalize",json!({"target":target,"reviewDigest":review.json()["reviewDigest"],"confirmed":true})).assert_ok();
 let snapshot=json!({"space":space,"term":term,"file":file_a,"seq":1,"audience":"education"});
 let frozen=post!("/scoped/v1/registration/snapshot",snapshot.clone());frozen.assert_ok();
 post!("/scoped/v1/registration/open-round",json!({"scope":scope!(),"expectedPlanRevision":1,"expectedFinalizedSeq":1,"roundId":"m1","correction":true,"confirmed":true})).assert_ok();
 post!("/scoped/v1/teaching/session/edit",json!({"id":id,"expectedSessionRevision":1,"session":{"space":space,"term":term,"context":context,"expectedRevision":revision!(),"expectedTermRevision":1,"files":edits!(),"offering":offering_a,"component":component_a,"instructorFile":file_a,"instructor":instructor,"room":room_a,"day":0,"startMinute":540,"endMinute":590}})).assert_ok();
 let rev=revision!();
 let request=json!({"space":space,"term":term,"context":context,"expectedRevision":rev,"expectedTermRevision":1,"files":edits!(),"file":file_a,"seq":1,"id":id,"expectedSessionRevision":2});
 let mut stale=request.clone();stale["expectedSessionRevision"]=json!(1);
 post!("/scoped/v1/registration/restore-time-preview",stale).assert_status(409);
 let p=post!("/scoped/v1/registration/restore-time-preview",request.clone());p.assert_ok();
 assert_eq!(p.json()["review"]["before"]["startMinute"],540);
 assert_eq!(p.json()["review"]["after"]["startMinute"],480);
 assert_eq!(revision!(),rev);
 let confirm=json!({"target":request,"reviewDigest":p.json()["reviewDigest"],"confirmed":true});
 let mut bad=confirm.clone();bad["confirmed"]=json!(false);
 post!("/scoped/v1/registration/restore-time",bad).assert_status(422);
 let mut bad=confirm.clone();bad["reviewDigest"]=json!("0".repeat(64));
 post!("/scoped/v1/registration/restore-time",bad).assert_status(409);
 db.query("CREATE TRIGGER reject_restore BEFORE INSERT ON scope_events WHEN NEW.operation='editDraftSession' BEGIN SELECT RAISE(ABORT,'synthetic'); END").statement().await?;
 post!("/scoped/v1/registration/restore-time",confirm.clone()).assert_status(500);
 db.query("DROP TRIGGER reject_restore").statement().await?;
 assert_eq!(revision!(),rev);
 let done=post!("/scoped/v1/registration/restore-time",confirm.clone());done.assert_ok();
 assert_eq!(done.json()["session"]["startMinute"],480);
 assert_eq!(done.json()["session"]["revision"],3);
 post!("/scoped/v1/registration/restore-time",confirm).assert_status(409);
 let history=post!("/scoped/v1/registration/snapshot",snapshot);history.assert_ok();
 assert_eq!(history.json(),frozen.json());
 db.transaction(async |tx|finalization::validate_persisted(tx).await).await?;
 db.close().await;Ok(())
}
