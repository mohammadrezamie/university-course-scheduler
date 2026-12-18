//! Fixed root-controlled offline and guarded loopback operator inputs.
use super::*;
use std::path::PathBuf;
const ROOT:&str="/etc/vahedchi-live";
const MAX_REQUEST:usize=16_384;

// Stable read of one bounded single-link input; never follow an untrusted
// symlink. The production wrapper also verifies every root-owned ancestor.
fn read_input(path:&Path,uid:u32,limit:usize)->io::Result<(Vec<u8>,PermitIdentity)> {
    let before=fs::symlink_metadata(path)?;
    require(before.is_file() && before.nlink()==1 && before.uid()==uid
        && before.mode() & 0o7777==0o640 && before.len()>0 && before.len()<=limit as u64)?;
    let identity=PermitIdentity::from_metadata(&before);
    let mut file=File::open(path)?;
    require(PermitIdentity::from_metadata(&file.metadata()?)==identity)?;
    let mut bytes=Vec::new();
    (&mut file).take(limit as u64+1).read_to_end(&mut bytes)?;
    require(bytes.len() as u64==before.len()
        && PermitIdentity::from_metadata(&file.metadata()?)==identity
        && PermitIdentity::from_metadata(&fs::symlink_metadata(path)?)==identity)?;
    Ok((bytes,identity))
}
fn root_input(path:&Path,limit:usize)->io::Result<(Vec<u8>,PermitIdentity)> {
    require(fs::metadata("/proc/self")?.uid()!=0 && path.starts_with(ROOT)
        && path.canonicalize()?==path)?;
    for parent in path.ancestors().skip(1) {
        let meta=fs::symlink_metadata(parent)?;
        require(meta.is_dir() && meta.uid()==0 && meta.mode() & 0o022==0)?;
    }
    read_input(path,0,limit)
}
struct PinnedInput {
    path:PathBuf, limit:usize, bytes:Vec<u8>, identity:PermitIdentity,
}
impl PinnedInput {
    fn load(name:&str,limit:usize)->io::Result<Self> {
        let path=Path::new(ROOT).join(name);
        let (bytes,identity)=root_input(&path,limit)?;
        Ok(Self{path,limit,bytes,identity})
    }
    fn check(&self)->io::Result<()> {
        let (bytes,identity)=root_input(&self.path,self.limit)?;
        require(identity==self.identity && bytes==self.bytes)
    }
}
#[derive(Clone,Copy,Serialize,Deserialize,PartialEq,Eq)]
#[serde(rename_all="kebab-case")]
enum Action { Initialize, BootstrapRoot, Inspect, StageBackup, InspectRecovery }

#[derive(Serialize,Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct OperatorRequest {
    schema:String, action:Action, scope_sha256:String,
    store_dir:Option<PathBuf>, destination:Option<PathBuf>,
    envelope:Option<PathBuf>, envelope_sha256:Option<String>,
}
fn absolute_path(path:&Path)->bool {
    path.is_absolute() && path.file_name().is_some()
        && !path.components().any(|c|matches!(c,std::path::Component::ParentDir))
}
fn separate(a:&Path,b:&Path)->bool {
    !a.starts_with(b) && !b.starts_with(a)
}
fn parse_request(raw:&[u8],scope_hash:&str)->io::Result<OperatorRequest> {
    require(raw.len()<=MAX_REQUEST)?;
    let request:OperatorRequest=serde_json::from_slice(raw).map_err(|_|refused())?;
    require(raw==receipt_bytes(&request)?.as_slice()
        && request.schema=="vahedchi-live-offline-request-v1"
        && nonzero_hex(scope_hash,64) && request.scope_sha256==scope_hash)?;
    for path in [&request.store_dir,&request.destination,&request.envelope].into_iter().flatten(){
        require(absolute_path(path))?;
    }
    match request.action {
        Action::Initialize|Action::BootstrapRoot|Action::Inspect=>require(request.store_dir.is_some() && request.destination.is_none()
            && request.envelope.is_none() && request.envelope_sha256.is_none())?,
        Action::StageBackup=>require(request.store_dir.as_ref().zip(request.destination.as_ref())
            .is_some_and(|(a,b)|separate(a,b)) && request.envelope.is_none()
            && request.envelope_sha256.is_none())?,
        Action::InspectRecovery=>require(request.store_dir.is_none()
            && request.envelope.as_ref().zip(request.destination.as_ref()).is_some_and(|(a,b)|separate(a,b))
            && request.envelope_sha256.as_ref().is_some_and(|s|nonzero_hex(s,64)))?,
    }
    Ok(request)
}
fn required_path(path:&Option<PathBuf>)->io::Result<&Path> {
    path.as_deref().ok_or_else(refused)
}
fn private_envelope(path:&Path,expected:&str)->io::Result<String> {
    let parent=path.parent().ok_or_else(refused)?;
    let meta=fs::symlink_metadata(parent)?;
    require(parent.canonicalize()?==parent && path.canonicalize()?==path
        && meta.is_dir() && meta.uid()==fs::metadata("/proc/self")?.uid()
        && meta.mode() & 0o7777==0o700)?;
    let bytes=read_private_bounded(path,1,MAX_ENVELOPE)?;
    require(digest(&bytes)==expected)?;
    String::from_utf8(bytes).map_err(|_|refused())
}

