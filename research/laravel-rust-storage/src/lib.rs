#![forbid(unsafe_code)]
// Shared scoped candidate and retained isolated legacy reference tests.
use laravel::{Application, db};
use laravel::config::{Env, database::ConnectionConfig};
use laravel::crypt::{Cipher, Encrypter};
use laravel::http::{IntoResponse, Json, Request, Response};
use laravel::cookie::{Cookie, SameSite};
#[cfg(test)]
use laravel::testing::{MakesHttpRequests, MakesConsoleRequests};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

mod accounts;
mod scoped;
mod scoped_migrations;
mod faculty_quality;
mod catalog_text;
mod runtime;
pub mod live_profile;
pub use runtime::run;
const MAX_REV:i64=9_007_199_254_740_991;
#[cfg(test)]
const TERM:&str="T-1";
fn digest(token: &str) -> String { hex::encode(Sha256::digest(token.as_bytes())) }
// Exact browser origin selected at standalone startup, never from request headers.
const ORIGIN: &str = "https://example.invalid";
static SCOPED_ORIGIN: std::sync::OnceLock<&'static str> = std::sync::OnceLock::new();
fn browser_origin() -> &'static str { SCOPED_ORIGIN.get().copied().unwrap_or(ORIGIN) }
const SESSION_COOKIE: &str = "__Host-vahedchi-research";
fn browser_guard(request: &Request) -> laravel::Result<()> {
    laravel::abort_unless(request.headers().get_all("origin").iter().count()==1
        && request.header("origin")==Some(laravel::config().app.url.as_str()),403)?;
    laravel::abort_unless(request.header("content-type").and_then(|v|v.split(';').next()).is_some_and(|v|v.trim().eq_ignore_ascii_case("application/json")),415)?;
    laravel::abort_unless(!request.headers().contains_key("authorization"),401)?;
    Ok(())
}
fn session_cookie(token: &str) -> Cookie {
    Cookie::new(SESSION_COOKIE,token).path("/").secure(true).http_only(true).same_site(SameSite::Strict)
}
fn session(request: &Request) -> laravel::Result<String> {
    browser_guard(request)?;
    let token = request.cookie(SESSION_COOKIE).unwrap_or_default();
    laravel::abort_unless(token.len() == 64 && token.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)),401)?;
    Ok(digest(&token))
}
fn term_valid(term: &str) -> bool {
    !term.is_empty() && term.len() <= 100 && term.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}
// Match JavaScript trim, UTF-16 length and control character rejection, not Rust's broader trim.
fn js_space(c: char) -> bool {
    matches!(c, '\u{0009}'..='\u{000D}' | '\u{0020}' | '\u{00A0}' | '\u{1680}' | '\u{2000}'..='\u{200A}' | '\u{2028}' | '\u{2029}' | '\u{202F}' | '\u{205F}' | '\u{3000}' | '\u{FEFF}')
}
async fn connection(app: &Application) -> laravel::Result<db::Connection> {
    app.resolve::<db::DatabaseManager>().await.default_connection()
}
#[cfg(test)]
fn browser(app: &Application,path: &str) -> laravel::testing::TestRequest {
    app.post(path).header("origin",ORIGIN)
}

#[cfg(test)]
mod tests {
    use super::*;

    db::migrations!(fn storage_migrations = "migrations");
    db::migrations!(fn generated_slot_migrations = "migrations-v12");
    db::migrations!(fn section_edit_migrations = "migrations-v13");
    db::migrations!(fn cohort_migrations = "migrations-v14");
    mod recovery;
    mod contract;
    mod academic;
    mod catalog;
    mod instructors;
    mod aliases;
    mod planning;
    mod faculty_screen;
    mod timing;
    mod resources;
    mod sections;
    mod cohorts;
    mod projection;
    mod faculty_quality;
    const ARCHIVED: &str = "T-2";

