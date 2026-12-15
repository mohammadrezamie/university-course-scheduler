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
fn stored_slot_value(term:&str,id:&str,s:&Slot,p:&Profile)->Option<Value>{
    if s.practical==0&&(1..=3).contains(&s.theory){
        if s.break_start.is_some()||s.break_end.is_some(){return None;}
        let mut v=selected_pattern(p,s.theory,id)?;
        if v["startMinute"]!=s.start||v["endMinute"]!=s.end{return None;}
        v["term"]=json!(term);v["provisional"]=json!(true);v["source"]=json!("generated");
        Some(v)
    }else{
        let v=slot_value(term,s,p)?;
        (v["id"].as_str()==Some(id)).then_some(v)
    }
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
                let id=row.try_get::<String>("id")?;
                let after=stored_slot_value(&input.term,&id,&s,p);
                laravel::abort_unless(after.is_some(),409)?;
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
        let after=stored_slot_value(term,id,&s,p.expect("checked"));
        laravel::abort_unless(after.is_some(),409)?;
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
fn pattern_minutes(p:&Profile,credits:i64)->Option<(Vec<i64>,usize)>{
    if !valid_profile(p)||!(1..=3).contains(&credits){return None;}
    let required=(credits*p.theory_minutes_per_credit) as usize;
    let minutes=(p.day_start_minute..p.day_end_minute)
        .filter(|m|!p.breaks.iter().any(|b|b[0]<=*m&&*m<b[1])).collect();
    Some((minutes,required))
}
fn pattern_id(credits:i64,start:i64)->String{format!("T{}_{:02}{:02}",credits,start/60,start%60)}
fn pattern_value(credits:i64,chunk:&[i64])->Value{
    let start=chunk[0];let end=chunk[chunk.len()-1]+1;
    let mut segments=Vec::<Vec<i64>>::new();
    for m in chunk{
        if let Some(last)=segments.last_mut(){if last[1]==*m{last[1]+=1;continue;}}
        segments.push(vec![*m,*m+1]);
    }
    json!({"id":pattern_id(credits,start),"theoryCredits":credits,"practicalCredits":0,
        "startMinute":start,"endMinute":end,"segments":segments,"teachingMinutes":chunk.len(),"occupiedMinutes":end-start})
}
fn theory_patterns(p:&Profile,credits:i64)->Vec<Value>{
    let Some((minutes,required))=pattern_minutes(p,credits)else{return Vec::new();};
    minutes.chunks_exact(required).map(|c|pattern_value(credits,c)).collect()
}
fn selected_pattern(p:&Profile,credits:i64,id:&str)->Option<Value>{
    let (minutes,required)=pattern_minutes(p,credits)?;
    minutes.chunks_exact(required).find(|c|pattern_id(credits,c[0])==id).map(|c|pattern_value(credits,c))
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

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct PersistTheory {expected_revision:i64,term:String,credits:i64,id:String}
pub(super) async fn persist_theory(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:PersistTheory=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.id)&&(1..=3).contains(&input.credits),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        let p=load_profile(tx,&input.term).await?;
        laravel::abort_unless(p.is_some(),409)?;
        let p=p.expect("profile");
        let v=selected_pattern(&p,input.credits,&input.id);
        laravel::abort_unless(v.is_some(),422)?;
        let v=v.expect("pattern");
        let s=Slot{theory:input.credits,practical:0,start:v["startMinute"].as_i64().expect("start"),end:v["endMinute"].as_i64().expect("end"),break_start:None,break_end:None};
        let after=stored_slot_value(&input.term,&input.id,&s,&p).expect("pattern");
        laravel::abort_unless(tx.query("SELECT count(*) FROM timing_slots WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(104)<104,409)?;
        laravel::abort_unless(tx.query("SELECT id FROM timing_slots WHERE term=? AND id=?").bind(&input.term).bind(&input.id).select_one().await?.is_none(),409)?;
        tx.query("INSERT INTO timing_slots VALUES(?,?,?,?,?,?,NULL,NULL)").bind(&input.term).bind(&input.id).bind(s.theory).bind(s.practical).bind(s.start).bind(s.end).insert().await?;
        audit(tx,input.expected_revision,&input.term,&actor,"slot",&input.id,&after).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

#[tokio::test]
async fn forward_migration_preserves_existing_sections_and_enables_generated_theory()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;
    let old=app_schema(dir.path(),true,11);old.command("migrate").await.assert_successful();
    let db=connection(&old).await?;
    assert_eq!(db.query("SELECT count(*) FROM migrations").scalar::<i64>().await?,Some(11));
    // Current seed handlers count all audit families; this empty fixture-only table is removed before upgrade.
    db.query("CREATE TABLE cohort_audit (revision INTEGER PRIMARY KEY)").statement().await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;let token=accounts::login_token(&old,"root",&secret).await;
    let mut rev=sections::seed_world(&old,&token).await;
    let first="M_R_1_1_660_840_730_760";
    let c=|rev:i64,inst:&str,slot:&str|json!({"expectedRevision":rev,"term":"T-R-1","course":"C","instructor":inst,"day":"Saturday","slot":slot,"room":"R"});
    // Populate original schema representation; current handlers require v13.
    for cancelled in [true,false]{
        let id=format!("S-R-{}",rev+1);
        let before=json!({"term":"T-R-1","id":id,"course":"C","instructor":"I","day":"Saturday","slot":first,"room":"R","state":"draft","revision":1});
        db.query("INSERT INTO draft_sections VALUES('T-R-1',?,'C','I','Saturday',?,'R','draft',1)").bind(&id).bind(first).insert().await?;
        rev+=1;
        db.query("INSERT INTO section_audit VALUES(?,'T-R-1',?,'synthetic-root','create','null',?,unixepoch())").bind(rev).bind(&id).bind(serde_json::to_string(&before)?).insert().await?;
        if cancelled{
            let mut after=before.clone();after["state"]=json!("cancelled");after["revision"]=json!(2);
            db.query("UPDATE draft_sections SET state='cancelled',revision=2 WHERE id=?").bind(&id).update().await?;
            rev+=1;
            db.query("INSERT INTO section_audit VALUES(?,'T-R-1',?,'synthetic-root','cancel',?,?,unixepoch())").bind(rev).bind(&id).bind(serde_json::to_string(&before)?).bind(serde_json::to_string(&after)?).insert().await?;
        }
    }
    db.query("UPDATE workspace_revision SET revision=? WHERE id=1").bind(rev).update().await?;
    let slots_sql="SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,id,theory,practical,start_minute,end_minute,break_start,break_end) AS row_json FROM timing_slots ORDER BY term,id)";
    let sections_sql="SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,id,course,instructor,day,slot,room,state,revision) AS row_json FROM draft_sections ORDER BY term,id)";
    let audit_sql="SELECT json_group_array(json(row_json)) FROM (SELECT json_array(revision,term,section,actor,operation,before_value,after_value,at) AS row_json FROM section_audit ORDER BY revision)";
    // Query APIs take static strings; these are fixed local constants.
    let old_slots=db.query(slots_sql).scalar::<String>().await?;
    let old_sections=db.query(sections_sql).scalar::<String>().await?;
    let old_audit=db.query(audit_sql).scalar::<String>().await?;
    db.query("DROP TABLE cohort_audit").statement().await?;
    db.close().await;drop(old);
    let intermediate=app_schema(dir.path(),false,12);intermediate.command("migrate").await.assert_successful();
    let db=connection(&intermediate).await?;
    assert_eq!(db.query("SELECT count(*) FROM migrations").scalar::<i64>().await?,Some(12));
    assert_eq!(db.query(sections_sql).scalar::<String>().await?,old_sections);
    assert_eq!(db.query(audit_sql).scalar::<String>().await?,old_audit);
    db.close().await;drop(intermediate);
    let new=app(dir.path(),false);new.command("migrate").await.assert_successful();new.command("migrate").await.assert_successful();
    let db=connection(&new).await?;
    assert_eq!(db.query("SELECT count(*) FROM migrations").scalar::<i64>().await?,Some(14));
    assert_eq!(db.query("SELECT count(*) FROM draft_sections WHERE locked=1").scalar::<i64>().await?,Some(0));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    assert_eq!(db.query(slots_sql).scalar::<String>().await?,old_slots);
    assert_eq!(db.query(sections_sql).scalar::<String>().await?,old_sections);
    assert_eq!(db.query(audit_sql).scalar::<String>().await?,old_audit);
    assert!(db.query("PRAGMA foreign_key_check").select_one().await?.is_none());
    let token=accounts::login_token(&new,"root",&secret).await;
    let persist="/research/v1/timing/theory-persist";
    let p=|rev:i64,id:&str|json!({"expectedRevision":rev,"term":"T-R-1","credits":2,"id":id});
    browser(&new,persist).json(p(rev,"T2_0800")).await.assert_status(401);
    browser(&new,persist).cookie(SESSION_COOKIE,&token).json(p(rev-1,"T2_0800")).await.assert_status(409);
    browser(&new,persist).cookie(SESSION_COOKIE,&token).json(p(rev,"T2_0801")).await.assert_status(422);
    browser(&new,"/research/v1/timing/slot/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1","theoryCredits":2,"practicalCredits":0,"startMinute":480,"endMinute":580})).await.assert_status(422);
    db.query("CREATE TRIGGER reject_generated BEFORE INSERT ON timing_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    browser(&new,persist).cookie(SESSION_COOKIE,&token).json(p(rev,"T2_0800")).await.assert_status(500);
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    assert_eq!(db.query("SELECT count(*) FROM timing_slots WHERE id='T2_0800'").scalar::<i64>().await?,Some(0));
    db.query("DROP TRIGGER reject_generated").statement().await?;
    browser(&new,persist).cookie(SESSION_COOKIE,&token).json(p(rev,"T2_0800")).await.assert_ok().assert_json(json!({"result":{"id":"T2_0800","source":"generated","segments":[[480,580]],"provisional":true}}));rev+=1;
    browser(&new,persist).cookie(SESSION_COOKIE,&token).json(p(rev,"T2_0800")).await.assert_status(409);
    let mut setup=vec![
        ("/research/v1/catalog/course/create",json!({"term":"T-R-1","id":"E","name":"Synthetic","theoryCredits":2,"practicalCredits":0})),
        ("/research/v1/planning/eligibility/save",json!({"term":"T-R-1","course":"E","instructor":"J","status":"تأییدشده"})),
        ("/research/v1/planning/availability/save",json!({"term":"T-R-1","instructor":"J","day":"Saturday","startMinute":480,"endMinute":580,"status":"تأییدشده"})),
        ("/research/v1/resources/room/create",json!({"term":"T-R-1","id":"T","name":"Synthetic","kind":"theory","capacity":30})),
        ("/research/v1/resources/availability/save",json!({"term":"T-R-1","room":"T","day":"Saturday","startMinute":480,"endMinute":580,"status":"تأییدشده"})),
        ("/research/v1/resources/expected-size/save",json!({"term":"T-R-1","course":"E","expectedSize":20})),
    ];
    for (route,input) in &mut setup{
        input["expectedRevision"]=json!(rev);browser(&new,route).cookie(SESSION_COOKIE,&token).json(input.clone()).await.assert_ok();rev+=1;
    }
    browser(&new,"/research/v1/sections/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":rev,"term":"T-R-1","course":"E","instructor":"J","day":"Saturday","slot":"T2_0800","room":"T"})).await.assert_ok().assert_json(json!({"committed":true}));rev+=1;
    browser(&new,"/research/v1/timing/read").cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-1"})).await.assert_ok().assert_json(json!({"revision":rev}));
    assert_eq!(db.query("SELECT count(*) FROM draft_sections").scalar::<i64>().await?,Some(3));
    assert_eq!(db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(4));
    assert!(db.query("PRAGMA foreign_key_check").select_one().await?.is_none());
    db.close().await;Ok(())
}