/// All inputs are fixed root-owned files; the caller cannot select paths or
/// keys using argv/env. Matching identities is not independent approval:
/// a current root-owned manual permit is also required before every operation.
pub(crate) async fn run_offline()->io::Result<String> {
    let scope_input=PinnedInput::load("scope.json",MAX_SCOPE)?;
    let trusted_input=PinnedInput::load("trusted.json",MAX_SCOPE)?;
    let request_input=PinnedInput::load("offline-request.json",MAX_REQUEST)?;
    let trusted:TrustedIdentities=serde_json::from_slice(&trusted_input.bytes).map_err(|_|refused())?;
    require(trusted_input.bytes==receipt_bytes(&trusted)?)?;
    let scope=validate_scope(&scope_input.bytes,&trusted)?;
    verify_running_binary(&scope)?;
    let request=parse_request(&request_input.bytes,scope.scope_sha256())?;
    let guard=ManualActivationGuard::acquire(&scope)?;
    let key_input=if matches!(request.action,Action::StageBackup|Action::InspectRecovery) {Some(PinnedInput::load("backup.key",32)?)}else{None};
    let root_input=if request.action==Action::BootstrapRoot {Some(PinnedInput::load("root-bootstrap.secret",64)?)}else{None};
    let check=||->io::Result<()>{
        scope_input.check()?;trusted_input.check()?;request_input.check()?;
        if let Some(key)=&key_input {key.check()?;}
        if let Some(secret)=&root_input {secret.check()?;}
        guard.check(&scope)
    };
    check()?;
    let output=match request.action {
        Action::Initialize=>{
            initialize_fresh_inactive_store_inner(required_path(&request.store_dir)?,&scope,&check).await.map_err(|_|refused())?;
            serde_json::to_string(&serde_json::json!({"schema":"vahedchi-live-offline-result-v1","action":"initialize","scopeSha256":scope.scope_sha256(),"activationAllowed":false,"officialPublication":false}))
        },
        Action::BootstrapRoot=>{
            let raw=&root_input.as_ref().ok_or_else(refused)?.bytes;
            let value=std::str::from_utf8(raw).map_err(|_|refused())?;
            require(nonzero_hex(value,64))?;
            let secret=laravel::hash::Password::from(value.to_owned());
            bootstrap_inactive_live_root_inner(required_path(&request.store_dir)?,&scope,&secret,&check).await.map_err(|_|refused())?;
            serde_json::to_string(&serde_json::json!({"schema":"vahedchi-live-offline-result-v1","action":"bootstrap-root","scopeSha256":scope.scope_sha256(),"activationAllowed":false,"officialPublication":false}))
        },
        Action::Inspect=>{
            let receipt=inspect_live_startup(required_path(&request.store_dir)?,&scope).await.map_err(|_|refused())?;
            serde_json::to_string(&receipt)
        },
        Action::StageBackup=>{
            let key:&[u8;32]=key_input.as_ref().ok_or_else(refused)?.bytes.as_slice().try_into().map_err(|_|refused())?;
            let receipt=stage_stopped_live_backup_inner(required_path(&request.store_dir)?,required_path(&request.destination)?,&scope,key,&check).await.map_err(|_|refused())?;
            serde_json::to_string(&receipt)
        },
        Action::InspectRecovery=>{
            let key:&[u8;32]=key_input.as_ref().ok_or_else(refused)?.bytes.as_slice().try_into().map_err(|_|refused())?;
            let input=private_envelope(required_path(&request.envelope)?,request.envelope_sha256.as_deref().ok_or_else(refused)?)?;
            let receipt=inspect_live_recovery_copy_inner(required_path(&request.destination)?,&scope,key,&input,&check).await.map_err(|_|refused())?;
            serde_json::to_string(&receipt)
        },
    }.map_err(|_|refused())?;
    check()?;
    Ok(output)
}