    #[derive(Deserialize, Serialize, Default, laravel::validation::Validate)]
    #[serde(default, deny_unknown_fields, rename_all = "camelCase")]
    struct Header {
        major: String, degree: String, track: String, program_code: String,
        head_name: String, version: String,
    }
    #[derive(Deserialize, laravel::validation::Validate)]
    #[serde(deny_unknown_fields)]
    struct Read { term: String }
    #[derive(Deserialize, laravel::validation::Validate)]
    #[serde(deny_unknown_fields, rename_all = "camelCase")]
    struct Write { term: String, expected_revision: i64, header: Header }

    fn normalize(mut h: Header) -> laravel::Result<Header> {
        for s in [&mut h.major, &mut h.degree, &mut h.track, &mut h.program_code, &mut h.head_name, &mut h.version] {
            laravel::abort_unless(s.encode_utf16().count() <= 120 && !s.chars().any(|c| c <= '\u{001f}' || c == '\u{007f}'), 422)?;
            *s = s.trim_matches(js_space).to_owned();
        }
        Ok(h)
    }
    async fn read(request: Request) -> laravel::Result<Response> {
        let token = session(&request)?;
        let input: Read = request.parse()?;
        laravel::abort_unless(term_valid(&input.term), 422)?;
        let conn = db::default_connection()?;
        // One serialized read transaction for current membership, revision and header.
        let result = conn.transaction(async |tx| {
            let actor = tx.query("SELECT m.id AS id FROM members m JOIN auth_accounts a ON a.id=m.id JOIN auth_sessions s ON s.account_id=m.id WHERE s.token_digest=? AND m.active=1 AND s.generation=a.generation AND s.expires_at>unixepoch()").bind(&token).select_one().await?;
            laravel::abort_unless(actor.is_some(), 401)?;
            let row = tx.query("SELECT archived, COALESCE(header,'null') AS header FROM terms WHERE id=?").bind(&input.term).select_one().await?;
            laravel::abort_unless(row.is_some(), 404)?;
            let row = row.expect("checked");
            let revision = tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?.expect("migration");
            let header: Value = serde_json::from_str(&row.try_get::<String>("header")?)?;
            Ok(json!({"revision":revision,"term":input.term,"archived":row.try_get::<i64>("archived")? == 1,"header":header}))
        }).await?;
        Ok(Json(result).with_header("cache-control","no-store"))
    }
    async fn write(request: Request) -> laravel::Result<Response> {
        let token = session(&request)?;
        let input: Write = request.parse()?;
        laravel::abort_unless(term_valid(&input.term) && (0..MAX_REV).contains(&input.expected_revision), 422)?;
        let header = normalize(input.header)?;
        let encoded = serde_json::to_string(&header)?;
        let conn = db::default_connection()?;
        let revision = conn.transaction(async |tx| {
            // Acquire the write lock with an authenticated conditional CAS before other reads.
            let changed = tx.query("UPDATE workspace_revision SET revision=revision+1 WHERE id=1 AND revision=? AND EXISTS(SELECT m.id AS id FROM members m JOIN auth_accounts a ON a.id=m.id JOIN auth_sessions s ON s.account_id=m.id WHERE s.token_digest=? AND m.active=1 AND s.generation=a.generation AND s.expires_at>unixepoch()) AND EXISTS(SELECT 1 FROM terms WHERE id=? AND archived=0) AND ((SELECT count(*) FROM header_audit)+(SELECT count(*) FROM academic_audit)+(SELECT count(*) FROM catalog_audit)+(SELECT count(*) FROM instructor_audit)+(SELECT count(*) FROM alias_audit)+(SELECT count(*) FROM planning_audit)+(SELECT count(*) FROM timing_audit)+(SELECT count(*) FROM resource_audit)+(SELECT count(*) FROM section_audit)+(SELECT count(*) FROM cohort_audit))<100000")
                .bind(input.expected_revision).bind(&token).bind(&input.term).update().await?;
            let actor = tx.query("SELECT m.id AS id FROM members m JOIN auth_accounts a ON a.id=m.id JOIN auth_sessions s ON s.account_id=m.id WHERE s.token_digest=? AND m.active=1 AND s.generation=a.generation AND s.expires_at>unixepoch()").bind(&token).select_one().await?;
            laravel::abort_unless(actor.is_some(), 401)?;
            let actor: String = actor.expect("checked").try_get("id")?;
            let row = tx.query("SELECT archived, COALESCE(header,'null') AS header FROM terms WHERE id=?").bind(&input.term).select_one().await?;
            laravel::abort_unless(row.is_some(), 404)?;
            let row = row.expect("checked");
            laravel::abort_unless(row.try_get::<i64>("archived")? == 0, 403)?;
            laravel::abort_unless(changed == 1, 409)?;
            let before: String = row.try_get("header")?;
            let revision = input.expected_revision+1;
            let written = tx.query("UPDATE terms SET header=? WHERE id=? AND archived=0").bind(&encoded).bind(&input.term).update().await?;
            laravel::abort_unless(written == 1, 409)?;
            tx.query("INSERT INTO header_audit(revision,term,actor,before_header,after_header) VALUES (?,?,?,?,?)")
                .bind(revision).bind(&input.term).bind(&actor).bind(&before).bind(&encoded).insert().await?;
            Ok(revision)
        }).await?;
        Ok(Json(json!({"revision":revision,"result":{"ok":true}})).with_header("cache-control","no-store"))
    }

