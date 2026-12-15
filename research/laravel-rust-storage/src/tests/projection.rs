// Read-only bounded manager projection. Counts are not feasibility or approval.
use super::*;

#[derive(Deserialize,laravel::validation::Validate)]
#[serde(deny_unknown_fields,rename_all="camelCase")]
struct Progress {
    term:String,expected_revision:i64,after:Option<String>,limit:i64,
}

pub(super) async fn course_progress(request:Request)->laravel::Result<Response>{
    let token=session(&request)?;
    let input:Progress=request.parse()?;
    laravel::abort_unless(term_valid(&input.term)&&(0..MAX_REV).contains(&input.expected_revision)
        &&input.after.as_deref().is_none_or(term_valid)&&(1..=100).contains(&input.limit),422)?;
    let conn=db::default_connection()?;
    let result=conn.transaction(async |tx|{
        academic::actor(tx,&token).await?;
        let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
        laravel::abort_unless(revision==input.expected_revision,409)?;
        let term=tx.query("SELECT archived FROM terms WHERE id=?").bind(&input.term).select_one().await?;
        laravel::abort_unless(term.is_some(),404)?;
        let archived=term.expect("term").try_get::<i64>("archived")?==1;
        // First restrict the course page, then aggregate its section counts. No complete
        // term payload or Cartesian candidate space is materialized in application memory.
        let rows=tx.query("WITH page AS (
            SELECT term,id,code,name,theory,practical FROM catalog_courses
            WHERE term=? AND id>? ORDER BY id LIMIT ?
        )
        SELECT p.id,p.code,p.name,p.theory,p.practical,d.requested,
            SUM(CASE WHEN s.state='draft' THEN 1 ELSE 0 END) AS active_count,
            SUM(CASE WHEN s.state='draft' AND s.locked=1 THEN 1 ELSE 0 END) AS locked_count,
            SUM(CASE WHEN s.state='cancelled' THEN 1 ELSE 0 END) AS cancelled_count
        FROM page p
        LEFT JOIN planning_demand d ON d.term=p.term AND d.course=p.id
        LEFT JOIN draft_sections s ON s.term=p.term AND s.course=p.id
        GROUP BY p.id,p.code,p.name,p.theory,p.practical,d.requested ORDER BY p.id")
            .bind(&input.term).bind(input.after.as_deref().unwrap_or("")).bind(input.limit+1).select().await?;
        let more=rows.len()>input.limit as usize;
        let mut courses=Vec::new();let mut cursor=None;
        for row in rows.into_iter().take(input.limit as usize){
            let id=row.try_get::<String>("id")?;
            let requested=row.try_get::<Option<i64>>("requested")?;
            let active=row.try_get::<i64>("active_count")?;
            let locked=row.try_get::<i64>("locked_count")?;
            let cancelled=row.try_get::<i64>("cancelled_count")?;
            let theory=row.try_get::<i64>("theory")?;
            let practical=row.try_get::<i64>("practical")?;
            courses.push(json!({"id":id,"code":row.try_get::<String>("code")?,"name":row.try_get::<String>("name")?,
                "theoryCredits":theory,"practicalCredits":practical,
                "requested":requested,"activeDrafts":active,"lockedDrafts":locked,"cancelledDrafts":cancelled,
                "remaining":requested.map(|n|(n-active).max(0)),"excess":requested.map(|n|(active-n).max(0))}));
            cursor=Some(id);
        }
        Ok(json!({"scope":"course-progress-counts-only","term":input.term,"revision":revision,"archived":archived,
            "courses":courses,"complete":!more,"nextAfter":if more{cursor}else{None},"requiresRevalidation":true}))
    }).await?;
    Ok(Json(result).with_header("cache-control","no-store"))
}

