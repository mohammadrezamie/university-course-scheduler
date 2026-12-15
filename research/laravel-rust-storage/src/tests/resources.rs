// Explicit room/resource inputs. No booking, approval or live academic policy.
use super::*;
use std::collections::BTreeMap;
fn day(s:&str)->bool{matches!(s,"Saturday"|"Sunday"|"Monday"|"Tuesday"|"Wednesday"|"Thursday"|"Friday")}
fn status(s:&str)->bool{matches!(s,"تأییدشده"|"تأیید آزمایشی"|"نامشخص")}
fn bounded(v:&Value,min:i64,max:i64)->Option<i64>{v.as_i64().filter(|n|(min..=max).contains(n))}
fn record_key(kind:&str,v:&Value)->Option<String>{
    let o=v.as_object()?;
    let term=v.get("term")?.as_str()?;
    if !term_valid(term){return None;}
    let id=|k:&str|v.get(k)?.as_str().filter(|s|term_valid(s));
    let key=match kind {
        "room" if o.len()==5=>{
            let name=v.get("name")?.as_str()?;
            if name.is_empty()||name.encode_utf16().count()>250||name.chars().any(|c|c<='\u{001f}')||!matches!(v.get("kind")?.as_str()?,"theory"|"practical"|"mixed"){return None;}
            if !v.get("capacity")?.is_null(){bounded(v.get("capacity")?,0,100000)?;}
            json!([id("id")?])
        },
        "availability" if o.len()==6=>{
            let d=v.get("day")?.as_str().filter(|s|day(s))?;
            v.get("status")?.as_str().filter(|s|status(s))?;
            let a=bounded(v.get("startMinute")?,0,1439)?;let b=bounded(v.get("endMinute")?,0,1439)?;
            if a>=b{return None;}json!([id("room")?,d,a,b])
        },
        "size" if o.len()==3=>{if !v.get("expectedSize")?.is_null(){bounded(v.get("expectedSize")?,1,100000)?;}json!([id("course")?])},
        _=>return None,
    };
    serde_json::to_string(&key).ok()
}
async fn finish(tx:&mut db::Transaction<'_>,expected:i64,term:&str,actor:&str,kind:&str,before:Value,after:Value)->laravel::Result<()>{
    let key=record_key(kind,&after);laravel::abort_unless(key.is_some(),422)?;
    laravel::abort_unless(tx.query("UPDATE workspace_revision SET revision=revision+1 WHERE id=1 AND revision=?").bind(expected).update().await?==1,409)?;
    tx.query("INSERT INTO resource_audit VALUES(?,?,?,?,?,?,?,unixepoch())").bind(expected+1).bind(term).bind(actor).bind(kind).bind(key.expect("checked")).bind(serde_json::to_string(&before)?).bind(serde_json::to_string(&after)?).insert().await?;
    Ok(())
}

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Room {expected_revision:i64,term:String,id:String,name:String,kind:String,capacity:Option<i64>}
pub(super) async fn room(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Room=request.parse()?;
    let name=catalog::text(&input.name,true)?;
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.id)&&matches!(input.kind.as_str(),"theory"|"practical"|"mixed")&&input.capacity.is_none_or(|n|(0..=100000).contains(&n)),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;

        let previous=tx.query("SELECT json_object('term',term,'id',id,'name',name,'kind',kind,'capacity',capacity) FROM resource_rooms WHERE term=? AND id=?").bind(&input.term).bind(&input.id).scalar::<String>().await?;
        laravel::abort_unless(previous.is_none(),409)?;
        if previous.is_none(){laravel::abort_unless(tx.query("SELECT count(*) FROM resource_rooms WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(2000)<2000,409)?;}
        let before:Value=serde_json::from_str(previous.as_deref().unwrap_or("null"))?;
        tx.query("INSERT INTO resource_rooms(term,id,name,kind,capacity) VALUES(?,?,?,?,?)").bind(&input.term).bind(&input.id).bind(&name).bind(&input.kind).bind(input.capacity).insert().await?;
        let after=json!({"term":input.term,"id":input.id,"name":name,"kind":input.kind,"capacity":input.capacity});
        finish(tx,input.expected_revision,&input.term,&actor,"room",before,after.clone()).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}


#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Availability {expected_revision:i64,term:String,room:String,day:String,start_minute:i64,end_minute:i64,status:String}
pub(super) async fn availability(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Availability=request.parse()?;
    
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.room)&&day(&input.day)&&status(&input.status)&&(0..=1439).contains(&input.start_minute)&&(0..=1439).contains(&input.end_minute)&&input.start_minute<input.end_minute,422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT id FROM resource_rooms WHERE term=? AND id=?").bind(&input.term).bind(&input.room).select_one().await?.is_some(),404)?;
        let previous=tx.query("SELECT json_object('term',term,'room',room,'day',day,'startMinute',start_minute,'endMinute',end_minute,'status',status) FROM resource_availability WHERE term=? AND room=? AND day=? AND start_minute=? AND end_minute=?").bind(&input.term).bind(&input.room).bind(&input.day).bind(input.start_minute).bind(input.end_minute).scalar::<String>().await?;
        
        if previous.is_none(){laravel::abort_unless(tx.query("SELECT count(*) FROM resource_availability WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(20000)<20000,409)?;}
        let before:Value=serde_json::from_str(previous.as_deref().unwrap_or("null"))?;
        tx.query("INSERT INTO resource_availability(term,room,day,start_minute,end_minute,status) VALUES(?,?,?,?,?,?) ON CONFLICT(term,room,day,start_minute,end_minute) DO UPDATE SET status=excluded.status").bind(&input.term).bind(&input.room).bind(&input.day).bind(input.start_minute).bind(input.end_minute).bind(&input.status).insert().await?;
        let after=json!({"term":input.term,"room":input.room,"day":input.day,"startMinute":input.start_minute,"endMinute":input.end_minute,"status":input.status});
        finish(tx,input.expected_revision,&input.term,&actor,"availability",before,after.clone()).await?;
        Ok(json!({"revision":input.expected_revision+1,"result":after}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}


#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Size {expected_revision:i64,term:String,course:String,expected_size:Option<i64>}
pub(super) async fn size(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Size=request.parse()?;
    
    laravel::abort_unless(term_valid(&input.term)&&term_valid(&input.course)&&input.expected_size.is_none_or(|n|(1..=100000).contains(&n)),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        let actor=academic::begin(tx,&token,input.expected_revision).await?;
        academic::named_active(tx,&input.term).await?;
        laravel::abort_unless(tx.query("SELECT id FROM catalog_courses WHERE term=? AND id=?").bind(&input.term).bind(&input.course).select_one().await?.is_some(),404)?;
        let previous=tx.query("SELECT json_object('term',term,'course',course,'expectedSize',expected_size) FROM resource_expected_sizes WHERE term=? AND course=?").bind(&input.term).bind(&input.course).scalar::<String>().await?;
        
        if previous.is_none(){laravel::abort_unless(tx.query("SELECT count(*) FROM resource_expected_sizes WHERE term=?").bind(&input.term).scalar::<i64>().await?.unwrap_or(10000)<10000,409)?;}
        let before:Value=serde_json::from_str(previous.as_deref().unwrap_or("null"))?;
        tx.query("INSERT INTO resource_expected_sizes(term,course,expected_size) VALUES(?,?,?) ON CONFLICT(term,course) DO UPDATE SET expected_size=excluded.expected_size").bind(&input.term).bind(&input.course).bind(input.expected_size).insert().await?;
        let after=json!({"term":input.term,"course":input.course,"expectedSize":input.expected_size});
        finish(tx,input.expected_revision,&input.term,&actor,"size",before,after.clone()).await?;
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
        let mut room=Vec::<Value>::new();
        for row in tx.query("SELECT json_object('term',term,'id',id,'name',name,'kind',kind,'capacity',capacity) AS record FROM resource_rooms WHERE term=? ORDER BY id").bind(&input.term).select().await? {
            room.push(serde_json::from_str(&row.try_get::<String>("record")?)?);
        }
        let mut availability=Vec::<Value>::new();
        for row in tx.query("SELECT json_object('term',term,'room',room,'day',day,'startMinute',start_minute,'endMinute',end_minute,'status',status) AS record FROM resource_availability WHERE term=? ORDER BY room,day,start_minute,end_minute").bind(&input.term).select().await? {
            availability.push(serde_json::from_str(&row.try_get::<String>("record")?)?);
        }
        let mut size=Vec::<Value>::new();
        for row in tx.query("SELECT json_object('term',term,'course',course,'expectedSize',expected_size) AS record FROM resource_expected_sizes WHERE term=? ORDER BY course").bind(&input.term).select().await? {
            size.push(serde_json::from_str(&row.try_get::<String>("record")?)?);
        }
        Ok(json!({"revision":revision,"term":input.term,"archived":archived,"rooms":room,"availability":availability,"expectedSizes":size}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}
pub(super) fn validate_snapshot(tables:&BTreeMap<String,Vec<Vec<Value>>>)->laravel::Result<()>{
    let mut replay=BTreeMap::<(String,String,String),Value>::new();
    for row in &tables["resource_audit"]{
        let term=row[1].as_str().unwrap_or_default();let kind=row[3].as_str().unwrap_or_default();let key=row[4].as_str().unwrap_or_default();
        let before:Value=serde_json::from_str(row[5].as_str().unwrap_or_default())?;
        let after:Value=serde_json::from_str(row[6].as_str().unwrap_or_default())?;
        laravel::abort_unless(after["term"].as_str()==Some(term)&&record_key(kind,&after).as_deref()==Some(key),409)?;
        let k=(kind.to_owned(),term.to_owned(),key.to_owned());
        laravel::abort_unless(replay.get(&k).unwrap_or(&Value::Null)==&before&&(kind!="room"||before.is_null()),409)?;
        replay.insert(k,after);
    }
    let mut current=BTreeMap::<(String,String,String),Value>::new();
    let mut counts=BTreeMap::<String,usize>::new();
    for row in &tables["resource_rooms"]{
        let v=json!({"term":row[0],"id":row[1],"name":row[2],"kind":row[3],"capacity":row[4]});
        let key=record_key("room",&v);laravel::abort_unless(key.is_some(),409)?;
        let term=v["term"].as_str().expect("checked").to_owned();
        let count=counts.entry(term.clone()).or_default();*count+=1;laravel::abort_unless(*count<=2000,409)?;
        laravel::abort_unless(current.insert(("room".to_owned(),term,key.expect("checked")),v).is_none(),409)?;
    }
    let mut counts=BTreeMap::<String,usize>::new();
    for row in &tables["resource_availability"]{
        let v=json!({"term":row[0],"room":row[1],"day":row[2],"startMinute":row[3],"endMinute":row[4],"status":row[5]});
        let key=record_key("availability",&v);laravel::abort_unless(key.is_some(),409)?;
        let term=v["term"].as_str().expect("checked").to_owned();
        let count=counts.entry(term.clone()).or_default();*count+=1;laravel::abort_unless(*count<=20000,409)?;
        laravel::abort_unless(current.insert(("availability".to_owned(),term,key.expect("checked")),v).is_none(),409)?;
    }
    let mut counts=BTreeMap::<String,usize>::new();
    for row in &tables["resource_expected_sizes"]{
        let v=json!({"term":row[0],"course":row[1],"expectedSize":row[2]});
        let key=record_key("size",&v);laravel::abort_unless(key.is_some(),409)?;
        let term=v["term"].as_str().expect("checked").to_owned();
        let count=counts.entry(term.clone()).or_default();*count+=1;laravel::abort_unless(*count<=10000,409)?;
        laravel::abort_unless(current.insert(("size".to_owned(),term,key.expect("checked")),v).is_none(),409)?;
    }
    laravel::abort_unless(replay==current,409)?;
    Ok(())
}
#[tokio::test]
async fn resource_inputs_scope_capacity_history_and_rollback()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;let token=accounts::login_token(&app,"root",&secret).await;
    for (revision,name) in [(0,"First"),(1,"Second")]{
        browser(&app,"/research/v1/academic/term/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":revision,"name":name})).await.assert_ok();
    }
    browser(&app,"/research/v1/catalog/course/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":2,"term":"T-R-1","id":"C","name":"Synthetic","theoryCredits":1,"practicalCredits":1})).await.assert_ok();
    let room="/research/v1/resources/room/create";let avail="/research/v1/resources/availability/save";let size="/research/v1/resources/expected-size/save";let read="/research/v1/resources/read";
    let r=|rev:i64,term:&str,id:&str,kind:&str,capacity:Option<i64>|json!({"expectedRevision":rev,"term":term,"id":id,"name":"Synthetic","kind":kind,"capacity":capacity});
    let a=|rev:i64,term:&str,start:i64,end:i64,status:&str|json!({"expectedRevision":rev,"term":term,"room":"R1","day":"Saturday","startMinute":start,"endMinute":end,"status":status});
    let s=|rev:i64,n:Option<i64>|json!({"expectedRevision":rev,"term":"T-R-1","course":"C","expectedSize":n});
    browser(&app,room).json(r(3,"T-R-1","R1","mixed",None)).await.assert_status(401);
    browser(&app,room).cookie(SESSION_COOKIE,&token).json(r(3,"T-R-1","R1","mixed",Some(-1))).await.assert_status(422);
    browser(&app,room).cookie(SESSION_COOKIE,&token).json(r(3,"T-R-1","R1","mixed",None)).await.assert_ok();
    browser(&app,room).cookie(SESSION_COOKIE,&token).json(r(4,"T-R-1","R1","theory",Some(0))).await.assert_status(409);
    browser(&app,avail).cookie(SESSION_COOKIE,&token).json(a(4,"T-R-2",600,720,"تأییدشده")).await.assert_status(404);
    browser(&app,room).cookie(SESSION_COOKIE,&token).json(r(4,"T-R-2","R1","theory",Some(0))).await.assert_ok();
    browser(&app,avail).cookie(SESSION_COOKIE,&token).json(a(5,"T-R-1",600,599,"تأییدشده")).await.assert_status(422);
    browser(&app,avail).cookie(SESSION_COOKIE,&token).json(a(5,"T-R-1",600,720,"نامشخص")).await.assert_ok();
    browser(&app,avail).cookie(SESSION_COOKIE,&token).json(a(6,"T-R-1",600,720,"تأییدشده")).await.assert_ok();
    browser(&app,size).cookie(SESSION_COOKIE,&token).json(s(7,Some(0))).await.assert_status(422);
    browser(&app,size).cookie(SESSION_COOKIE,&token).json(s(7,None)).await.assert_ok();
    db.query("CREATE TRIGGER reject_resource BEFORE INSERT ON resource_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    browser(&app,size).cookie(SESSION_COOKIE,&token).json(s(8,Some(30))).await.assert_status(500);
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(8));
    db.query("DROP TRIGGER reject_resource").statement().await?;
    browser(&app,size).cookie(SESSION_COOKIE,&token).json(s(8,Some(30))).await.assert_ok();
    browser(&app,size).cookie(SESSION_COOKIE,&token).json(s(8,None)).await.assert_status(409);
    browser(&app,"/research/v1/academic/term/archive").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":9,"term":"T-R-1"})).await.assert_ok();
    browser(&app,size).cookie(SESSION_COOKIE,&token).json(s(10,None)).await.assert_status(403);
    browser(&app,read).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-1"})).await.assert_ok().assert_exact_json(json!({"revision":10,"term":"T-R-1","archived":true,"rooms":[{"term":"T-R-1","id":"R1","name":"Synthetic","kind":"mixed","capacity":null}],"availability":[{"term":"T-R-1","room":"R1","day":"Saturday","startMinute":600,"endMinute":720,"status":"تأییدشده"}],"expectedSizes":[{"term":"T-R-1","course":"C","expectedSize":30}]}));
    browser(&app,read).cookie(SESSION_COOKIE,&token).json(json!({"term":"T-R-2"})).await.assert_ok().assert_json(json!({"rooms":[{"term":"T-R-2","id":"R1","name":"Synthetic","kind":"theory","capacity":0}],"availability":[],"expectedSizes":[]}));
    assert_eq!(db.query("SELECT count(*) FROM resource_audit").scalar::<i64>().await?,Some(6));
    db.close().await;Ok(())
}