    pub(super) fn app(path: &std::path::Path, create: bool) -> Application {
        app_schema(path,create,14)
    }
    // Legacy selection exists only for isolated forward-migration regression tests.
    fn app_schema(path: &std::path::Path, create: bool, schema: u8) -> Application {
        let base = path.to_owned();
        let mut migrations=storage_migrations();
        if schema>=12 {migrations.add(generated_slot_migrations());}
        if schema>=13 {migrations.add(section_edit_migrations());}
        if schema>=14 {migrations.add(cohort_migrations());}
        Application::configure()
            .replace_env(Env::from_iter([("APP_ENV","testing")]))
            .with_config(move |config, _| {
                config.app.url = ORIGIN.to_owned();
                config.app.base_path = base.clone();
                config.app.key = Some(Encrypter::generate_key(Cipher::Aes256Cbc));
                config.database.default = "primary".into();
                let mut connection = ConnectionConfig::new(if create {"sqlite://research.sqlite?mode=rwc&journal_mode=wal&synchronous=full&busy_timeout=5000"} else {"sqlite://research.sqlite?mode=rw&journal_mode=wal&synchronous=full&busy_timeout=5000"}).initialize("PRAGMA foreign_keys=ON");
                connection.max_connections = 1;
                config.database.connections.insert("primary".into(),connection);
            })
            .with_migrations(migrations)
            .with_routing(|routing, _| {
                routing.routes(|route| {
                    route.post("/research/v1/auth/login", accounts::login);
                    route.post("/research/v1/auth/logout", accounts::logout);
                    route.post("/research/v1/auth/manage", accounts::manage);
                    route.post("/research/v1/catalog/instructors/read", instructors::read);
                    route.post("/research/v1/catalog/instructor/create", instructors::create);
                    route.post("/research/v1/catalog/aliases/read", aliases::read);
                    route.post("/research/v1/catalog/alias/create", aliases::create);
                    route.post("/research/v1/catalog/course/resolve", aliases::resolve);
                    route.post("/research/v1/planning/faculty-screen", faculty_screen::screen);
                    route.post("/research/v1/sections/revalidate", sections::revalidate);
                    route.post("/research/v1/cohorts/read", cohorts::read);
                    route.post("/research/v1/cohorts/create", cohorts::create);
                    route.post("/research/v1/cohorts/rule/save", cohorts::save);
                    route.post("/research/v1/sections/read", sections::read);
                    route.post("/research/v1/sections/propose", sections::propose);
                    route.post("/research/v1/sections/apply", sections::apply);
                    route.post("/research/v1/sections/candidates", sections::candidates);
                    route.post("/research/v1/sections/check", sections::check);
                    route.post("/research/v1/sections/create", sections::create);
                    route.post("/research/v1/sections/cancel", sections::cancel);
                    route.post("/research/v1/sections/update", sections::update);
                    route.post("/research/v1/sections/lock", sections::lock);
                    route.post("/research/v1/resources/read", resources::read);
                    route.post("/research/v1/resources/room/create", resources::room);
                    route.post("/research/v1/resources/availability/save", resources::availability);
                    route.post("/research/v1/resources/expected-size/save", resources::size);
                    route.post("/research/v1/timing/theory-persist", timing::persist_theory);
                    route.post("/research/v1/timing/theory-preview", timing::theory_preview);
                    route.post("/research/v1/timing/read", timing::read);
                    route.post("/research/v1/timing/profile/create", timing::create_profile);
                    route.post("/research/v1/timing/slot/create", timing::create_slot);
                    route.post("/research/v1/planning/read", planning::read);
                    route.post("/research/v1/planning/eligibility/save", planning::eligibility);
                    route.post("/research/v1/planning/availability/save", planning::availability);
                    route.post("/research/v1/planning/demand/save", planning::demand);
                    route.post("/research/v1/catalog/read", catalog::read);
                    route.post("/research/v1/planning/course-progress", projection::course_progress);
                    route.post("/research/v1/catalog/course/create", catalog::create);
                    route.post("/research/v1/academic/read", academic::read);
                    route.post("/research/v1/academic/term/create", academic::create_term);
                    route.post("/research/v1/academic/term/archive", academic::archive_term);
                    route.post("/research/v1/academic/program/create", academic::create_program);
                    route.post("/research/v1/header/read", read);
                    route.post("/research/v1/header/write", write);
                });
            }).create()
    }
    pub(super) fn body(term: &str, rev: i64, major: &str) -> Value {
        json!({"term":term,"expectedRevision":rev,"header":{"major":major,"programCode":"001"}})
    }
    pub(super) fn expected(major: &str) -> Value {
        json!({"major":major,"degree":"","track":"","programCode":"001","headName":"","version":""})
    }

