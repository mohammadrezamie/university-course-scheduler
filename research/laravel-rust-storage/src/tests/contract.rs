// Same fictional behavior corpus as the Node reference; real in-process HTTP.
use super::*;

#[tokio::test]
async fn shared_education_header_contract() -> laravel::Result<()> {
    let fixture:Value=serde_json::from_str(include_str!("../../../../contracts/education-header/v1/cases.json"))?;
    assert_eq!(fixture["version"],1);
    let dir=tempfile::tempdir()?;
    let app=app(dir.path(),true);
    app.command("migrate").await.assert_successful();
    let db=connection(&app).await?;
    let secret=accounts::seed(&db,"synthetic-contract-root","root","root").await?;
    let token=accounts::login_token(&app,"root",&secret).await;
    db.query("INSERT INTO terms VALUES (?,0,NULL)").bind(TERM).insert().await?;
    let mut revision=0i64;
    let mut previous=Value::Null;
    for c in fixture["cases"].as_array().expect("cases") {
        let response=browser(&app,"/research/v1/header/write").cookie(SESSION_COOKIE,&token)
            .json(json!({"term":TERM,"expectedRevision":revision,"header":c["input"]})).await;
        if c["accepted"]==true {
            assert_eq!(response.status().as_u16(),200,"case {}",c["id"]);
            revision+=1;
            response.assert_exact_json(json!({"revision":revision,"result":{"ok":true}}));
            previous=c["expected"].clone();
        } else {
            assert_eq!(response.status().as_u16(),422,"case {}",c["id"]);
        }
        let read=browser(&app,"/research/v1/header/read").cookie(SESSION_COOKIE,&token).json(json!({"term":TERM})).await;
        read.assert_ok().assert_exact_json(json!({"term":TERM,"revision":revision,"archived":false,"header":previous}));
        assert_eq!(db.query("SELECT count(*) FROM header_audit").scalar::<i64>().await?,Some(revision));
    }
    db.close().await;
    Ok(())
}