#[tokio::test]
async fn revision_pinned_progress_counts_unknown_zero_cancelled_locked_and_term_scope()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;
    let root=accounts::login_token(&app,"root",&secret).await;
    let member_secret=accounts::seed(&db,"synthetic-member","member","member").await?;
    let member=accounts::login_token(&app,"member",&member_secret).await;
    let mut rev=sections::seed_world(&app,&root).await;
    let create="/research/v1/catalog/course/create";
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"term":"T-R-1","id":"E","code":"۰۰۱","name":"Synthetic","theoryCredits":1,"practicalCredits":0})).await.assert_ok();rev+=1;
    browser(&app,create).cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"term":"T-R-2","id":"C","name":"Other term","theoryCredits":1,"practicalCredits":0})).await.assert_ok();rev+=1;
    browser(&app,"/research/v1/planning/demand/save").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"term":"T-R-1","course":"E","requested":0})).await.assert_ok();rev+=1;
    let cmd=|rev:i64,inst:&str,slot:&str|json!({"expectedRevision":rev,"term":"T-R-1","course":"C","instructor":inst,"day":"Saturday","slot":slot,"room":"R"});
    let first=format!("S-R-{}",rev+1);
    browser(&app,"/research/v1/sections/create").cookie(SESSION_COOKIE,&root).json(cmd(rev,"I","M_R_1_1_660_840_730_760")).await.assert_ok().assert_json(json!({"committed":true}));rev+=1;
    browser(&app,"/research/v1/sections/cancel").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"expectedSectionRevision":1,"term":"T-R-1","id":first})).await.assert_ok();rev+=1;
    let second=format!("S-R-{}",rev+1);
    browser(&app,"/research/v1/sections/create").cookie(SESSION_COOKIE,&root).json(cmd(rev,"J","M_R_1_1_840_990_-1_-1")).await.assert_ok().assert_json(json!({"committed":true}));rev+=1;
    browser(&app,"/research/v1/sections/lock").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"expectedSectionRevision":1,"term":"T-R-1","id":second,"locked":true})).await.assert_ok();rev+=1;
    let route="/research/v1/planning/course-progress";
    let page=|term:&str,rev:i64,after:Option<&str>,limit:i64|json!({"term":term,"expectedRevision":rev,"after":after,"limit":limit});
    browser(&app,route).json(page("T-R-1",rev,None,1)).await.assert_status(401);
    browser(&app,route).cookie(SESSION_COOKIE,&member).json(page("T-R-1",rev,None,101)).await.assert_status(422);
    browser(&app,route).cookie(SESSION_COOKIE,&member).json(page("T-R-1",rev-1,None,1)).await.assert_status(409);
    browser(&app,route).cookie(SESSION_COOKIE,&member).json(page("missing",rev,None,1)).await.assert_status(404);
    browser(&app,route).cookie(SESSION_COOKIE,&member).json(page("T-R-1",rev,None,1)).await.assert_ok().assert_json(json!({"revision":rev,"archived":false,"complete":false,"nextAfter":"C","requiresRevalidation":true,"courses":[{"id":"C","requested":1,"activeDrafts":1,"lockedDrafts":1,"cancelledDrafts":1,"remaining":0,"excess":0}]}));
    browser(&app,route).cookie(SESSION_COOKIE,&member).json(page("T-R-1",rev,Some("C"),1)).await.assert_ok().assert_json(json!({"complete":false,"nextAfter":"D","courses":[{"id":"D","requested":null,"remaining":null,"excess":null,"activeDrafts":0}]}));
    browser(&app,route).cookie(SESSION_COOKIE,&member).json(page("T-R-1",rev,Some("D"),1)).await.assert_ok().assert_json(json!({"complete":true,"nextAfter":null,"courses":[{"id":"E","code":"001","requested":0,"remaining":0,"excess":0}]}));
    browser(&app,route).cookie(SESSION_COOKIE,&member).json(page("T-R-1",rev,Some("E"),1)).await.assert_ok().assert_json(json!({"complete":true,"nextAfter":null,"courses":[]}));
    browser(&app,route).cookie(SESSION_COOKIE,&member).json(page("T-R-2",rev,None,100)).await.assert_ok().assert_json(json!({"complete":true,"courses":[{"id":"C","requested":null,"activeDrafts":0,"cancelledDrafts":0}]}));
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    assert_eq!(db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(4));
    browser(&app,"/research/v1/planning/demand/save").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"term":"T-R-1","course":"C","requested":0})).await.assert_ok();rev+=1;
    browser(&app,route).cookie(SESSION_COOKIE,&member).json(page("T-R-1",rev-1,Some("C"),1)).await.assert_status(409);
    browser(&app,route).cookie(SESSION_COOKIE,&member).json(page("T-R-1",rev,None,1)).await.assert_ok().assert_json(json!({"courses":[{"id":"C","requested":0,"remaining":0,"excess":1}]}));
    browser(&app,"/research/v1/academic/term/archive").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"term":"T-R-1"})).await.assert_ok();rev+=1;
    browser(&app,route).cookie(SESSION_COOKIE,&member).json(page("T-R-1",rev,None,1)).await.assert_ok().assert_json(json!({"archived":true,"revision":rev,"courses":[{"id":"C","activeDrafts":1}]}));
    db.close().await;Ok(())
}

#[tokio::test]
async fn progress_projection_medium_catalog_walk_has_no_gaps_or_duplicates()->laravel::Result<()>{
    let dir=tempfile::tempdir()?;let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;
    let root=accounts::login_token(&app,"root",&secret).await;
    browser(&app,"/research/v1/academic/term/create").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":0,"name":"Synthetic"})).await.assert_ok();
    let mut revision=1;
    let expected:Vec<String>=(0..150).map(|i|format!("C{i:03}")).collect();
    for id in &expected{
        browser(&app,"/research/v1/catalog/course/create").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":revision,"term":"T-R-1","id":id,"name":"Synthetic","theoryCredits":1,"practicalCredits":0})).await.assert_ok();revision+=1;
    }
    let mut after:Option<String>=None;let mut observed=Vec::new();
    for _ in 0..5{
        let response=browser(&app,"/research/v1/planning/course-progress").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":revision,"term":"T-R-1","after":after,"limit":37})).await;
        response.assert_ok();let page=response.json();
        assert_eq!(page["revision"],revision);
        let courses=page["courses"].as_array().expect("bounded page");
        assert!(courses.len()<=37);
        for row in courses{assert!(row["requested"].is_null());assert_eq!(row["activeDrafts"],0);observed.push(row["id"].as_str().expect("id").to_owned());}
        after=page["nextAfter"].as_str().map(str::to_owned);
        if after.is_none(){assert_eq!(page["complete"],true);break;}
    }
    assert_eq!(observed,expected);assert!(after.is_none());
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(revision));
    db.close().await;Ok(())
}
