// Shared scoped domain and route graph. No global legacy planner routes.
use super::*;
mod domain;
mod offerings;
mod offering_review;
mod components;
mod teaching;
mod commitments;
mod choices;
pub(crate) async fn validate_persisted_choices(tx:&mut db::Transaction<'_>)->laravel::Result<()>{choices::validate_persisted(tx).await}
mod policy;
pub(crate) async fn validate_persisted_policies(tx:&mut db::Transaction<'_>)->laravel::Result<()>{policy::validate_persisted(tx).await}
mod optimizer;
mod lifecycle;
mod account_lifecycle;
mod auth;
pub(crate) mod file_recovery;
mod report;
mod registration;
mod compensation;
mod finalization;
pub(crate) async fn validate_registration_finalizations(tx:&mut db::Transaction<'_>)->laravel::Result<()>{finalization::validate_persisted(tx).await}
mod semesters;
mod rooms;
pub(crate) async fn validate_room_classes(tx:&mut db::Transaction<'_>)->laravel::Result<()>{rooms::validate_persisted(tx).await}
pub(crate) async fn validate_term_semesters(tx:&mut db::Transaction<'_>)->laravel::Result<()>{semesters::validate_persisted(tx).await}
pub(crate) async fn validate_registration_history(tx:&mut db::Transaction<'_>)->laravel::Result<()>{registration::validate_persisted(tx).await}
mod legacy_archive;
#[cfg(test)]
db::migrations!(fn scope_migrations = "migrations-scoped");
#[cfg(not(test))]
fn scope_migrations() -> db::Migrations {
    crate::scoped_migrations::load()
}
const AUTH:&str="SELECT a.id,a.role FROM auth_accounts a JOIN members m ON m.id=a.id JOIN auth_sessions s ON s.account_id=a.id WHERE s.token_digest=? AND m.active=1 AND s.generation=a.generation AND s.expires_at>unixepoch()";
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Named { name:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Archive { term:String,expected_revision:i64 }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct Space { space:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Invite { space:String,expected_revision:i64,name:String,role:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Revoke { space:String,expected_revision:i64,target:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct CreateFile { space:String,term:String,expected_revision:i64,expected_term_revision:i64,name:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Cursor { space:String,term:String,revision:i64,term_revision:i64,after:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Page { space:String,term:String,expected_revision:i64,expected_term_revision:i64,limit:i64,cursor:Option<Cursor> }

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct ExistingGrant { space:String,expected_revision:i64,target:String,name:String,role:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields)]
struct FileKey { space:String,term:String,id:String }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct FileChange { space:String,term:String,id:String,expected_revision:i64,expected_term_revision:i64,expected_file_revision:i64,operation:String,name:Option<String> }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct HistoryCursor { space:String,revision:i64,after:i64 }
#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct HistoryPage { space:String,expected_revision:i64,limit:i64,cursor:Option<HistoryCursor> }

fn label(x:&str)->laravel::Result<String>{
    let s=x.trim_matches(js_space);
    laravel::abort_unless(!s.is_empty()&&s.encode_utf16().count()<=120&&!s.chars().any(|c|c.is_control()),422)?;
    Ok(s.to_owned())
}
fn reply(v:Value)->Response{Json(v).with_header("cache-control","no-store")}
async fn actor(tx:&mut db::Transaction<'_>,token:&str)->laravel::Result<(String,String)>{
    let row=tx.query(AUTH).bind(token).select_one().await?;
    laravel::abort_unless(row.is_some(),401)?;
    let row=row.expect("authenticated");Ok((row.try_get("id")?,row.try_get("role")?))
}
async fn writer(tx:&mut db::Transaction<'_>)->laravel::Result<()>{
    tx.query("UPDATE auth_throttle SET attempts=attempts WHERE id=1").update().await?;Ok(())
}
async fn access(tx:&mut db::Transaction<'_>,token:&str,space:&str)->laravel::Result<(String,String,i64)>{
    let (id,global)=actor(tx,token).await?;
    let row=tx.query("SELECT s.revision,CASE WHEN ?='root' THEN 'root' ELSE m.role END AS role FROM scope_spaces s LEFT JOIN scope_memberships m ON m.space=s.id AND m.actor=? AND m.active=1 WHERE s.id=? AND (?='root' OR m.actor IS NOT NULL)").bind(&global).bind(&id).bind(space).bind(&global).select_one().await?;
    laravel::abort_unless(row.is_some(),404)?;
    let row=row.expect("authorized scope");Ok((id,row.try_get("role")?,row.try_get("revision")?))
}
async fn event(tx:&mut db::Transaction<'_>,space:Option<&str>,term:Option<&str>,rev:i64,actor:&str,role:&str,op:&str,entity:&str,before:Value,after:Value)->laravel::Result<()>{
    if let (Some(space),Some(term))=(space,term){registration::guard_event(tx,space,term,op).await?;}
    let mut keys=std::collections::BTreeSet::new();
    if let Some(o)=before.as_object(){keys.extend(o.keys().cloned());}
    if let Some(o)=after.as_object(){keys.extend(o.keys().cloned());}
    let fields=keys.into_iter().filter(|k|before.get(k)!=after.get(k)).collect::<Vec<_>>();
    tx.query("INSERT INTO scope_events VALUES(?,?,?,?,?,?,?,?,?,?,?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))")
        .bind(accounts::random()).bind(space).bind(term).bind(rev).bind(actor).bind(role).bind(op).bind(entity)
        .bind(serde_json::to_string(&before)?).bind(serde_json::to_string(&after)?).bind(serde_json::to_string(&fields)?).insert().await?;Ok(())
}
async fn bump(tx:&mut db::Transaction<'_>,space:&str,actual:i64,expected:i64)->laravel::Result<i64>{
    laravel::abort_unless((1..MAX_REV).contains(&expected),422)?;
    laravel::abort_unless(actual==expected,409)?;
    let n=tx.query("UPDATE scope_spaces SET revision=revision+1 WHERE id=? AND revision=?").bind(space).bind(expected).update().await?;
    laravel::abort_unless(n==1,409)?;Ok(expected+1)
}
async fn create_space(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Named=request.parse()?;let name=label(&input.name)?;
    let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role)=actor(tx,&token).await?;laravel::abort_unless(role=="root",403)?;
        let id=accounts::random();let value=json!({"id":id,"name":name,"revision":1});
        tx.query("INSERT INTO scope_spaces VALUES(?,?,1)").bind(&id).bind(&name).insert().await?;
        event(tx,Some(&id),None,1,&actor,&role,"createWorkspace",&id,Value::Null,value.clone()).await?;
        Ok(value)
    }).await?;Ok(reply(v))
}
// Canonicalize valid four-digit Iranian term codes without renaming legacy labels.
fn semester_code(name:&str)->Option<String>{
    let s:String=name.chars().map(|c|match c{'۰'..='۹'=>char::from(b'0'+(c as u32-'۰' as u32) as u8),'٠'..='٩'=>char::from(b'0'+(c as u32-'٠' as u32) as u8),_=>c}).collect();
    let b=s.as_bytes();
    if b.len()==4&&b.iter().all(|c|c.is_ascii_digit())&&&b[..3]!=b"000"&&matches!(b[3],b'1'|b'2'|b'3'){Some(s)}else{None}
}
async fn publish(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Named=request.parse()?;let raw=label(&input.name)?;let code=semester_code(&raw);let name=code.clone().unwrap_or(raw);
    let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role)=actor(tx,&token).await?;laravel::abort_unless(role=="root",403)?;
        laravel::abort_unless(tx.query("SELECT id FROM scope_terms WHERE name=?").bind(&name).select_one().await?.is_none(),409)?;
        if let Some(code)=&code{semesters::available(tx,code,None).await?;}
        let id=accounts::random();let mut value=json!({"id":id,"name":name,"archived":false,"revision":1});
        tx.query("INSERT INTO scope_terms VALUES(?,?,0,1)").bind(&id).bind(&name).insert().await?;
        if let Some(code)=&code{value["semester"]=semesters::insert(tx,&id,code,1).await?;}
        event(tx,None,Some(&id),1,&actor,&role,"publishTerm",&id,Value::Null,value.clone()).await?;Ok(value)
    }).await?;Ok(reply(v))
}
async fn archive(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Archive=request.parse()?;
    let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role)=actor(tx,&token).await?;laravel::abort_unless(role=="root",403)?;
        let row=tx.query("SELECT name,archived,revision FROM scope_terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(row.is_some(),404)?;let row=row.expect("term");
        let rev:i64=row.try_get("revision")?;
        laravel::abort_unless(rev==input.expected_revision&&rev<MAX_REV&&row.try_get::<i64>("archived")?==0,409)?;
        let name:String=row.try_get("name")?;
        let mut before=json!({"id":input.term,"name":name,"archived":false,"revision":rev});
        let semester=semesters::read(tx,&input.term).await?;if !semester.is_null(){before["semester"]=semester;}
        let mut after=before.clone();after["archived"]=json!(true);after["revision"]=json!(rev+1);
        tx.query("UPDATE scope_terms SET archived=1,revision=revision+1 WHERE id=?").bind(&input.term).update().await?;
        event(tx,None,Some(&input.term),rev+1,&actor,&role,"archiveTerm",&input.term,before,after.clone()).await?;Ok(after)
    }).await?;Ok(reply(v))
}
async fn terms(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Space=request.parse()?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        let (_,role,revision)=access(tx,&token,&input.space).await?;let mut terms=Vec::new();
        for row in tx.query("SELECT id,name,archived,revision FROM scope_terms ORDER BY id").select().await?{
            let id:String=row.try_get("id")?;let mut item=json!({"id":id,"name":row.try_get::<String>("name")?,"archived":row.try_get::<i64>("archived")?==1,"revision":row.try_get::<i64>("revision")?});let semester=semesters::read(tx,&id).await?;if !semester.is_null(){item["semester"]=semester;}terms.push(item);
        }
        Ok(json!({"revision":revision,"role":role,"terms":terms}))
    }).await?;Ok(reply(v))
}
async fn invite(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Invite=request.parse()?;let name=label(&input.name)?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
        laravel::abort_unless((role=="root"&&matches!(input.role.as_str(),"manager"|"representative"))||(role=="manager"&&input.role=="representative"),403)?;
        let next=bump(tx,&input.space,rev,input.expected_revision).await?;
        // Server-generated login avoids probing global usernames. Named display label is scoped.
        let id=accounts::random();let username=format!("u-{}",&id[..32]);
        auth::create_pending(tx,&id,&username).await?;
        tx.query("INSERT INTO scope_memberships VALUES(?,?,?,1,?)").bind(&input.space).bind(&id).bind(&input.role).bind(&name).insert().await?;
        let invitation=auth::issue(tx,&id,&input.space,&actor,&input.role).await?;
        let membership=json!({"actor":id,"role":input.role,"active":true,"name":name,"accountCreated":true,"acceptancePending":true});
        event(tx,Some(&input.space),None,next,&actor,&role,"createRepresentativeOrManager",&id,Value::Null,membership.clone()).await?;
        Ok(json!({"revision":next,"membership":membership,"username":username,"invitation":invitation,"expiresInSeconds":3600}))
    }).await?;Ok(reply(v))
}
async fn revoke(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Revoke=request.parse()?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
        laravel::abort_unless(matches!(role.as_str(),"root"|"manager"),403)?;
        let row=tx.query("SELECT role,label FROM scope_memberships WHERE space=? AND actor=? AND active=1").bind(&input.space).bind(&input.target).select_one().await?;
        laravel::abort_unless(row.is_some(),404)?;let row=row.expect("membership");
        let target_role:String=row.try_get("role")?;let name:String=row.try_get("label")?;
        laravel::abort_unless(role=="root"||target_role=="representative",403)?;
        let next=bump(tx,&input.space,rev,input.expected_revision).await?;
        let before=json!({"actor":input.target,"role":target_role,"name":name,"active":true});
        let after=json!({"actor":input.target,"role":target_role,"name":name,"active":false});
        tx.query("UPDATE scope_memberships SET active=0 WHERE space=? AND actor=?").bind(&input.space).bind(&input.target).update().await?;
        tx.query("UPDATE scoped_invitations SET cancelled_at=unixepoch() WHERE space=? AND (account=? OR issuer=?) AND accepted_at IS NULL AND cancelled_at IS NULL").bind(&input.space).bind(&input.target).bind(&input.target).update().await?;
        event(tx,Some(&input.space),None,next,&actor,&role,"revokeMembership",&input.target,before,after.clone()).await?;
        Ok(json!({"revision":next,"membership":after}))
    }).await?;Ok(reply(v))
}
async fn create_file(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:CreateFile=request.parse()?;let name=label(&input.name)?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
        let row=tx.query("SELECT archived,revision FROM scope_terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(row.is_some(),404)?;let row=row.expect("term");
        laravel::abort_unless(row.try_get::<i64>("archived")?==0,403)?;
        laravel::abort_unless(row.try_get::<i64>("revision")?==input.expected_term_revision,409)?;
        let next=bump(tx,&input.space,rev,input.expected_revision).await?;
        let id=accounts::random();let file=json!({"id":id,"term":input.term,"name":name,"revision":1,"archived":false});
        tx.query("INSERT INTO scope_files(space,term,id,name) VALUES(?,?,?,?)").bind(&input.space).bind(&input.term).bind(&id).bind(&name).insert().await?;
        event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,"createFile",&id,Value::Null,file.clone()).await?;
        Ok(json!({"revision":next,"file":file}))
    }).await?;Ok(reply(v))
}
async fn list(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:Page=request.parse()?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        let (_,_,rev)=access(tx,&token,&input.space).await?;
        let row=tx.query("SELECT revision,archived FROM scope_terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(row.is_some(),404)?;let row=row.expect("term");
        let tr:i64=row.try_get("revision")?;let archived=row.try_get::<i64>("archived")?==1;
        laravel::abort_unless(rev==input.expected_revision&&tr==input.expected_term_revision,409)?;
        laravel::abort_unless((1..=100).contains(&input.limit),422)?;
        let after=if let Some(c)=&input.cursor{
            laravel::abort_unless(c.space==input.space&&c.term==input.term&&c.revision==rev&&c.term_revision==tr,422)?;
            laravel::abort_unless(tx.query("SELECT id FROM scope_files WHERE space=? AND term=? AND id=?").bind(&input.space).bind(&input.term).bind(&c.after).select_one().await?.is_some(),422)?;
            c.after.as_str()
        }else{""};
        let rows=tx.query("SELECT id,name,revision,archived FROM scope_files WHERE space=? AND term=? AND id>? ORDER BY id LIMIT ?").bind(&input.space).bind(&input.term).bind(after).bind(input.limit+1).select().await?;
        let more=rows.len()>input.limit as usize;let mut files=Vec::new();
        for row in rows.iter().take(input.limit as usize){files.push(json!({"id":row.try_get::<String>("id")?,"name":row.try_get::<String>("name")?,"revision":row.try_get::<i64>("revision")?,"archived":row.try_get::<i64>("archived")?==1}));}
        let cursor=if more{json!({"space":input.space,"term":input.term,"revision":rev,"termRevision":tr,"after":files.last().expect("page")["id"]})}else{Value::Null};
        Ok(json!({"revision":rev,"termRevision":tr,"archived":archived,"files":files,"cursor":cursor}))
    }).await?;Ok(reply(v))
}
// Root-mediated grant to a known stable identity; never a manager username lookup.
async fn grant_existing(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:ExistingGrant=request.parse()?;let name=label(&input.name)?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
        laravel::abort_unless(role=="root",403)?;
        laravel::abort_unless(matches!(input.role.as_str(),"manager"|"representative"),422)?;
        let target=tx.query("SELECT a.id FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.id=? AND a.role='member' AND m.active=1").bind(&input.target).select_one().await?;
        laravel::abort_unless(target.is_some(),404)?;
        let old=tx.query("SELECT role,active,label FROM scope_memberships WHERE space=? AND actor=?").bind(&input.space).bind(&input.target).select_one().await?;
        let before=if let Some(row)=old{
            // Regrant inactive memberships only; active role changes require explicit revoke.
            laravel::abort_unless(row.try_get::<i64>("active")?==0,409)?;
            json!({"actor":input.target,"role":row.try_get::<String>("role")?,"name":row.try_get::<String>("label")?,"active":false})
        }else{Value::Null};
        let next=bump(tx,&input.space,rev,input.expected_revision).await?;
        let after=json!({"actor":input.target,"role":input.role,"name":name,"active":true});
        tx.query("INSERT INTO scope_memberships(space,actor,role,active,label) VALUES(?,?,?,1,?) ON CONFLICT(space,actor) DO UPDATE SET role=excluded.role,active=1,label=excluded.label").bind(&input.space).bind(&input.target).bind(&input.role).bind(&name).insert().await?;
        event(tx,Some(&input.space),None,next,&actor,&role,"grantExisting",&input.target,before,after.clone()).await?;
        Ok(json!({"revision":next,"membership":after}))
    }).await?;Ok(reply(v))
}
async fn file_value(tx:&mut db::Transaction<'_>,space:&str,term:&str,id:&str)->laravel::Result<Value>{
    let row=tx.query("SELECT id,name,revision,archived FROM scope_files WHERE space=? AND term=? AND id=?").bind(space).bind(term).bind(id).select_one().await?;
    laravel::abort_unless(row.is_some(),404)?;let row=row.expect("file");
    Ok(json!({"id":row.try_get::<String>("id")?,"term":term,"name":row.try_get::<String>("name")?,"revision":row.try_get::<i64>("revision")?,"archived":row.try_get::<i64>("archived")?==1}))
}
async fn read_file(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:FileKey=request.parse()?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        let (_,_,rev)=access(tx,&token,&input.space).await?;
        let file=file_value(tx,&input.space,&input.term,&input.id).await?;
        let row=tx.query("SELECT revision,archived FROM scope_terms WHERE id=?").bind(&input.term).select_one().await?.expect("file term FK");
        Ok(json!({"revision":rev,"termRevision":row.try_get::<i64>("revision")?,"termArchived":row.try_get::<i64>("archived")?==1,"file":file}))
    }).await?;Ok(reply(v))
}
async fn change_file(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:FileChange=request.parse()?;
    let name=match (input.operation.as_str(),input.name.as_deref()){
        ("rename",Some(x))=>Some(label(x)?),
        ("archive",None)=>None,
        _=>{laravel::abort_unless(false,422)?;unreachable!()}
    };
    let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        writer(tx).await?;let (actor,role,rev)=access(tx,&token,&input.space).await?;
        // Resolve scoped file before stale checks to avoid foreign-file existence leakage.
        let before=file_value(tx,&input.space,&input.term,&input.id).await?;
        let row=tx.query("SELECT revision,archived FROM scope_terms WHERE id=?").bind(&input.term).select_one().await?.expect("file term FK");
        laravel::abort_unless(row.try_get::<i64>("archived")?==0&&before["archived"]==false,403)?;
        let fr=before["revision"].as_i64().expect("file revision");
        laravel::abort_unless(fr==input.expected_file_revision&&fr<MAX_REV&&row.try_get::<i64>("revision")?==input.expected_term_revision,409)?;
        let next=bump(tx,&input.space,rev,input.expected_revision).await?;
        let mut after=before.clone();after["revision"]=json!(fr+1);
        let op=if let Some(n)=&name{
            laravel::abort_unless(before["name"]!=n.as_str(),422)?;
            after["name"]=json!(n);"renameFile"
        }else{after["archived"]=json!(true);"archiveFile"};
        let changed=tx.query("UPDATE scope_files SET name=?,archived=?,revision=? WHERE space=? AND term=? AND id=? AND revision=? AND archived=0")
            .bind(after["name"].as_str().expect("name")).bind(if after["archived"]==true{1_i64}else{0_i64}).bind(fr+1)
            .bind(&input.space).bind(&input.term).bind(&input.id).bind(fr).update().await?;
        laravel::abort_unless(changed==1,409)?;
        event(tx,Some(&input.space),Some(&input.term),next,&actor,&role,op,&input.id,before,after.clone()).await?;
        Ok(json!({"revision":next,"file":after}))
    }).await?;Ok(reply(v))
}
async fn history(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;let input:HistoryPage=request.parse()?;let conn=db::default_connection()?;
    let v=conn.transaction(async |tx|{
        let (_,_,rev)=access(tx,&token,&input.space).await?;
        laravel::abort_unless(rev==input.expected_revision,409)?;
        laravel::abort_unless((1..=100).contains(&input.limit),422)?;
        let after=if let Some(c)=&input.cursor{
            laravel::abort_unless(c.space==input.space&&c.revision==rev&&(1..=rev).contains(&c.after),422)?;
            c.after
        }else{0};
        let rows=tx.query("SELECT id,term,revision,actor,role,operation,entity,before_value,after_value,changed_fields,at FROM scope_events WHERE space=? AND revision>? ORDER BY revision LIMIT ?").bind(&input.space).bind(after).bind(input.limit+1).select().await?;
        let more=rows.len()>input.limit as usize;let mut events=Vec::new();
        for row in rows.iter().take(input.limit as usize){
            events.push(json!({"id":row.try_get::<String>("id")?,"term":row.try_get::<Option<String>>("term")?,"revision":row.try_get::<i64>("revision")?,
                "actor":row.try_get::<String>("actor")?,"role":row.try_get::<String>("role")?,"operation":row.try_get::<String>("operation")?,
                "entity":row.try_get::<String>("entity")?,"at":row.try_get::<String>("at")?,
                "before":serde_json::from_str::<Value>(&row.try_get::<String>("before_value")?)?,
                "after":serde_json::from_str::<Value>(&row.try_get::<String>("after_value")?)?,
                "changedFields":serde_json::from_str::<Value>(&row.try_get::<String>("changed_fields")?)?}));
        }
        let cursor=if more{json!({"space":input.space,"revision":rev,"after":events.last().expect("page")["revision"]})}else{Value::Null};
        Ok(json!({"revision":rev,"events":events,"cursor":cursor}))
    }).await?;Ok(reply(v))
}