// The command never accepts arbitrary paths, ports or approval values from
// environment or arguments. The fixed root-owned request is separately pinned.
const LIVE_PORT:u16=18765;
const MAX_REVIEW:usize=1024*1024;
#[derive(Serialize,Deserialize)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct ServeRequest {
    schema:String, scope_sha256:String, store_dir:PathBuf, port:u16,
    review_evidence_sha256:String, decision:String, official_publication:bool,
}
fn parse_serve_request(raw:&[u8],scope_hash:&str,review_hash:&str)->io::Result<ServeRequest> {
    require(raw.len()<=MAX_REQUEST)?;
    let r:ServeRequest=serde_json::from_slice(raw).map_err(|_|refused())?;
    require(raw==receipt_bytes(&r)?.as_slice() && r.schema=="vahedchi-live-serve-request-v1"
        && nonzero_hex(scope_hash,64) && r.scope_sha256==scope_hash
        && nonzero_hex(review_hash,64) && r.review_evidence_sha256==review_hash
        && absolute_path(&r.store_dir) && r.port==LIVE_PORT
        && r.decision=="approved" && !r.official_publication)?;
    Ok(r)
}
/// Independent review evidence is intentionally opaque here. Its SHA-256 is
/// authorized by the exact permit, not by caller-supplied environment values.
/// Root custody is the operator trust boundary, not a claim that this process
/// can verify academic review, host security or off-host recovery itself.
pub(crate) async fn run_serve()->io::Result<()> {
    let scope_input=PinnedInput::load("scope.json",MAX_SCOPE)?;
    let trusted_input=PinnedInput::load("trusted.json",MAX_SCOPE)?;
    let request_input=PinnedInput::load("serve-request.json",MAX_REQUEST)?;
    let evidence=PinnedInput::load("review-evidence.json",MAX_REVIEW)?;
    let permit_input=PinnedInput::load("activation.json",MAX_PERMIT as usize)?;
    let trusted:TrustedIdentities=serde_json::from_slice(&trusted_input.bytes).map_err(|_|refused())?;
    require(trusted_input.bytes==receipt_bytes(&trusted)?)?;
    let scope=validate_scope(&scope_input.bytes,&trusted)?;
    verify_running_binary(&scope)?;
    validate_manual_permit(&permit_input.bytes,&scope,unix_seconds()?)?;
    let permit:ManualPermit=serde_json::from_slice(&permit_input.bytes).map_err(|_|refused())?;
    require(digest(&evidence.bytes)==permit.review_evidence_sha256)?;
    let request=parse_serve_request(&request_input.bytes,scope.scope_sha256(),&permit.review_evidence_sha256)?;
    // Use the identical permit identity and bytes, not a second unbound read.
    let guard=ManualActivationGuard::pin(&permit_input.bytes,
        permit_input.identity,&scope,unix_seconds()?)?;
    let custody=move ||->io::Result<()>{
        scope_input.check()?;trusted_input.check()?;request_input.check()?;
        evidence.check()?;permit_input.check()?;Ok(())
    };
    custody()?;
    serve_live_inner(&request.store_dir,scope,request.port,guard,custody).await.map_err(|_|refused())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;
    fn request()->OperatorRequest {
        OperatorRequest{schema:"vahedchi-live-offline-request-v1".into(),action:Action::Inspect,
            scope_sha256:"a".repeat(64),store_dir:Some("/private/live".into()),
            destination:None,envelope:None,envelope_sha256:None}
    }
    #[test]
    fn exact_request_and_action_shapes()->io::Result<()> {
        let mut r=request();let hash="a".repeat(64);
        assert!(parse_request(&receipt_bytes(&r)?,&hash).is_ok());
        for action in [Action::Initialize,Action::BootstrapRoot] {
            r.action=action;
            assert!(parse_request(&receipt_bytes(&r)?,&hash).is_ok());
            r.destination=Some("/private/extra".into());
            assert!(parse_request(&receipt_bytes(&r)?,&hash).is_err());
            r.destination=None;
        }
        r.action=Action::Inspect;
        assert!(parse_request(&receipt_bytes(&r)?,&"b".repeat(64)).is_err());
        let mut extra=receipt_bytes(&r)?;extra.push(b' ');
        assert!(parse_request(&extra,&hash).is_err());
        r.store_dir=Some("relative".into());
        assert!(parse_request(&receipt_bytes(&r)?,&hash).is_err());
        r.store_dir=Some("/private/../live".into());
        assert!(parse_request(&receipt_bytes(&r)?,&hash).is_err());
        r=request();r.action=Action::StageBackup;
        assert!(parse_request(&receipt_bytes(&r)?,&hash).is_err());
        r.destination=Some("/private/live/backup".into());
        assert!(parse_request(&receipt_bytes(&r)?,&hash).is_err());
        r.destination=Some("/backup/stage".into());
        assert!(parse_request(&receipt_bytes(&r)?,&hash).is_ok());
        r.action=Action::InspectRecovery;r.store_dir=None;
        r.envelope=Some("/backup/input.enc".into());
        assert!(parse_request(&receipt_bytes(&r)?,&hash).is_err());
        r.envelope_sha256=Some("c".repeat(64));
        assert!(parse_request(&receipt_bytes(&r)?,&hash).is_ok());
        r.destination=r.envelope.clone();
        assert!(parse_request(&receipt_bytes(&r)?,&hash).is_err());
        Ok(())
    }
    #[test]
    fn serving_request_is_exact_and_non_public()->io::Result<()> {
        let scope="a".repeat(64);let evidence="b".repeat(64);
        let mut r=ServeRequest{schema:"vahedchi-live-serve-request-v1".into(),
            scope_sha256:scope.clone(),store_dir:"/private/live".into(),port:LIVE_PORT,
            review_evidence_sha256:evidence.clone(),decision:"approved".into(),official_publication:false};
        assert!(parse_serve_request(&receipt_bytes(&r)?,&scope,&evidence).is_ok());
        assert!(parse_serve_request(&receipt_bytes(&r)?,&scope,&"c".repeat(64)).is_err());
        r.port=18766;assert!(parse_serve_request(&receipt_bytes(&r)?,&scope,&evidence).is_err());
        r.port=LIVE_PORT;r.official_publication=true;
        assert!(parse_serve_request(&receipt_bytes(&r)?,&scope,&evidence).is_err());
        r.official_publication=false;r.decision="withdrawn".into();
        assert!(parse_serve_request(&receipt_bytes(&r)?,&scope,&evidence).is_err());
        r.decision="approved".into();r.store_dir="/private/../live".into();
        assert!(parse_serve_request(&receipt_bytes(&r)?,&scope,&evidence).is_err());
        Ok(())
    }
    #[test]
    fn bounded_input_refuses_unsafe_metadata()->io::Result<()> {
        let dir=tempfile::tempdir()?;
        let path=dir.path().join("input");
        write_new(&path,b"abc")?;
        let uid=fs::metadata("/proc/self")?.uid();
        assert!(read_input(&path,uid,3).is_err());
        fs::set_permissions(&path,fs::Permissions::from_mode(0o640))?;
        let (bytes,identity)=read_input(&path,uid,3)?;
        assert_eq!(bytes,b"abc");
        assert_eq!(read_input(&path,uid,3)?.1,identity);
        assert!(read_input(&path,uid,2).is_err());
        assert!(read_input(&path,uid^1,3).is_err());
        let alias=dir.path().join("alias");std::os::unix::fs::symlink(&path,&alias)?;
        assert!(read_input(&alias,uid,3).is_err());
        fs::remove_file(&alias)?;fs::hard_link(&path,&alias)?;
        assert!(read_input(&path,uid,3).is_err());
        Ok(())
    }
}
