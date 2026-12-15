// Explicit, immutable provisional timing profiles/custom slots. No official policy or approval.
use super::*;
use std::collections::{BTreeMap,BTreeSet};

#[derive(Deserialize,Serialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
pub(super) struct Profile {
    theory_minutes_per_credit:i64, practical_minutes_per_credit:i64,
    day_start_minute:i64,day_end_minute:i64,pub(super) days:Vec<String>,breaks:Vec<Vec<i64>>,
    pub(super) require_room:bool,pub(super) require_confirmed_room:bool,pub(super) require_known_capacity:bool,
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct ProfileCommand {expected_revision:i64,term:String,profile:Profile}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct SlotCommand {
    expected_revision:i64,term:String,theory_credits:i64,practical_credits:i64,start_minute:i64,end_minute:i64,
    break_start_minute:Option<i64>,break_end_minute:Option<i64>,
}
struct Slot{theory:i64,practical:i64,start:i64,end:i64,break_start:Option<i64>,break_end:Option<i64>}
fn day(s:&str)->bool{matches!(s,"Saturday"|"Sunday"|"Monday"|"Tuesday"|"Wednesday"|"Thursday"|"Friday")}
fn minute(n:i64)->bool{(0..=1439).contains(&n)}
fn valid_profile(p:&Profile)->bool {
    if !(1..=1439).contains(&p.theory_minutes_per_credit)||!(1..=1439).contains(&p.practical_minutes_per_credit)
        ||!minute(p.day_start_minute)||!minute(p.day_end_minute)||p.day_start_minute>=p.day_end_minute
        ||p.days.is_empty()||p.days.len()>7||p.days.iter().any(|d|!day(d))
        ||p.days.iter().collect::<BTreeSet<_>>().len()!=p.days.len()||p.breaks.len()>16{return false;}
    if p.breaks.iter().any(|b|b.len()!=2||b[0]<p.day_start_minute||b[1]>p.day_end_minute||b[0]>=b[1]){return false;}
    let mut breaks=p.breaks.clone();breaks.sort_unstable();
    !breaks.windows(2).any(|x|x[0][1]>x[1][0])
}
fn profile_value(term:&str,p:&Profile)->Value{json!({"term":term,"profile":p,"provisional":true})}
fn slot_value(term:&str,s:&Slot,p:&Profile)->Option<Value>{
    if !valid_profile(p)||!(0..=20).contains(&s.theory)||!(0..=20).contains(&s.practical)||(s.practical==0&&s.theory<4)
        ||s.start<p.day_start_minute||s.end>p.day_end_minute||s.start>=s.end{return None;}
    let segments=match(s.break_start,s.break_end){
        (None,None)=>vec![vec![s.start,s.end]],
        (Some(a),Some(b)) if s.start<a&&a<b&&b<s.end=>vec![vec![s.start,a],vec![b,s.end]],
        _=>return None,
    };
    if segments.iter().any(|s|p.breaks.iter().any(|b|s[0]<b[1]&&b[0]<s[1])){return None;}
    let teaching:i64=segments.iter().map(|s|s[1]-s[0]).sum();
    if teaching!=s.theory*p.theory_minutes_per_credit+s.practical*p.practical_minutes_per_credit{return None;}
    let id=format!("M_R_{}_{}_{}_{}_{}_{}",s.theory,s.practical,s.start,s.end,s.break_start.unwrap_or(-1),s.break_end.unwrap_or(-1));
    Some(json!({"term":term,"id":id,"theoryCredits":s.theory,"practicalCredits":s.practical,
        "startMinute":s.start,"endMinute":s.end,"breakStartMinute":s.break_start,"breakEndMinute":s.break_end,
        "segments":segments,"teachingMinutes":teaching,"occupiedMinutes":s.end-s.start,"provisional":true}))
}
pub(super) async fn load_profile(tx:&mut db::Transaction<'_>,term:&str)->laravel::Result<Option<Profile>>{
    let raw=tx.query("SELECT profile FROM timing_profiles WHERE term=?").bind(term).scalar::<String>().await?;
    if let Some(raw)=raw {
        let p:Profile=serde_json::from_str(&raw)?;
        laravel::abort_unless(valid_profile(&p),409)?;
        Ok(Some(p))
    }else{Ok(None)}
}
async fn audit(tx:&mut db::Transaction<'_>,expected:i64,term:&str,actor:&str,kind:&str,record:&str,after:&Value)->laravel::Result<()>{
    let changed=tx.query("UPDATE workspace_revision SET revision=revision+1 WHERE id=1 AND revision=?").bind(expected).update().await?;
    laravel::abort_unless(changed==1,409)?;
    tx.query("INSERT INTO timing_audit VALUES(?,?,?,?,?,?,unixepoch())").bind(expected+1).bind(term).bind(actor).bind(kind).bind(record).bind(serde_json::to_string(after)?).insert().await?;
    Ok(())
}
pub(super) async fn create_profile(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:ProfileCommand=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&valid_profile(&input.profile),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(load_profile(tx,&input.term).await?.is_none(),409)?;
        tx.query("INSERT INTO timing_profiles VALUES(?,?)").bind(&input.term).bind(serde_json::to_string(&input.profile)?).insert().await?;
        let after=profile_value(&input.term,&input.profile);
        audit(tx,input.expected_revision,&input.term,&actor,"profile",&input.term,&after).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn create_slot(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:SlotCommand=request.parse()?;
    laravel::abort_unless(term_valid(&input.term),422)?;
    let s=Slot{theory:input.theory_credits,practical:input.practical_credits,start:input.start_minute,end:input.end_minute,break_start:input.break_start_minute,break_end:input.break_end_minute};
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        let p=load_profile(tx,&input.term).await?;
        laravel::abort_unless(p.is_some(),409)?;
        let after=slot_value(&input.term,&s,&p.expect("profile"));
        laravel::abort_unless(after.is_some(),422)?;
        let after=after.expect("validated");
        let id=after["id"].as_str().expect("id");
        laravel::abort_unless(tx.query("SELECT count(*) FROM timing_slots WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(104)<104,409)?;
        laravel::abort_unless(tx.query("SELECT id FROM timing_slots WHERE term=? AND id=?").bind(&input.term).bind(id).select_one().await?.is_none(),409)?;
        tx.query("INSERT INTO timing_slots VALUES(?,?,?,?,?,?,?,?)").bind(&input.term).bind(id).bind(s.theory).bind(s.practical).bind(s.start).bind(s.end).bind(s.break_start).bind(s.break_end).insert().await?;
        audit(tx,input.expected_revision,&input.term,&actor,"slot",id,&after).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) async fn read(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Read=request.parse()?;
    laravel::abort_unless(term_valid(&input.term),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        let row=tx.query("SELECT archived FROM terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(row.is_some(),404)?;
        let archived=row.expect("checked").try_get::<i64>("archived")?==1;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        let p=load_profile(tx,&input.term).await?;
        let mut slots=Vec::new();
        if let Some(p)=p.as_ref(){
            for row in tx.query("SELECT id,theory,practical,start_minute,end_minute,break_start,break_end FROM timing_slots WHERE term=? ORDER BY id").bind(&input.term).select().await?{
                let s=Slot{theory:row.try_get("theory")?,practical:row.try_get("practical")?,start:row.try_get("start_minute")?,end:row.try_get("end_minute")?,break_start:row.try_get("break_start")?,break_end:row.try_get("break_end")?};
                let after=slot_value(&input.term,&s,p);
                laravel::abort_unless(after.as_ref().and_then(|v|v["id"].as_str())==Some(row.try_get::<String>("id")?.as_str()),409)?;
                slots.push(after.expect("checked"));
            }
        }
        Ok(json!({"revision":revision,"term":input.term,"archived":archived,"profile":p.as_ref().map(|p|profile_value(&input.term,p)),"slots":slots}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

// Reconstruct and validate timing state independently from persisted audit payloads.
pub(super) fn validate_snapshot(tables:&BTreeMap<String,Vec<Vec<Value>>>)->laravel::Result<()> {
    let mut profiles=BTreeMap::new();let mut expected=BTreeMap::<(String,String,String),Value>::new();
    for row in &tables["timing_profiles"]{
        let term=row[0].as_str().unwrap_or_default();
        let p:Profile=serde_json::from_str(row[1].as_str().unwrap_or_default())?;
        laravel::abort_unless(term_valid(term)&&valid_profile(&p),409)?;
        expected.insert((term.to_owned(),"profile".to_owned(),term.to_owned()),profile_value(term,&p));
        laravel::abort_unless(profiles.insert(term.to_owned(),p).is_none(),409)?;
    }
    let mut counts=BTreeMap::<String,usize>::new();
    for row in &tables["timing_slots"]{
        let term=row[0].as_str().unwrap_or_default();let id=row[1].as_str().unwrap_or_default();
        let p=profiles.get(term);
        laravel::abort_unless(p.is_some()&&row[2..6].iter().all(|v|v.as_i64().is_some()),409)?;
        let s=Slot{theory:row[2].as_i64().unwrap(),practical:row[3].as_i64().unwrap(),start:row[4].as_i64().unwrap(),end:row[5].as_i64().unwrap(),break_start:serde_json::from_value(row[6].clone())?,break_end:serde_json::from_value(row[7].clone())?};
        let after=slot_value(term,&s,p.expect("checked"));
        laravel::abort_unless(after.as_ref().and_then(|v|v["id"].as_str())==Some(id),409)?;
        laravel::abort_unless(expected.insert((term.to_owned(),"slot".to_owned(),id.to_owned()),after.expect("checked")).is_none(),409)?;
        let count=counts.entry(term.to_owned()).or_default();*count+=1;
        laravel::abort_unless(*count<=104,409)?;
    }
    for row in &tables["timing_audit"]{
        let key=(row[1].as_str().unwrap_or_default().to_owned(),row[3].as_str().unwrap_or_default().to_owned(),row[4].as_str().unwrap_or_default().to_owned());
        let after:Value=serde_json::from_str(row[5].as_str().unwrap_or_default())?;
        laravel::abort_unless(expected.remove(&key)==Some(after),409)?;
    }
    laravel::abort_unless(expected.is_empty(),409)?;
    Ok(())
}

pub(super) fn synthetic_profile()->Value{
    json!({"theoryMinutesPerCredit":50,"practicalMinutesPerCredit":100,"dayStartMinute":480,"dayEndMinute":1110,
        "days":["Saturday","Sunday"],"breaks":[[730,760]],"requireRoom":false,"requireConfirmedRoom":false,"requireKnownCapacity":false})
}
#[tokio::test]
async fn explicit_provisional_timing_and_atomic_denials()->laravel::Result<()> {
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;
    let token=accounts::login_token(&app,"root",&secret).await;
    for (revision,name) in [(0,"First"),(1,"Second")] {
        browser(&app,"/research/v1/academic/term/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":revision,"name":name})).await.assert_ok();
    }
    let profile="/research/v1/timing/profile/create";let slot="/research/v1/timing/slot/create";let read="/research/v1/timing/read";
    let p=|rev:i64,term:&str,profile:Value|json!({"expectedRevision":rev,"term":term,"profile":profile});
    let s=|rev:i64,theory:i64,practical:i64,start:i64,end:i64,a:Option<i64>,b:Option<i64>|json!({"expectedRevision":rev,"term":"T-R-1","theoryCredits":theory,"practicalCredits":practical,"startMinute":start,"endMinute":end,"breakStartMinute":a,"breakEndMinute":b});
    browser(&app,read).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-1"})).await.assert_ok().assert_exact_json(json!({"revision":2,"term":"T-R-1","archived":false,"profile":null,"slots":[]}));
    browser(&app,slot).cookie(SESSION_COOKIE,&token).json(s(2,1,1,660,840,Some(730),Some(760))).await.assert_status(409);
    let mut bad=synthetic_profile();bad["days"]=json!(["Saturday","Saturday"]);
    browser(&app,profile).cookie(SESSION_COOKIE,&token).json(p(2,"T-R-1",bad)).await.assert_status(422);
    browser(&app,profile).cookie(SESSION_COOKIE,&token).json(p(2,"T-R-1",synthetic_profile())).await.assert_ok();
    browser(&app,profile).cookie(SESSION_COOKIE,&token).json(p(3,"T-R-1",synthetic_profile())).await.assert_status(409);
    for invalid in [s(3,3,0,480,630,None,None),s(3,1,1,660,840,None,None),s(3,1,1,660,810,None,None),s(3,1,1,660,840,Some(730),None),s(3,1,1,470,620,None,None)]{
        browser(&app,slot).cookie(SESSION_COOKIE,&token).json(invalid).await.assert_status(422);
    }
    browser(&app,slot).cookie(SESSION_COOKIE,&token).json(s(3,1,1,660,840,Some(730),Some(760))).await.assert_ok().assert_json(json!({"revision":4,"result":{"segments":[[660,730],[760,840]],"teachingMinutes":150,"occupiedMinutes":180,"provisional":true}}));
    browser(&app,slot).cookie(SESSION_COOKIE,&token).json(s(4,1,1,660,840,Some(730),Some(760))).await.assert_status(409);
    db.query("CREATE TRIGGER reject_timing BEFORE INSERT ON timing_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    browser(&app,slot).cookie(SESSION_COOKIE,&token).json(s(4,4,0,480,680,None,None)).await.assert_status(500);
    assert_eq!(db.query("SELECT count(*) FROM timing_slots").scalar::<i64>().await?,Some(1));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(4));
    db.query("DROP TRIGGER reject_timing").statement().await?;
    browser(&app,slot).cookie(SESSION_COOKIE,&token).json(s(4,4,0,480,680,None,None)).await.assert_ok();
    browser(&app,"/research/v1/academic/term/archive").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":5,"term":"T-R-1"})).await.assert_ok();
    browser(&app,slot).cookie(SESSION_COOKIE,&token).json(s(6,0,1,480,580,None,None)).await.assert_status(403);
    browser(&app,read).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-2"})).await.assert_ok().assert_exact_json(json!({"revision":6,"term":"T-R-2","archived":false,"profile":null,"slots":[]}));
    assert_eq!(db.query("SELECT count(*) FROM timing_slots").scalar::<i64>().await?,Some(2));
    assert_eq!(db.query("SELECT count(*) FROM timing_audit").scalar::<i64>().await?,Some(3));
    db.close().await;Ok(())
}


// Generate only from an explicit validated profile. At most 1439 teaching minutes per day;
// linear in the day length, no unbounded candidate cross product.
fn theory_patterns(p:&Profile,credits:i64)->Vec<Value>{
    if !valid_profile(p)||!(1..=3).contains(&credits){return Vec::new();}
    let required=(credits*p.theory_minutes_per_credit) as usize;
    let minutes:Vec<i64>=(p.day_start_minute..p.day_end_minute)
        .filter(|m|!p.breaks.iter().any(|b|b[0]<=*m&&*m<b[1])).collect();
    let mut result=Vec::new();
    for chunk in minutes.chunks_exact(required){
        let start=chunk[0];let end=chunk[chunk.len()-1]+1;
        let mut segments=Vec::<Vec<i64>>::new();
        for m in chunk{
            if let Some(last)=segments.last_mut(){if last[1]==*m{last[1]+=1;continue;}}
            segments.push(vec![*m,*m+1]);
        }
        let id=format!("T{}_{:02}{:02}",credits,start/60,start%60);
        result.push(json!({"id":id,"theoryCredits":credits,"practicalCredits":0,"startMinute":start,"endMinute":end,
            "segments":segments,"teachingMinutes":required,"occupiedMinutes":end-start}));
    }
    result
}
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct TheoryPreview {expected_revision:i64,term:String,credits:i64}
pub(super) async fn theory_preview(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:TheoryPreview=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&(0..MAX_REV).contains(&input.expected_revision)&&(1..=3).contains(&input.credits),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        laravel::abort_unless(revision==input.expected_revision,409)?;
        let term=tx.query("SELECT archived FROM terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(term.is_some(),404)?;
        let archived=term.expect("term").try_get::<i64>("archived")?==1;
        let p=load_profile(tx,&input.term).await?;
        laravel::abort_unless(p.is_some(),409)?;
        let p=p.expect("profile");
        Ok(json!({"scope":"theory-preview-only","revision":revision,"term":input.term,"archived":archived,
            "credits":input.credits,"days":p.days,"provisional":true,"persisted":false,"slots":theory_patterns(&p,input.credits)}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

#[test]
fn shared_theory_patterns_and_multi_break_extension(){
    let f:Value=serde_json::from_str(include_str!("../../../../contracts/theory-slot-preview/v1/cases.json")).expect("fixture");
    let cases=f["cases"].as_array().expect("cases");assert_eq!(cases.len(),54);
    for c in cases{
        let mut p:Profile=serde_json::from_value(synthetic_profile()).expect("profile");
        p.day_start_minute=c["start"].as_i64().unwrap();p.day_end_minute=c["end"].as_i64().unwrap();
        p.theory_minutes_per_credit=c["minutesPerCredit"].as_i64().unwrap();
        p.breaks=serde_json::from_value(c["breaks"].clone()).unwrap();
        assert_eq!(json!(theory_patterns(&p,c["credits"].as_i64().unwrap())),c["expected"],"case {c}");
    }
    let mut p:Profile=serde_json::from_value(synthetic_profile()).expect("profile");
    p.day_start_minute=480;p.day_end_minute=720;p.breaks=vec![vec![540,550],vec![600,620]];
    let a=theory_patterns(&p,3);
    assert_eq!(a.len(),1);
    assert_eq!(a[0],json!({"id":"T3_0800","theoryCredits":3,"practicalCredits":0,"startMinute":480,"endMinute":660,
        "segments":[[480,540],[550,600],[620,660]],"teachingMinutes":150,"occupiedMinutes":180}));
}
#[tokio::test]
async fn theory_preview_is_revision_pinned_and_never_persists()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;let token=accounts::login_token(&app,"root",&secret).await;
    browser(&app,"/research/v1/academic/term/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":0,"name":"First"})).await.assert_ok();
    let route="/research/v1/timing/theory-preview";
    let c=|rev:i64,credits:i64|json!({"expectedRevision":rev,"term":"T-R-1","credits":credits});
    browser(&app,route).json(c(1,1)).await.assert_status(401);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(c(1,1)).await.assert_status(409);
    browser(&app,"/research/v1/timing/profile/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":1,"term":"T-R-1","profile":synthetic_profile()})).await.assert_ok();
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(c(1,2)).await.assert_status(409);
    browser(&app,route).cookie(SESSION_COOKIE,&token).json(c(2,4)).await.assert_status(422);
    let p:Profile=serde_json::from_value(synthetic_profile())?;
    for credits in 1..=3{
        browser(&app,route).cookie(SESSION_COOKIE,&token).json(c(2,credits)).await.assert_ok().assert_exact_json(json!({
            "scope":"theory-preview-only","revision":2,"term":"T-R-1","archived":false,"credits":credits,
            "days":["Saturday","Sunday"],"provisional":true,"persisted":false,"slots":theory_patterns(&p,credits)}));
    }
    assert_eq!(db.query("SELECT count(*) FROM timing_slots").scalar::<i64>().await?,Some(0));
    assert_eq!(db.query("SELECT count(*) FROM timing_audit").scalar::<i64>().await?,Some(1));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(2));
    db.close().await;Ok(())
}