pub(super) fn scoped_app(path:&std::path::Path,create:bool,testing:bool)->Application{
    scoped_app_inner(path,create,testing,None)
}
pub(crate) fn live_app(path:&std::path::Path,gate:crate::live_profile::RequestGate)->Application{
    scoped_app_inner(path,false,false,Some(gate))
}
fn scoped_app_inner(path:&std::path::Path,create:bool,testing:bool,gate:Option<crate::live_profile::RequestGate>)->Application{
    let base=path.to_owned();
    let live=gate.is_some();
    let builder=Application::configure().replace_env(Env::from_iter([("APP_ENV",if testing{"testing"}else{"local"}),("APP_DEBUG","false")]))
        .with_config(move |config,_|{
            config.app.url=if live {"https://vahedchi.ir".to_owned()}else{browser_origin().to_owned()};config.app.debug=false;config.server.max_connections=64;config.hashing.rounds=if testing{4}else{12};config.app.base_path=base.clone();
            config.app.key=Some(Encrypter::generate_key(Cipher::Aes256Cbc));config.database.default="primary".into();
            let mut connection=ConnectionConfig::new(if live{"sqlite://live.sqlite?mode=rw&journal_mode=delete&synchronous=full&busy_timeout=5000"}else if create{"sqlite://scope.sqlite?mode=rwc&journal_mode=wal&synchronous=full&busy_timeout=5000"}else{"sqlite://scope.sqlite?mode=rw&journal_mode=wal&synchronous=full&busy_timeout=5000"}).initialize("PRAGMA foreign_keys=ON");
            connection.max_connections=1;config.database.connections.insert("primary".into(),connection);
        });
    // Never register migration commands on the live route graph.
    let builder=if let Some(gate)=gate {
        builder.with_middleware(move |middleware,_|{middleware.prepend(crate::live_profile::enforce_live_permit(gate));})
    }else{builder.with_migrations(scope_migrations())};
    builder.with_routing(move |routing,_|{routing.routes(move |route|{
            if live {route.get("/health",live_health);}else{route.get("/health",health);}
            route.post("/research/v1/auth/login",auth::login);
            route.post("/scoped/v1/auth/accept-invitation",auth::accept);
            route.post("/research/v1/auth/logout",accounts::logout);
            route.post("/scoped/v1/workspace/create",create_space);
            route.post("/scoped/v1/workspace/page",domain::discovery::workspaces);
            route.post("/scoped/v1/workspace/members/page",domain::discovery::members);
            route.post("/scoped/v1/term/page",domain::discovery::terms);
            route.post("/scoped/v1/term/publish",publish);
            route.post("/scoped/v1/term/archive",archive);
            route.post("/scoped/v1/term/assign-semester",semesters::assign);
            route.post("/scoped/v1/terms",terms);
            route.post("/scoped/v1/invite",invite);
            route.post("/scoped/v1/revoke",revoke);
            route.post("/scoped/v1/account/read",account_lifecycle::read);
            route.post("/scoped/v1/account/page",account_lifecycle::page);
            route.post("/scoped/v1/account/change",account_lifecycle::change);
            route.post("/scoped/v1/grant-existing",grant_existing);
            route.post("/scoped/v1/file/read",read_file);
            route.post("/scoped/v1/file/change",change_file);
            route.post("/scoped/v1/history",history);
            route.post("/scoped/v1/legacy/file/page",legacy_archive::file_page);
            route.post("/scoped/v1/legacy/global/page",legacy_archive::global_page);
            route.post("/scoped/v1/file/create",create_file);
            route.post("/scoped/v1/files",list);
            route.post("/scoped/v1/catalog/course/create",domain::create_course);
            route.post("/scoped/v1/catalog/instructor/create",domain::create_instructor);
            route.post("/scoped/v1/catalog/page",domain::catalog_page);
            route.post("/scoped/v1/catalog/detail",domain::catalog_edit::detail);
            route.post("/scoped/v1/catalog/course/change",domain::catalog_edit::change_course);
            route.post("/scoped/v1/catalog/instructor/change",domain::catalog_edit::change_instructor);
            route.post("/scoped/v1/catalog/copy",domain::catalog_edit::copy);
            route.post("/scoped/v1/demand/save",domain::save_demand);
            route.post("/scoped/v1/demand/page",domain::demand_page);
            route.post("/scoped/v1/evaluation/save",domain::save_evaluation);
            route.post("/scoped/v1/evaluation/read",domain::read_evaluation);
            route.post("/scoped/v1/offering/create",offerings::create);
            route.post("/scoped/v1/offering/page",domain::discovery::offerings);
            route.post("/scoped/v1/offering/components",components::configure);
            route.post("/scoped/v1/offering/read",offerings::read);
            route.post("/scoped/v1/offering/review",offering_review::save);
            route.post("/scoped/v1/external/save",domain::external::save);
            route.post("/scoped/v1/external/page",domain::external::page);
            route.post("/scoped/v1/teaching/context/create",teaching::create_context);
            route.post("/scoped/v1/teaching/room/change",rooms::change);
            route.post("/scoped/v1/teaching/context/read",domain::discovery::teaching_context);
            route.post("/scoped/v1/teaching/session/preview",teaching::preview_session);
            route.post("/scoped/v1/teaching/session/create",teaching::create_session);
            route.post("/scoped/v1/teaching/session/edit",teaching::edit_session);
            route.post("/scoped/v1/teaching/session/edit-preview",teaching::preview_edit_session);
            route.post("/scoped/v1/teaching/repair/preview",teaching::preview_repair_batch);
            route.post("/scoped/v1/teaching/repair/apply",teaching::apply_repair_batch);
            route.post("/scoped/v1/teaching/rules/create",teaching::create_rules);
            route.post("/scoped/v1/teaching/rules/read",teaching::read_rules);
            route.post("/scoped/v1/teaching/commitments/read",commitments::read);
            route.post("/scoped/v1/teaching/commitments/save",commitments::save);
            route.post("/scoped/v1/teaching/choices/read",choices::read);
            route.post("/scoped/v1/teaching/choices/save",choices::save);
            route.post("/scoped/v1/teaching/rules/change",teaching::change_rules);
            route.post("/scoped/v1/teaching/policy/compile",policy::compile_preview);
            route.post("/scoped/v1/teaching/policy/save",policy::save);
            route.post("/scoped/v1/teaching/policy/read",policy::read);
            route.post("/scoped/v1/teaching/policy/revalidate",policy::revalidate);
            route.post("/scoped/v1/teaching/sessions",teaching::sessions);
            route.post("/scoped/v1/report/snapshot",report::snapshot);
            route.post("/scoped/v1/registration/read",registration::read);
            route.post("/scoped/v1/registration/configure",registration::configure);
            route.post("/scoped/v1/registration/preview",registration::preview);
            route.post("/scoped/v1/registration/checkpoint",registration::checkpoint);
            route.post("/scoped/v1/registration/finalize-preview",finalization::preview);
            route.post("/scoped/v1/registration/finalize",finalization::finalize);
            route.post("/scoped/v1/registration/open-round",registration::open_round);
            route.post("/scoped/v1/registration/restore-time-preview",compensation::preview);
            route.post("/scoped/v1/registration/restore-time",compensation::restore);
            route.post("/scoped/v1/registration/history",registration::history);
            route.post("/scoped/v1/registration/snapshot",registration::snapshot);
            route.post("/scoped/v1/report/details/read",domain::report_meta::read);
            route.post("/scoped/v1/report/details/save",domain::report_meta::save);
            route.post("/scoped/v1/plan/options",optimizer::options);
            route.post("/scoped/v1/plan/preview",optimizer::preview);
            route.post("/scoped/v1/plan/apply",optimizer::apply);
            route.post("/scoped/v1/teaching/session/change",lifecycle::change_session);
            route.post("/scoped/v1/offering/cancel",lifecycle::cancel_offering);
        });}).create()
}
async fn health()->Response{reply(json!({"ok":true,"syntheticOnly":true,"publicationAllowed":false}))}
async fn live_health()->Response{reply(json!({"ok":true,"syntheticOnly":false,"publicationAllowed":false}))}
#[cfg(test)]
#[tokio::test]
async fn semester_codes_are_canonical_and_duplicate_safe()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);
    app.command("migrate").await.assert_successful();
    let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;
    let root=accounts::login_token(&app,"root",&secret).await;
    assert_eq!(semester_code("۴۰٥۱").as_deref(),Some("4051"));
    assert_eq!(semester_code("4053").as_deref(),Some("4053"));
    assert_eq!(semester_code("Legacy term"),None);
    let response=browser(&app,"/scoped/v1/term/publish").cookie(SESSION_COOKIE,&root).json(json!({"name":"۴۰۵۱"})).await;
    response.assert_ok();assert_eq!(response.json()["name"],"4051");assert_eq!(response.json()["semester"]["code"],"4051");assert_eq!(response.json()["semester"]["academicYear"],1405);assert_eq!(response.json()["semester"]["nextYear"],1406);assert_eq!(response.json()["semester"]["season"],1);
    browser(&app,"/scoped/v1/term/publish").cookie(SESSION_COOKIE,&root).json(json!({"name":"٤٠٥١"})).await.assert_status(409);
    browser(&app,"/scoped/v1/term/publish").cookie(SESSION_COOKIE,&root).json(json!({"name":"4052"})).await.assert_ok();
    let legacy=browser(&app,"/scoped/v1/term/publish").cookie(SESSION_COOKIE,&root).json(json!({"name":"Legacy semester"})).await;legacy.assert_ok();let id=legacy.json()["id"].as_str().unwrap().to_owned();assert!(legacy.json().get("semester").is_none());
    let assign=|code:&str,revision:i64,confirmed:bool|json!({"term":id,"code":code,"expectedRevision":revision,"confirmed":confirmed});
    browser(&app,"/scoped/v1/term/assign-semester").cookie(SESSION_COOKIE,&root).json(assign("4052",1,true)).await.assert_status(409);
    browser(&app,"/scoped/v1/term/assign-semester").cookie(SESSION_COOKIE,&root).json(assign("4053",1,false)).await.assert_status(422);
    browser(&app,"/scoped/v1/term/assign-semester").cookie(SESSION_COOKIE,&root).json(assign("4053",2,true)).await.assert_status(409);
    let v=browser(&app,"/scoped/v1/term/assign-semester").cookie(SESSION_COOKIE,&root).json(assign("۴۰۵۳",1,true)).await;v.assert_ok();assert_eq!(v.json()["id"],id);assert_eq!(v.json()["name"],"Legacy semester");assert_eq!(v.json()["revision"],2);assert_eq!(v.json()["semester"]["code"],"4053");
    browser(&app,"/scoped/v1/term/publish").cookie(SESSION_COOKIE,&root).json(json!({"name":"4053"})).await.assert_status(409);
    browser(&app,"/scoped/v1/term/assign-semester").cookie(SESSION_COOKIE,&root).json(assign("4051",2,true)).await.assert_status(409);
    assert!(db.query("UPDATE scoped_term_semesters SET code='4031'").update().await.is_err());
    db.transaction(async |tx|semesters::validate_persisted(tx).await).await?;
    Ok(())
}
#[cfg(test)]
#[tokio::test]
async fn global_terms_scoped_invites_205_files_and_restart()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);
    app.command("migrate").await.assert_successful();app.command("migrate").await.assert_successful();
    let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;
    let root=accounts::login_token(&app,"root",&secret).await;
    macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
    let a=post!(&root,"/scoped/v1/workspace/create",json!({"name":"A"}));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
    let b=post!(&root,"/scoped/v1/workspace/create",json!({"name":"B"}));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
    let term=post!(&root,"/scoped/v1/term/publish",json!({"name":"Synthetic term"}));term.assert_ok();let term=term.json()["id"].as_str().unwrap().to_owned();
    let invite_body=|space:&str,rev:i64,role:&str|json!({"space":space,"expectedRevision":rev,"role":role,"name":"Synthetic"});
    let ma=post!(&root,"/scoped/v1/invite",invite_body(&a,1,"manager"));ma.assert_ok();let ma=ma.json();
    let mb=post!(&root,"/scoped/v1/invite",invite_body(&b,1,"manager"));mb.assert_ok();let mb=mb.json();
    let manager=auth::fixture_accept_login(&app,&ma).await;
    let other=auth::fixture_accept_login(&app,&mb).await;
    for (token,space) in [(&manager,&a),(&other,&b)]{
        let res=post!(token,"/scoped/v1/terms",json!({"space":space}));res.assert_ok();assert_eq!(res.json()["terms"][0]["id"],term);
    }
    post!(&manager,"/scoped/v1/terms",json!({"space":b})).assert_status(404);
    post!(&manager,"/scoped/v1/term/publish",json!({"name":"Denied"})).assert_status(403);
    post!(&manager,"/scoped/v1/invite",invite_body(&a,2,"manager")).assert_status(403);
    post!(&manager,"/scoped/v1/invite",invite_body(&b,2,"representative")).assert_status(404);
    let rep=post!(&manager,"/scoped/v1/invite",invite_body(&a,2,"representative"));rep.assert_ok();let rep=rep.json();
    let rep_id=rep["membership"]["actor"].as_str().unwrap();
    let representative=auth::fixture_accept_login(&app,&rep).await;
    post!(&representative,"/scoped/v1/invite",invite_body(&a,3,"representative")).assert_status(403);
    post!(&manager,"/scoped/v1/revoke",json!({"space":a,"target":ma["membership"]["actor"],"expectedRevision":3})).assert_status(403);
    let file=|space:&str,term:&str,rev:i64|json!({"space":space,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"name":"Same title"});
    let mut rev=3;
    let mut ids=std::collections::BTreeSet::new();
    for i in 0..205{
        let who=if i%2==0{&manager}else{&representative};
        let res=post!(who,"/scoped/v1/file/create",file(&a,&term,rev));res.assert_ok();rev+=1;
        assert_eq!(res.json()["revision"],rev);assert!(ids.insert(res.json()["file"]["id"].as_str().unwrap().to_owned()));
    }
    post!(&other,"/scoped/v1/file/create",file(&b,&term,2)).assert_ok();
    post!(&manager,"/scoped/v1/file/create",file(&a,"missing",rev)).assert_status(404);
    post!(&manager,"/scoped/v1/file/create",file(&a,&term,rev-1)).assert_status(409);
    let mut cursor=Value::Null;let mut walked=Vec::new();
    loop{
        let res=post!(&manager,"/scoped/v1/files",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"limit":37,"cursor":cursor}));res.assert_ok();let page=res.json();
        for f in page["files"].as_array().unwrap(){walked.push(f["id"].as_str().unwrap().to_owned());}
        cursor=page["cursor"].clone();if cursor.is_null(){break}
    }
    assert_eq!(walked,ids.into_iter().collect::<Vec<_>>());
    post!(&other,"/scoped/v1/files",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"limit":10})).assert_status(404);
    db.query("CREATE TRIGGER reject_scope_event BEFORE INSERT ON scope_events BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    post!(&manager,"/scoped/v1/invite",invite_body(&a,rev,"representative")).assert_status(500);
    db.query("DROP TRIGGER reject_scope_event").statement().await?;
    assert_eq!(db.query("SELECT count(*) FROM auth_accounts").scalar::<i64>().await?,Some(4));
    assert_eq!(db.query("SELECT revision FROM scope_spaces WHERE id=?").bind(&a).scalar::<i64>().await?,Some(rev));
    post!(&manager,"/scoped/v1/revoke",json!({"space":a,"target":rep_id,"expectedRevision":rev})).assert_ok();rev+=1;
    post!(&representative,"/scoped/v1/terms",json!({"space":a})).assert_status(404);
    post!(&root,"/scoped/v1/term/archive",json!({"term":term,"expectedRevision":1})).assert_ok();
    post!(&manager,"/scoped/v1/file/create",file(&a,&term,rev)).assert_status(403);
    post!(&manager,"/scoped/v1/files",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"limit":10})).assert_status(409);
    let old=post!(&manager,"/scoped/v1/files",json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":2,"limit":10}));old.assert_ok();assert_eq!(old.json()["archived"],true);
    let newer=post!(&root,"/scoped/v1/term/publish",json!({"name":"Next term"}));newer.assert_ok();let newer=newer.json()["id"].as_str().unwrap().to_owned();
    post!(&manager,"/scoped/v1/file/create",file(&a,&newer,rev)).assert_ok();rev+=1;
    assert_eq!(db.query("SELECT count(*) FROM scope_files WHERE space=? AND term=?").bind(&a).bind(&term).scalar::<i64>().await?,Some(205));
    assert_eq!(db.query("SELECT count(*) FROM scope_events WHERE actor=? AND role='representative' AND operation='createFile'").bind(rep_id).scalar::<i64>().await?,Some(102));
    let event=db.query("SELECT before_value,after_value,changed_fields FROM scope_events WHERE space=? AND operation='revokeMembership'").bind(&a).select_one().await?.unwrap();
    assert_eq!(serde_json::from_str::<Value>(&event.try_get::<String>("before_value")?)?["active"],true);
    assert_eq!(serde_json::from_str::<Value>(&event.try_get::<String>("after_value")?)?["active"],false);
    assert_eq!(serde_json::from_str::<Value>(&event.try_get::<String>("changed_fields")?)?,json!(["active"]));
    assert!(db.query("DELETE FROM scope_events").delete().await.is_err());
    db.close().await;drop(app);
    let reopened=scoped_app(dir.path(),false,true);reopened.command("migrate").await.assert_successful();
    let db=connection(&reopened).await?;accounts::clear_sessions(&db).await?;
    browser(&reopened,"/scoped/v1/terms").cookie(SESSION_COOKIE,&manager).json(json!({"space":a})).await.assert_status(401);
    let manager=auth::fixture_login(&reopened,&ma).await;
    browser(&reopened,"/scoped/v1/files").cookie(SESSION_COOKIE,&manager).json(json!({"space":a,"term":term,"expectedRevision":rev,"expectedTermRevision":2,"limit":100})).await.assert_ok().assert_json(json!({"archived":true,"revision":rev}));
    assert_eq!(db.query("SELECT count(*) FROM scope_files").scalar::<i64>().await?,Some(207));
    db.close().await;Ok(())
}