    #[tokio::test]
    async fn migrated_sqlite_http_revision_auth_audit_and_restart() -> laravel::Result<()> {
        let dir = tempfile::tempdir()?;
        let first = app(dir.path(),true);
        first.command("migrate").await.assert_successful();
        first.command("migrate").await.assert_successful();
        let db = connection(&first).await?;
        let a_secret = accounts::seed(&db,"synthetic-a","root","root").await?;
        let b_secret = accounts::seed(&db,"synthetic-b","member","member").await?;
        let a_token = accounts::login_token(&first,"root",&a_secret).await;
        let b_token = accounts::login_token(&first,"member",&b_secret).await;
        db.query("INSERT INTO terms VALUES (?,0,NULL),(?,1,NULL)").bind(TERM).bind(ARCHIVED).insert().await?;
        let read_body = json!({"term":TERM});
        browser(&first,"/research/v1/header/read").json(read_body.clone()).await.assert_status(401);
        browser(&first,"/research/v1/header/read").cookie(SESSION_COOKIE,&a_token).json(read_body.clone()).await.assert_ok()
            .assert_json(json!({"revision":0,"term":TERM,"archived":false,"header":null}));
        for invalid in [
            json!({"term":TERM,"expectedRevision":0,"header":{"major":null}}),
            json!({"term":TERM,"expectedRevision":0,"header":{"major":"x","approved":true}}),
            json!({"term":TERM,"expectedRevision":0,"header":{"major":"x".repeat(121)}}),
            json!({"term":TERM,"expectedRevision":0,"header":{"major":"x\u{0000}y"}}),
            json!({"term":TERM,"expectedRevision":0,"header":{},"actor":"synthetic-b"}),
        ] {
            browser(&first,"/research/v1/header/write").cookie(SESSION_COOKIE,&a_token).json(invalid).await.assert_status(422);
        }
        browser(&first,"/research/v1/header/write").cookie(SESSION_COOKIE,&a_token).json(body(ARCHIVED,0,"Denied")).await.assert_status(403);
        browser(&first,"/research/v1/header/write").cookie(SESSION_COOKIE,&a_token).json(body("missing",0,"Denied")).await.assert_status(404);
        browser(&first,"/research/v1/header/write").cookie(SESSION_COOKIE,"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc").json(body(TERM,0,"Denied")).await.assert_status(401);
        browser(&first,"/research/v1/header/write").cookie(SESSION_COOKIE,&a_token).json(body(TERM,0,"\u{FEFF} رشته آزمایشی \u{00A0}")).await.assert_ok()
            .assert_json(json!({"revision":1,"result":{"ok":true}}));
        browser(&first,"/research/v1/header/read").cookie(SESSION_COOKIE,&b_token).json(read_body.clone()).await.assert_ok()
            .assert_json(json!({"revision":1,"term":TERM,"archived":false,"header":expected("رشته آزمایشی")}));
        browser(&first,"/research/v1/header/write").cookie(SESSION_COOKIE,&b_token).json(body(TERM,0,"Stale")).await.assert_status(409);
        // Two independent authenticated HTTP contenders with the same revision; one writer pool.
        let (a,b) = tokio::join!(
            browser(&first,"/research/v1/header/write").cookie(SESSION_COOKIE,&a_token).json(body(TERM,1,"Synthetic A")),
            browser(&first,"/research/v1/header/write").cookie(SESSION_COOKIE,&b_token).json(body(TERM,1,"Synthetic B"))
        );
        // Determine the winner from durable revision/actor rather than completion order.
        let rows = db.query("SELECT revision,actor,before_header,after_header FROM header_audit ORDER BY revision").select().await?;
        assert_eq!(rows.len(),2);
        let winner: String = rows[1].try_get("actor")?;
        assert!(winner == "synthetic-a" || winner == "synthetic-b");
        if winner == "synthetic-a" { a.assert_ok(); b.assert_status(409); } else { a.assert_status(409); b.assert_ok(); }
        let major = if winner == "synthetic-a" {"Synthetic A"} else {"Synthetic B"};
        assert_eq!(rows[0].try_get::<String>("before_header")?,"null");
        assert_eq!(serde_json::from_str::<Value>(&rows[1].try_get::<String>("before_header")?)?,expected("رشته آزمایشی"));
        assert_eq!(serde_json::from_str::<Value>(&rows[1].try_get::<String>("after_header")?)?,expected(major));
        // A DB-level audit failure after the revision and header update must roll back both.
        db.query("CREATE TRIGGER reject_audit BEFORE INSERT ON header_audit BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END").statement().await?;
        browser(&first,"/research/v1/header/write").cookie(SESSION_COOKIE,&a_token).json(body(TERM,2,"Must roll back")).await.assert_status(500);
        db.query("DROP TRIGGER reject_audit").statement().await?;
        assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(2));
        assert_eq!(db.query("SELECT count(*) FROM header_audit").scalar::<i64>().await?,Some(2));
        db.query("UPDATE members SET active=0 WHERE id='synthetic-b'").update().await?;
        browser(&first,"/research/v1/header/read").cookie(SESSION_COOKIE,&b_token).json(read_body.clone()).await.assert_status(401);
        browser(&first,"/research/v1/header/write").cookie(SESSION_COOKIE,&b_token).json(body(TERM,2,"Revoked")).await.assert_status(401);
        db.close().await;
        drop(first);
        let reopened = app(dir.path(),false);
        reopened.command("migrate").await.assert_successful();
        let reopened_db = connection(&reopened).await?;
        accounts::clear_sessions(&reopened_db).await?;
        browser(&reopened,"/research/v1/header/read").cookie(SESSION_COOKIE,&a_token).json(read_body.clone()).await.assert_status(401);
        let a_token = accounts::login_token(&reopened,"root",&a_secret).await;
        browser(&reopened,"/research/v1/header/read").cookie(SESSION_COOKIE,&a_token).json(read_body).await.assert_ok()
            .assert_json(json!({"revision":2,"term":TERM,"archived":false,"header":expected(major)}));
        let db = connection(&reopened).await?;
        assert_eq!(db.query("SELECT count(*) FROM header_audit").scalar::<i64>().await?,Some(2));
        assert_eq!(db.query("SELECT count(*) FROM migrations").scalar::<i64>().await?,Some(14));
        db.close().await;
        Ok(())
    }
}