#[cfg(test)]
#[tokio::test]
async fn scoped_file_lifecycle_multi_workspace_grant_and_private_history()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=scoped_app(dir.path(),true,true);
    app.command("migrate").await.assert_successful();
    let db=connection(&app).await?;let secret=accounts::seed(&db,"root-id","root","root").await?;
    let root=accounts::login_token(&app,"root",&secret).await;
    macro_rules! post {($who:expr,$path:expr,$body:expr)=>{browser(&app,$path).cookie(SESSION_COOKIE,$who).json($body).await};}
    let make_space=|name:&str|json!({"name":name});
    let a=post!(&root,"/scoped/v1/workspace/create",make_space("A"));a.assert_ok();let a=a.json()["id"].as_str().unwrap().to_owned();
    let b=post!(&root,"/scoped/v1/workspace/create",make_space("B"));b.assert_ok();let b=b.json()["id"].as_str().unwrap().to_owned();
    let term=post!(&root,"/scoped/v1/term/publish",json!({"name":"Term"}));term.assert_ok();let term=term.json()["id"].as_str().unwrap().to_owned();
    let invite=|space:&str,rev:i64,role:&str|json!({"space":space,"expectedRevision":rev,"role":role,"name":"Synthetic"});
    let ma=post!(&root,"/scoped/v1/invite",invite(&a,1,"manager"));ma.assert_ok();let ma=ma.json();
    let manager=auth::fixture_accept_login(&app,&ma).await;
    let rep=post!(&manager,"/scoped/v1/invite",invite(&a,2,"representative"));rep.assert_ok();let rep=rep.json();
    let rid=rep["membership"]["actor"].as_str().unwrap();
    let representative=auth::fixture_accept_login(&app,&rep).await;
    let grant=|space:&str,rev:i64|json!({"space":space,"expectedRevision":rev,"target":rid,"role":"representative","name":"Synthetic"});
    post!(&manager,"/scoped/v1/grant-existing",grant(&a,3)).assert_status(403);
    post!(&manager,"/scoped/v1/grant-existing",grant(&b,1)).assert_status(404);
    post!(&root,"/scoped/v1/grant-existing",grant(&b,1)).assert_ok();
    post!(&root,"/scoped/v1/grant-existing",grant(&b,2)).assert_status(409);
    post!(&representative,"/scoped/v1/terms",json!({"space":b})).assert_ok();
    let create=|space:&str,rev:i64|json!({"space":space,"term":term,"expectedRevision":rev,"expectedTermRevision":1,"name":"Same title"});
    let created=post!(&representative,"/scoped/v1/file/create",create(&a,3));created.assert_ok();let f=created.json()["file"]["id"].as_str().unwrap().to_owned();
    let foreign=post!(&representative,"/scoped/v1/file/create",create(&b,2));foreign.assert_ok();let foreign=foreign.json()["file"]["id"].as_str().unwrap().to_owned();
    let key=|space:&str,id:&str|json!({"space":space,"term":term,"id":id});
    post!(&manager,"/scoped/v1/file/read",key(&a,&foreign)).assert_status(404);
    post!(&manager,"/scoped/v1/file/read",key(&b,&foreign)).assert_status(404);
    post!(&manager,"/scoped/v1/file/read",key(&a,&f)).assert_ok().assert_json(json!({"revision":4,"file":{"revision":1,"archived":false}}));
    let change=|id:&str,rev:i64,fr:i64,op:&str,name:Option<&str>|json!({"space":a,"term":term,"id":id,"expectedRevision":rev,"expectedTermRevision":1,"expectedFileRevision":fr,"operation":op,"name":name});
    post!(&manager,"/scoped/v1/file/change",change(&foreign,4,1,"rename",Some("Denied"))).assert_status(404);
    post!(&manager,"/scoped/v1/file/change",change(&f,4,1,"rename",Some("Renamed"))).assert_ok().assert_json(json!({"revision":5,"file":{"revision":2,"name":"Renamed"}}));
    post!(&representative,"/scoped/v1/file/change",change(&f,5,1,"rename",Some("Stale"))).assert_status(409);
    db.query("CREATE TRIGGER reject_scope_change BEFORE INSERT ON scope_events BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
    post!(&representative,"/scoped/v1/file/change",change(&f,5,2,"archive",None)).assert_status(500);
    db.query("DROP TRIGGER reject_scope_change").statement().await?;
    post!(&manager,"/scoped/v1/file/read",key(&a,&f)).assert_ok().assert_json(json!({"revision":5,"file":{"revision":2,"archived":false}}));
    post!(&representative,"/scoped/v1/file/change",change(&f,5,2,"archive",None)).assert_ok().assert_json(json!({"revision":6,"file":{"revision":3,"archived":true}}));
    post!(&manager,"/scoped/v1/file/change",change(&f,6,3,"rename",Some("Denied"))).assert_status(403);
    let hp=|space:&str,rev:i64,cursor:Value|json!({"space":space,"expectedRevision":rev,"limit":2,"cursor":cursor});
    let page=post!(&representative,"/scoped/v1/history",hp(&a,6,Value::Null));page.assert_ok();let page=page.json();
    let cursor=page["cursor"].clone();assert!(!cursor.is_null());
    post!(&representative,"/scoped/v1/history",hp(&b,3,cursor.clone())).assert_status(422);
    post!(&manager,"/scoped/v1/history",hp(&b,3,Value::Null)).assert_status(404);
    let mut events=page["events"].as_array().unwrap().clone();let mut next=cursor.clone();
    while !next.is_null(){
        let res=post!(&representative,"/scoped/v1/history",hp(&a,6,next));res.assert_ok();let p=res.json();
        events.extend(p["events"].as_array().unwrap().iter().cloned());next=p["cursor"].clone();
    }
    assert_eq!(events.len(),6);
    assert_eq!(events[4]["operation"],"renameFile");assert_eq!(events[4]["role"],"manager");
    assert_eq!(events[4]["before"]["name"],"Same title");assert_eq!(events[4]["after"]["name"],"Renamed");
    assert_eq!(events[4]["changedFields"],json!(["name","revision"]));
    assert_eq!(events[5]["actor"],rid);assert_eq!(events[5]["changedFields"],json!(["archived","revision"]));
    let encoded=serde_json::to_string(&events)?;
    for v in [&ma,&rep]{for k in ["invitation","username"]{assert!(!encoded.contains(v[k].as_str().unwrap()));}}
    post!(&manager,"/scoped/v1/revoke",json!({"space":a,"target":rid,"expectedRevision":6})).assert_ok();
    post!(&representative,"/scoped/v1/history",hp(&a,6,cursor.clone())).assert_status(404);
    post!(&manager,"/scoped/v1/history",hp(&a,6,cursor)).assert_status(409);
    post!(&representative,"/scoped/v1/file/read",key(&b,&foreign)).assert_ok();
    post!(&representative,"/scoped/v1/file/read",key(&a,&f)).assert_status(404);
    post!(&root,"/scoped/v1/grant-existing",grant(&a,7)).assert_ok();
    post!(&representative,"/scoped/v1/file/read",key(&a,&f)).assert_ok().assert_json(json!({"revision":8,"file":{"archived":true,"revision":3}}));
    assert_eq!(db.query("SELECT count(*) FROM auth_accounts").scalar::<i64>().await?,Some(3));
    db.close().await;drop(app);
    let reopened=scoped_app(dir.path(),false,true);reopened.command("migrate").await.assert_successful();
    let db=connection(&reopened).await?;accounts::clear_sessions(&db).await?;
    let representative=auth::fixture_login(&reopened,&rep).await;
    browser(&reopened,"/scoped/v1/file/read").cookie(SESSION_COOKIE,&representative).json(key(&a,&f)).await.assert_ok().assert_json(json!({"revision":8,"file":{"archived":true,"revision":3}}));
    assert_eq!(db.query("SELECT count(*) FROM scope_events WHERE space=?").bind(&a).scalar::<i64>().await?,Some(8));
    db.close().await;Ok(())
}
