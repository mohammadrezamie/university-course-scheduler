// Isolated logical backup proof, no public endpoint or filesystem restore command.
use super::*;
use std::collections::BTreeMap;

const FORMAT:&str="vahedchi-rust-research-backup";
const SCHEMA:u32=14;
const MAX_PLAIN:usize=4*1024*1024;
const MAX_ENVELOPE:usize=8*1024*1024;
struct Table { name:&'static str, columns:&'static str, limit:usize, count:&'static str, size:&'static str, capture:&'static str, insert:&'static str }
const TABLES:[Table;32]=[
    Table { name:"members", columns:"id,token_digest,active", limit:100, count:"SELECT count(*) FROM members", size:"SELECT COALESCE(sum(length(CAST(json_array(id,token_digest,active) AS BLOB))),0) FROM members", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(id,token_digest,active) AS row_json FROM members ORDER BY id)", insert:"INSERT INTO members(id,token_digest,active) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?)" },
    Table { name:"terms", columns:"id,archived,header", limit:1000, count:"SELECT count(*) FROM terms", size:"SELECT COALESCE(sum(length(CAST(json_array(id,archived,header) AS BLOB))),0) FROM terms", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(id,archived,header) AS row_json FROM terms ORDER BY id)", insert:"INSERT INTO terms(id,archived,header) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?)" },
    Table { name:"workspace_revision", columns:"id,revision", limit:1, count:"SELECT count(*) FROM workspace_revision", size:"SELECT COALESCE(sum(length(CAST(json_array(id,revision) AS BLOB))),0) FROM workspace_revision", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(id,revision) AS row_json FROM workspace_revision ORDER BY id)", insert:"INSERT INTO workspace_revision(id,revision) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)" },
    Table { name:"auth_accounts", columns:"id,username,role,salt,generation", limit:100, count:"SELECT count(*) FROM auth_accounts", size:"SELECT COALESCE(sum(length(CAST(json_array(id,username,role,salt,generation) AS BLOB))),0) FROM auth_accounts", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(id,username,role,salt,generation) AS row_json FROM auth_accounts ORDER BY id)", insert:"INSERT INTO auth_accounts(id,username,role,salt,generation) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]') FROM json_each(?)" },
    Table { name:"header_audit", columns:"revision,term,actor,before_header,after_header", limit:100000, count:"SELECT count(*) FROM header_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(revision,term,actor,before_header,after_header) AS BLOB))),0) FROM header_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(revision,term,actor,before_header,after_header) AS row_json FROM header_audit ORDER BY revision)", insert:"INSERT INTO header_audit(revision,term,actor,before_header,after_header) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]') FROM json_each(?)" },
    Table { name:"auth_audit", columns:"id,actor,target,operation,at,before_active,after_active,before_generation,after_generation", limit:100000, count:"SELECT count(*) FROM auth_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(id,actor,target,operation,at,before_active,after_active,before_generation,after_generation) AS BLOB))),0) FROM auth_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(id,actor,target,operation,at,before_active,after_active,before_generation,after_generation) AS row_json FROM auth_audit ORDER BY id)", insert:"INSERT INTO auth_audit(id,actor,target,operation,at,before_active,after_active,before_generation,after_generation) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]'),json_extract(value,'$[8]') FROM json_each(?)" },
    Table { name:"root_recovery_audit", columns:"id,actor,target,at,before_generation,after_generation", limit:100000, count:"SELECT count(*) FROM root_recovery_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(id,actor,target,at,before_generation,after_generation) AS BLOB))),0) FROM root_recovery_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(id,actor,target,at,before_generation,after_generation) AS row_json FROM root_recovery_audit ORDER BY id)", insert:"INSERT INTO root_recovery_audit(id,actor,target,at,before_generation,after_generation) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]') FROM json_each(?)" },
    Table { name:"academic_term_names", columns:"term,name", limit:20, count:"SELECT count(*) FROM academic_term_names", size:"SELECT COALESCE(sum(length(CAST(json_array(term,name) AS BLOB))),0) FROM academic_term_names", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,name) AS row_json FROM academic_term_names ORDER BY term)", insert:"INSERT INTO academic_term_names(term,name) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)" },
    Table { name:"academic_programs", columns:"id,term,major,degree,track", limit:2000, count:"SELECT count(*) FROM academic_programs", size:"SELECT COALESCE(sum(length(CAST(json_array(id,term,major,degree,track) AS BLOB))),0) FROM academic_programs", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(id,term,major,degree,track) AS row_json FROM academic_programs ORDER BY id)", insert:"INSERT INTO academic_programs(id,term,major,degree,track) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]') FROM json_each(?)" },
    Table { name:"academic_audit", columns:"revision,term,actor,operation,record,before_value,after_value,at", limit:100000, count:"SELECT count(*) FROM academic_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(revision,term,actor,operation,record,before_value,after_value,at) AS BLOB))),0) FROM academic_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(revision,term,actor,operation,record,before_value,after_value,at) AS row_json FROM academic_audit ORDER BY revision)", insert:"INSERT INTO academic_audit(revision,term,actor,operation,record,before_value,after_value,at) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]') FROM json_each(?)" },
    Table { name:"catalog_courses", columns:"term,id,code,name,theory,practical", limit:200000, count:"SELECT count(*) FROM catalog_courses", size:"SELECT COALESCE(sum(length(CAST(json_array(term,id,code,name,theory,practical) AS BLOB))),0) FROM catalog_courses", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,id,code,name,theory,practical) AS row_json FROM catalog_courses ORDER BY term,id)", insert:"INSERT INTO catalog_courses(term,id,code,name,theory,practical) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]') FROM json_each(?)" },
    Table { name:"catalog_audit", columns:"revision,term,course,actor,operation,after_value,at", limit:100000, count:"SELECT count(*) FROM catalog_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(revision,term,course,actor,operation,after_value,at) AS BLOB))),0) FROM catalog_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(revision,term,course,actor,operation,after_value,at) AS row_json FROM catalog_audit ORDER BY revision)", insert:"INSERT INTO catalog_audit(revision,term,course,actor,operation,after_value,at) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]') FROM json_each(?)" },
    Table { name:"catalog_instructors", columns:"term,id,name,appointment,department,max_credits,external", limit:200000, count:"SELECT count(*) FROM catalog_instructors", size:"SELECT COALESCE(sum(length(CAST(json_array(term,id,name,appointment,department,max_credits,external) AS BLOB))),0) FROM catalog_instructors", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,id,name,appointment,department,max_credits,external) AS row_json FROM catalog_instructors ORDER BY term,id)", insert:"INSERT INTO catalog_instructors(term,id,name,appointment,department,max_credits,external) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]') FROM json_each(?)" },
    Table { name:"instructor_audit", columns:"revision,term,instructor,actor,operation,after_value,at", limit:100000, count:"SELECT count(*) FROM instructor_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(revision,term,instructor,actor,operation,after_value,at) AS BLOB))),0) FROM instructor_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(revision,term,instructor,actor,operation,after_value,at) AS row_json FROM instructor_audit ORDER BY revision)", insert:"INSERT INTO instructor_audit(revision,term,instructor,actor,operation,after_value,at) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]') FROM json_each(?)" },
    Table { name:"catalog_aliases", columns:"term,course,alias,curriculum,status,entry_from,entry_through", limit:200000, count:"SELECT count(*) FROM catalog_aliases", size:"SELECT COALESCE(sum(length(CAST(json_array(term,course,alias,curriculum,status,entry_from,entry_through) AS BLOB))),0) FROM catalog_aliases", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,course,alias,curriculum,status,entry_from,entry_through) AS row_json FROM catalog_aliases ORDER BY term,course,alias,curriculum)", insert:"INSERT INTO catalog_aliases(term,course,alias,curriculum,status,entry_from,entry_through) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]') FROM json_each(?)" },
    Table { name:"alias_audit", columns:"revision,term,course,alias,curriculum,actor,operation,after_value,at", limit:100000, count:"SELECT count(*) FROM alias_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(revision,term,course,alias,curriculum,actor,operation,after_value,at) AS BLOB))),0) FROM alias_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(revision,term,course,alias,curriculum,actor,operation,after_value,at) AS row_json FROM alias_audit ORDER BY revision)", insert:"INSERT INTO alias_audit(revision,term,course,alias,curriculum,actor,operation,after_value,at) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]'),json_extract(value,'$[8]') FROM json_each(?)" },
    Table { name:"planning_eligibility", columns:"term,instructor,course,status,priority", limit:100000, count:"SELECT count(*) FROM planning_eligibility", size:"SELECT COALESCE(sum(length(CAST(json_array(term,instructor,course,status,priority) AS BLOB))),0) FROM planning_eligibility", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,instructor,course,status,priority) AS row_json FROM planning_eligibility ORDER BY term,instructor,course)", insert:"INSERT INTO planning_eligibility(term,instructor,course,status,priority) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]') FROM json_each(?)" },
    Table { name:"planning_availability", columns:"term,instructor,day,start_minute,end_minute,status", limit:100000, count:"SELECT count(*) FROM planning_availability", size:"SELECT COALESCE(sum(length(CAST(json_array(term,instructor,day,start_minute,end_minute,status) AS BLOB))),0) FROM planning_availability", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,instructor,day,start_minute,end_minute,status) AS row_json FROM planning_availability ORDER BY term,instructor,day,start_minute,end_minute)", insert:"INSERT INTO planning_availability(term,instructor,day,start_minute,end_minute,status) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]') FROM json_each(?)" },
    Table { name:"planning_demand", columns:"term,course,requested", limit:100000, count:"SELECT count(*) FROM planning_demand", size:"SELECT COALESCE(sum(length(CAST(json_array(term,course,requested) AS BLOB))),0) FROM planning_demand", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,course,requested) AS row_json FROM planning_demand ORDER BY term,course)", insert:"INSERT INTO planning_demand(term,course,requested) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?)" },
    Table { name:"planning_audit", columns:"revision,term,actor,kind,record,before_value,after_value,at", limit:100000, count:"SELECT count(*) FROM planning_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(revision,term,actor,kind,record,before_value,after_value,at) AS BLOB))),0) FROM planning_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(revision,term,actor,kind,record,before_value,after_value,at) AS row_json FROM planning_audit ORDER BY revision)", insert:"INSERT INTO planning_audit(revision,term,actor,kind,record,before_value,after_value,at) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]') FROM json_each(?)" },
    Table { name:"timing_profiles", columns:"term,profile", limit:20, count:"SELECT count(*) FROM timing_profiles", size:"SELECT COALESCE(sum(length(CAST(json_array(term,profile) AS BLOB))),0) FROM timing_profiles", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,profile) AS row_json FROM timing_profiles ORDER BY term)", insert:"INSERT INTO timing_profiles(term,profile) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)" },
    Table { name:"timing_slots", columns:"term,id,theory,practical,start_minute,end_minute,break_start,break_end", limit:2080, count:"SELECT count(*) FROM timing_slots", size:"SELECT COALESCE(sum(length(CAST(json_array(term,id,theory,practical,start_minute,end_minute,break_start,break_end) AS BLOB))),0) FROM timing_slots", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,id,theory,practical,start_minute,end_minute,break_start,break_end) AS row_json FROM timing_slots ORDER BY term,id)", insert:"INSERT INTO timing_slots(term,id,theory,practical,start_minute,end_minute,break_start,break_end) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]') FROM json_each(?)" },
    Table { name:"timing_audit", columns:"revision,term,actor,kind,record,after_value,at", limit:100000, count:"SELECT count(*) FROM timing_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(revision,term,actor,kind,record,after_value,at) AS BLOB))),0) FROM timing_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(revision,term,actor,kind,record,after_value,at) AS row_json FROM timing_audit ORDER BY revision)", insert:"INSERT INTO timing_audit(revision,term,actor,kind,record,after_value,at) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]') FROM json_each(?)" },
    Table { name:"resource_rooms", columns:"term,id,name,kind,capacity", limit:40000, count:"SELECT count(*) FROM resource_rooms", size:"SELECT COALESCE(sum(length(CAST(json_array(term,id,name,kind,capacity) AS BLOB))),0) FROM resource_rooms", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,id,name,kind,capacity) AS row_json FROM resource_rooms ORDER BY term,id)", insert:"INSERT INTO resource_rooms(term,id,name,kind,capacity) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]') FROM json_each(?)" },
    Table { name:"resource_availability", columns:"term,room,day,start_minute,end_minute,status", limit:400000, count:"SELECT count(*) FROM resource_availability", size:"SELECT COALESCE(sum(length(CAST(json_array(term,room,day,start_minute,end_minute,status) AS BLOB))),0) FROM resource_availability", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,room,day,start_minute,end_minute,status) AS row_json FROM resource_availability ORDER BY term,room,day,start_minute,end_minute)", insert:"INSERT INTO resource_availability(term,room,day,start_minute,end_minute,status) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]') FROM json_each(?)" },
    Table { name:"resource_expected_sizes", columns:"term,course,expected_size", limit:200000, count:"SELECT count(*) FROM resource_expected_sizes", size:"SELECT COALESCE(sum(length(CAST(json_array(term,course,expected_size) AS BLOB))),0) FROM resource_expected_sizes", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,course,expected_size) AS row_json FROM resource_expected_sizes ORDER BY term,course)", insert:"INSERT INTO resource_expected_sizes(term,course,expected_size) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?)" },
    Table { name:"resource_audit", columns:"revision,term,actor,kind,record,before_value,after_value,at", limit:100000, count:"SELECT count(*) FROM resource_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(revision,term,actor,kind,record,before_value,after_value,at) AS BLOB))),0) FROM resource_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(revision,term,actor,kind,record,before_value,after_value,at) AS row_json FROM resource_audit ORDER BY revision)", insert:"INSERT INTO resource_audit(revision,term,actor,kind,record,before_value,after_value,at) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]') FROM json_each(?)" },
    Table { name:"draft_sections", columns:"term,id,course,instructor,day,slot,room,state,revision,locked", limit:200000, count:"SELECT count(*) FROM draft_sections", size:"SELECT COALESCE(sum(length(CAST(json_array(term,id,course,instructor,day,slot,room,state,revision,locked) AS BLOB))),0) FROM draft_sections", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,id,course,instructor,day,slot,room,state,revision,locked) AS row_json FROM draft_sections ORDER BY term,id)", insert:"INSERT INTO draft_sections(term,id,course,instructor,day,slot,room,state,revision,locked) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]'),json_extract(value,'$[8]'),json_extract(value,'$[9]') FROM json_each(?)" },
    Table { name:"section_audit", columns:"revision,term,section,actor,operation,before_value,after_value,at", limit:100000, count:"SELECT count(*) FROM section_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(revision,term,section,actor,operation,before_value,after_value,at) AS BLOB))),0) FROM section_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(revision,term,section,actor,operation,before_value,after_value,at) AS row_json FROM section_audit ORDER BY revision)", insert:"INSERT INTO section_audit(revision,term,section,actor,operation,before_value,after_value,at) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]') FROM json_each(?)" },
    Table { name:"academic_cohorts", columns:"term,id,program,label", limit:40000, count:"SELECT count(*) FROM academic_cohorts", size:"SELECT COALESCE(sum(length(CAST(json_array(term,id,program,label) AS BLOB))),0) FROM academic_cohorts", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,id,program,label) AS row_json FROM academic_cohorts ORDER BY term,id)", insert:"INSERT INTO academic_cohorts(term,id,program,label) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]') FROM json_each(?)" },
    Table { name:"course_cohort_rules", columns:"term,course,cohort,policy", limit:400000, count:"SELECT count(*) FROM course_cohort_rules", size:"SELECT COALESCE(sum(length(CAST(json_array(term,course,cohort,policy) AS BLOB))),0) FROM course_cohort_rules", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(term,course,cohort,policy) AS row_json FROM course_cohort_rules ORDER BY term,course,cohort)", insert:"INSERT INTO course_cohort_rules(term,course,cohort,policy) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]') FROM json_each(?)" },
    Table { name:"cohort_audit", columns:"revision,term,actor,kind,record,before_value,after_value,at", limit:100000, count:"SELECT count(*) FROM cohort_audit", size:"SELECT COALESCE(sum(length(CAST(json_array(revision,term,actor,kind,record,before_value,after_value,at) AS BLOB))),0) FROM cohort_audit", capture:"SELECT json_group_array(json(row_json)) FROM (SELECT json_array(revision,term,actor,kind,record,before_value,after_value,at) AS row_json FROM cohort_audit ORDER BY revision)", insert:"INSERT INTO cohort_audit(revision,term,actor,kind,record,before_value,after_value,at) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),json_extract(value,'$[6]'),json_extract(value,'$[7]') FROM json_each(?)" },
];

#[derive(Serialize,Deserialize,PartialEq)]
#[serde(deny_unknown_fields)]
struct Snapshot {
    format:String,
    schema:u32,
    tables:BTreeMap<String,Vec<Vec<Value>>>,
}

fn validate_shape(s:&Snapshot)->laravel::Result<()> {
    laravel::abort_unless(s.format==FORMAT && s.schema==SCHEMA && s.tables.len()==TABLES.len(),422)?;
    for Table {name,columns,limit,..} in TABLES {
        let rows=s.tables.get(name);
        laravel::abort_unless(rows.is_some(),422)?;
        let rows=rows.expect("checked");
        laravel::abort_unless(rows.len()<=limit && rows.iter().all(|r|r.len()==columns.split(',').count()),422)?;
    }
    laravel::abort_unless(s.tables["workspace_revision"].len()==1,422)?;
    laravel::abort_unless(s.tables["auth_audit"].len()+s.tables["root_recovery_audit"].len()<=100000,422)?;
    laravel::abort_unless(serde_json::to_vec(s)?.len()<=MAX_PLAIN,422)?;
    Ok(())
}

async fn validate_db(tx:&mut db::Transaction<'_>)->laravel::Result<()> {
    laravel::abort_unless(tx.query("PRAGMA quick_check").scalar::<String>().await?.as_deref()==Some("ok"),409)?;
    laravel::abort_unless(tx.query("PRAGMA foreign_key_check").select_one().await?.is_none(),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM migrations").scalar::<i64>().await?==Some(SCHEMA as i64),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM auth_accounts a JOIN members m ON m.id=a.id WHERE a.role='root' AND m.active=1").scalar::<i64>().await?==Some(1),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM members m LEFT JOIN auth_accounts a ON a.id=m.id WHERE a.id IS NULL").scalar::<i64>().await?==Some(0),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM members m JOIN auth_accounts a ON a.id=m.id WHERE length(m.token_digest)<>64 OR m.token_digest GLOB '*[^0-9a-f]*' OR length(a.salt)<>64 OR a.salt GLOB '*[^0-9a-f]*'").scalar::<i64>().await?==Some(0),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM catalog_courses c LEFT JOIN catalog_audit a ON a.term=c.term AND a.course=c.id WHERE a.revision IS NULL OR json_extract(a.after_value,'$.id') IS NOT c.id OR json_extract(a.after_value,'$.term') IS NOT c.term OR json_extract(a.after_value,'$.code') IS NOT c.code OR json_extract(a.after_value,'$.name') IS NOT c.name OR json_extract(a.after_value,'$.theoryCredits') IS NOT c.theory OR json_extract(a.after_value,'$.practicalCredits') IS NOT c.practical OR json_extract(a.after_value,'$.type') IS NOT CASE WHEN c.theory>0 AND c.practical>0 THEN 'mixed' WHEN c.theory>0 THEN 'theory' ELSE 'practical' END").scalar::<i64>().await?==Some(0),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM catalog_instructors i LEFT JOIN instructor_audit a ON a.term=i.term AND a.instructor=i.id WHERE a.revision IS NULL OR json_extract(a.after_value,'$.id') IS NOT i.id OR json_extract(a.after_value,'$.term') IS NOT i.term OR json_extract(a.after_value,'$.name') IS NOT i.name OR json_extract(a.after_value,'$.appointment') IS NOT i.appointment OR json_extract(a.after_value,'$.department') IS NOT i.department OR json_type(a.after_value,'$.maxCredits') IS NULL OR json_extract(a.after_value,'$.maxCredits') IS NOT i.max_credits OR json_type(a.after_value,'$.external') IS NOT CASE WHEN i.external=1 THEN 'true' ELSE 'false' END").scalar::<i64>().await?==Some(0),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM catalog_aliases l LEFT JOIN alias_audit a ON a.term=l.term AND a.course=l.course AND a.alias=l.alias AND a.curriculum=l.curriculum WHERE a.revision IS NULL OR json_extract(a.after_value,'$.term') IS NOT l.term OR json_extract(a.after_value,'$.course') IS NOT l.course OR json_extract(a.after_value,'$.alias') IS NOT l.alias OR json_extract(a.after_value,'$.curriculum') IS NOT l.curriculum OR json_extract(a.after_value,'$.status') IS NOT l.status OR json_extract(a.after_value,'$.entryFrom') IS NOT l.entry_from OR json_extract(a.after_value,'$.entryThrough') IS NOT l.entry_through OR json_type(a.after_value,'$.approved') IS NOT CASE WHEN l.status IN ('تأییدشده','تأیید آزمایشی') THEN 'true' ELSE 'false' END").scalar::<i64>().await?==Some(0),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM catalog_aliases l JOIN catalog_courses c ON c.term=l.term AND c.id=l.alias WHERE l.status IN ('تأییدشده','تأیید آزمایشی') AND c.id<>l.course").scalar::<i64>().await?==Some(0),409)?;
    // Immutable structural section invariants, not a claim of current planning approval.
    laravel::abort_unless(tx.query("SELECT count(*) FROM draft_sections s JOIN timing_slots t ON t.term=s.term AND t.id=s.slot JOIN catalog_courses c ON c.term=s.term AND c.id=s.course JOIN timing_profiles p ON p.term=s.term WHERE c.theory<>t.theory OR c.practical<>t.practical OR NOT EXISTS(SELECT 1 FROM json_each(p.profile,'$.days') WHERE value=s.day)").scalar::<i64>().await?==Some(0),409)?;
    laravel::abort_unless(tx.query("SELECT a.id FROM draft_sections a JOIN draft_sections b ON a.term=b.term AND a.day=b.day AND a.id<b.id AND a.state='draft' AND b.state='draft' AND (a.instructor=b.instructor OR a.room=b.room) JOIN timing_slots x ON x.term=a.term AND x.id=a.slot JOIN timing_slots y ON y.term=b.term AND y.id=b.slot WHERE x.start_minute<y.end_minute AND y.start_minute<x.end_minute LIMIT 1").select_one().await?.is_none(),409)?;
    laravel::abort_unless(tx.query("SELECT s.instructor FROM draft_sections s JOIN catalog_courses c ON c.term=s.term AND c.id=s.course JOIN catalog_instructors i ON i.term=s.term AND i.id=s.instructor WHERE s.state='draft' AND i.max_credits IS NOT NULL GROUP BY s.term,s.instructor,i.max_credits HAVING sum(c.theory+c.practical)>i.max_credits LIMIT 1").select_one().await?.is_none(),409)?;
    let revision=tx.query("SELECT revision FROM workspace_revision WHERE id=1").scalar::<i64>().await?;
    let count=tx.query("SELECT count(*) FROM (SELECT revision FROM header_audit UNION ALL SELECT revision FROM academic_audit UNION ALL SELECT revision FROM catalog_audit UNION ALL SELECT revision FROM instructor_audit UNION ALL SELECT revision FROM alias_audit UNION ALL SELECT revision FROM planning_audit UNION ALL SELECT revision FROM timing_audit UNION ALL SELECT revision FROM resource_audit UNION ALL SELECT revision FROM section_audit UNION ALL SELECT revision FROM cohort_audit)").scalar::<i64>().await?;
    let max=tx.query("SELECT COALESCE(max(revision),0) FROM (SELECT revision FROM header_audit UNION ALL SELECT revision FROM academic_audit UNION ALL SELECT revision FROM catalog_audit UNION ALL SELECT revision FROM instructor_audit UNION ALL SELECT revision FROM alias_audit UNION ALL SELECT revision FROM planning_audit UNION ALL SELECT revision FROM timing_audit UNION ALL SELECT revision FROM resource_audit UNION ALL SELECT revision FROM section_audit UNION ALL SELECT revision FROM cohort_audit)").scalar::<i64>().await?;
    laravel::abort_unless(revision.is_some() && revision==count && count==max && count.unwrap_or(100001)<=100000,409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM (SELECT revision FROM header_audit UNION ALL SELECT revision FROM academic_audit UNION ALL SELECT revision FROM catalog_audit UNION ALL SELECT revision FROM instructor_audit UNION ALL SELECT revision FROM alias_audit UNION ALL SELECT revision FROM planning_audit UNION ALL SELECT revision FROM timing_audit UNION ALL SELECT revision FROM resource_audit UNION ALL SELECT revision FROM section_audit UNION ALL SELECT revision FROM cohort_audit) GROUP BY revision HAVING count(*)>1").scalar::<i64>().await?.is_none(),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM header_audit WHERE revision<1 OR NOT json_valid(before_header) OR NOT json_valid(after_header)").scalar::<i64>().await?==Some(0),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM terms t WHERE COALESCE(t.header,'null')<>COALESCE((SELECT h.after_header FROM header_audit h WHERE h.term=t.id ORDER BY h.revision DESC LIMIT 1),'null')").scalar::<i64>().await?==Some(0),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM auth_audit h JOIN auth_accounts a ON a.id=h.actor JOIN auth_accounts t ON t.id=h.target WHERE a.role<>'root' OR t.role<>'member'").scalar::<i64>().await?==Some(0),409)?;
    laravel::abort_unless(tx.query("SELECT count(*) FROM root_recovery_audit h JOIN auth_accounts a ON a.id=h.target WHERE a.role<>'root'").scalar::<i64>().await?==Some(0),409)?;
    Ok(())
}

// Exact planning history replay: every current record must equal the last authenticated event.
// Historical before-values must chain; reject unknown kind/identity or malformed values.
fn validate_planning(s:&Snapshot)->laravel::Result<()> {
    let mut replay=BTreeMap::<(String,String,String),Value>::new();
    for row in &s.tables["planning_audit"] {
        let term=row[1].as_str().unwrap_or_default();
        let kind=row[3].as_str().unwrap_or_default();
        let key=row[4].as_str().unwrap_or_default();
        let before:Value=serde_json::from_str(row[5].as_str().unwrap_or_default())?;
        let after:Value=serde_json::from_str(row[6].as_str().unwrap_or_default())?;
        laravel::abort_unless(after["term"].as_str()==Some(term)&&planning::record_key(kind,&after).as_deref()==Some(key),409)?;
        let k=(kind.to_owned(),term.to_owned(),key.to_owned());
        laravel::abort_unless(replay.get(&k).unwrap_or(&Value::Null)==&before,409)?;
        replay.insert(k,after);
    }
    let mut current=BTreeMap::<(String,String,String),Value>::new();
    for row in &s.tables["planning_eligibility"] {
        let v=json!({"term":row[0],"instructor":row[1],"course":row[2],"status":row[3],"priority":row[4]});
        let key=planning::record_key("eligibility",&v);
        laravel::abort_unless(key.is_some(),409)?;
        let k=("eligibility".to_owned(),v["term"].as_str().expect("checked").to_owned(),key.expect("checked"));
        laravel::abort_unless(current.insert(k,v).is_none(),409)?;
    }
    for row in &s.tables["planning_availability"] {
        let v=json!({"term":row[0],"instructor":row[1],"day":row[2],"startMinute":row[3],"endMinute":row[4],"status":row[5]});
        let key=planning::record_key("availability",&v);
        laravel::abort_unless(key.is_some(),409)?;
        let k=("availability".to_owned(),v["term"].as_str().expect("checked").to_owned(),key.expect("checked"));
        laravel::abort_unless(current.insert(k,v).is_none(),409)?;
    }
    for row in &s.tables["planning_demand"] {
        let v=json!({"term":row[0],"course":row[1],"requested":row[2]});
        let key=planning::record_key("demand",&v);
        laravel::abort_unless(key.is_some(),409)?;
        let k=("demand".to_owned(),v["term"].as_str().expect("checked").to_owned(),key.expect("checked"));
        laravel::abort_unless(current.insert(k,v).is_none(),409)?;
    }
    laravel::abort_unless(replay==current,409)?;
    Ok(())
}

async fn capture_tx(tx:&mut db::Transaction<'_>)->laravel::Result<Snapshot> {
    validate_db(tx).await?;
    let mut tables=BTreeMap::new();
    let mut estimated=0usize;
    // Identifiers are hardcoded, never accepted from an archive or request.
    for table in TABLES {
        let count=tx.query(table.count).scalar::<i64>().await?.unwrap_or(i64::MAX);
        laravel::abort_unless(count>=0 && count<=table.limit as i64,422)?;
        let bytes=tx.query(table.size).scalar::<i64>().await?.unwrap_or(i64::MAX);
        laravel::abort_unless(bytes>=0 && bytes<=MAX_PLAIN as i64,422)?;
        estimated=estimated.saturating_add(bytes as usize).saturating_add(count as usize);
        laravel::abort_unless(estimated<=MAX_PLAIN,422)?;
        let text=tx.query(table.capture).scalar::<String>().await?.expect("aggregate");
        tables.insert(table.name.to_owned(),serde_json::from_str::<Vec<Vec<Value>>>(&text)?);
    }
    let snapshot=Snapshot{format:FORMAT.to_owned(),schema:SCHEMA,tables};
    validate_shape(&snapshot)?;
    validate_planning(&snapshot)?;
    timing::validate_snapshot(&snapshot.tables)?;
    resources::validate_snapshot(&snapshot.tables)?;
    sections::validate_snapshot(&snapshot.tables)?;
    cohorts::validate_snapshot(&snapshot.tables)?;
    Ok(snapshot)
}

async fn capture(conn:&db::Connection)->laravel::Result<Snapshot> {
    conn.transaction(async |tx| {capture_tx(tx).await}).await
}

fn seal(key:&[u8;32],snapshot:&Snapshot)->laravel::Result<String> {
    validate_shape(snapshot)?;
    let crypt=Encrypter::new(key,Cipher::Aes256Gcm)?;
    let envelope=crypt.encrypt(snapshot)?;
    laravel::abort_unless(envelope.len()<=MAX_ENVELOPE,422)?;
    Ok(envelope)
}

fn open(key:&[u8;32],envelope:&str)->laravel::Result<Snapshot> {
    laravel::abort_unless(!envelope.is_empty() && envelope.len()<=MAX_ENVELOPE,422)?;
    let crypt=Encrypter::new(key,Cipher::Aes256Gcm)?;
    // Authenticate before interpreting any snapshot content.
    let mut snapshot:Snapshot=crypt.decrypt(envelope)?;
    // Explicit lossless schema-3 upgrade: no academic fields existed, do not invent names.
    if matches!(snapshot.schema,3|4|5|6|7|8|9|10|11|12|13) {
        let old_count=match snapshot.schema {3=>7,4=>10,5=>12,6=>14,7=>16,8=>20,9=>23,10=>27,_=>29};
        laravel::abort_unless(snapshot.tables.len()==old_count && TABLES[..old_count].iter().all(|t|snapshot.tables.contains_key(t.name)),422)?;
        for table in &TABLES[old_count..] {snapshot.tables.insert(table.name.to_owned(),Vec::new());}
        // Legacy snapshots predate generated low-credit slots; never reinterpret an illegal old row.
        if snapshot.schema<12 {laravel::abort_unless(snapshot.tables["timing_slots"].iter().all(|r|r.len()==8&&!(r[3]==0&&r[2].as_i64().is_some_and(|n|(1..=3).contains(&n)))),422)?;}
        if snapshot.schema<13 {
            for row in snapshot.tables.get_mut("draft_sections").expect("table"){laravel::abort_unless(row.len()==9,422)?;row.push(json!(0));}
            for row in &snapshot.tables["section_audit"]{laravel::abort_unless(row.len()==8&&matches!(row[4].as_str(),Some("create"|"cancel")),422)?;}
        }
        snapshot.schema=SCHEMA;
    }
    validate_shape(&snapshot)?;
    Ok(snapshot)
}

// A private, freshly migrated, caller-owned test database only. No path or live DB is accepted.
// All inserts and exact logical reconciliation occur in one transaction.
async fn restore(conn:&db::Connection,key:&[u8;32],envelope:&str)->laravel::Result<()> {
    let snapshot=open(key,envelope)?;
    conn.transaction(async |tx| {
        tx.query("UPDATE auth_throttle SET attempts=attempts WHERE id=1").update().await?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM migrations").scalar::<i64>().await?==Some(SCHEMA as i64),409)?;
        laravel::abort_unless(tx.query("SELECT count(*) FROM workspace_revision WHERE id=1 AND revision=0").scalar::<i64>().await?==Some(1),409)?;
        for table in TABLES {
            if table.name=="workspace_revision" {continue;}
            laravel::abort_unless(tx.query(table.count).scalar::<i64>().await?==Some(0),409)?;
        }
        laravel::abort_unless(tx.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?==Some(0),409)?;
        tx.query("DELETE FROM workspace_revision").delete().await?;
        for table in TABLES {
            let rows=serde_json::to_string(&snapshot.tables[table.name])?;
            tx.query(table.insert).bind(rows).insert().await?;
        }
        let restored=capture_tx(tx).await?;
        laravel::abort_unless(restored==snapshot,409)?;
        Ok(())
    }).await
}

#[tokio::test]
async fn authenticated_snapshot_restore_and_rejection() -> laravel::Result<()> {
    let source_dir=tempfile::tempdir()?;
    let source=app(source_dir.path(),true);
    source.command("migrate").await.assert_successful();
    let db=connection(&source).await?;
    let original=accounts::seed(&db,"synthetic-root","root","root").await?;
    let member_secret=accounts::seed(&db,"synthetic-member","member","member").await?;
    let member=accounts::login_token(&source,"member",&member_secret).await;
    db.query("INSERT INTO terms VALUES (?,0,NULL),(?,1,NULL)").bind(TERM).bind(ARCHIVED).insert().await?;
    browser(&source,"/research/v1/header/write").cookie(SESSION_COOKIE,&member).json(body(TERM,0,"رشته آزمایشی")).await.assert_ok();
    let recovered=accounts::recover_root_offline(&db,"synthetic-root",1).await?;
    let root=accounts::login_token(&source,"root",&recovered).await;
    browser(&source,"/research/v1/auth/manage").cookie(SESSION_COOKIE,&root).json(json!({"operation":"disable","username":"member"})).await.assert_ok();
    let snapshot=capture(&db).await?;
    // Random independent test keys generated by the framework's OS RNG.
    let key:[u8;32]=Encrypter::new(Encrypter::generate_key(Cipher::Aes256Gcm),Cipher::Aes256Gcm)?.key().try_into().expect("256 bit key");
    let wrong:[u8;32]=Encrypter::new(Encrypter::generate_key(Cipher::Aes256Gcm),Cipher::Aes256Gcm)?.key().try_into().expect("256 bit key");
    let envelope=seal(&key,&snapshot)?;
    let mut legacy:Snapshot=serde_json::from_str(&serde_json::to_string(&snapshot)?)?;
    legacy.schema=3;
    for table in &TABLES[7..] {legacy.tables.remove(table.name);}
    let legacy_envelope=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&legacy)?;
    assert!(open(&key,&legacy_envelope)?==snapshot);
    legacy.schema=4;
    for table in &TABLES[7..10] {legacy.tables.insert(table.name.to_owned(),Vec::new());}
    let v4=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&legacy)?;
    assert!(open(&key,&v4)?==snapshot);
    legacy.schema=5;
    for table in &TABLES[10..12] {legacy.tables.insert(table.name.to_owned(),Vec::new());}
    let v5=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&legacy)?;
    assert!(open(&key,&v5)?==snapshot);
    legacy.schema=6;
    for table in &TABLES[12..14] {legacy.tables.insert(table.name.to_owned(),Vec::new());}
    let v6=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&legacy)?;
    assert!(open(&key,&v6)?==snapshot);
    legacy.schema=7;
    for table in &TABLES[14..16] {legacy.tables.insert(table.name.to_owned(),Vec::new());}
    let v7=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&legacy)?;
    assert!(open(&key,&v7)?==snapshot);
    legacy.schema=8;
    for table in &TABLES[16..20] {legacy.tables.insert(table.name.to_owned(),Vec::new());}
    let v8=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&legacy)?;
    assert!(open(&key,&v8)?==snapshot);
    legacy.schema=9;
    for table in &TABLES[20..23] {legacy.tables.insert(table.name.to_owned(),Vec::new());}
    let v9=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&legacy)?;
    assert!(open(&key,&v9)?==snapshot);
    legacy.schema=10;
    for table in &TABLES[23..27] {legacy.tables.insert(table.name.to_owned(),Vec::new());}
    let v10=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&legacy)?;
    assert!(open(&key,&v10)?==snapshot);
    legacy.schema=11;
    for table in &TABLES[27..29] {legacy.tables.insert(table.name.to_owned(),Vec::new());}
    let v11=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&legacy)?;
    assert!(open(&key,&v11)?==snapshot);
    legacy.schema=12;
    let v12=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&legacy)?;
    assert!(open(&key,&v12)?==snapshot);
    legacy.schema=13;
    let v13=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&legacy)?;
    assert!(open(&key,&v13)?==snapshot);
    assert_ne!(envelope,seal(&key,&snapshot)?);
    assert!(!envelope.contains("synthetic-root"));
    assert!(open(&wrong,&envelope).is_err());
    let mut damaged=envelope.clone().into_bytes();
    let index=damaged.len()/2;
    damaged[index]=if damaged[index]==b'A' {b'B'} else {b'A'};
    let damaged=String::from_utf8(damaged).expect("ASCII envelope");
    assert!(open(&key,&damaged).is_err());
    assert!(open(&key,&envelope[..envelope.len()/2]).is_err());
    assert!(open(&key,&"x".repeat(MAX_ENVELOPE+1)).is_err());
    let mut invalid=open(&key,&envelope)?;
    invalid.schema=SCHEMA+1;
    let unsupported=Encrypter::new(key,Cipher::Aes256Gcm)?.encrypt(&invalid)?;
    assert!(open(&key,&unsupported).is_err());

    let target_dir=tempfile::tempdir()?;
    let target=app(target_dir.path(),true);
    target.command("migrate").await.assert_successful();
    let target_db=connection(&target).await?;
    assert!(restore(&target_db,&wrong,&envelope).await.is_err());
    assert!(restore(&target_db,&key,&damaged).await.is_err());
    // Authenticated but inconsistent records must roll back, not leave partial inserts.
    let mut invalid=open(&key,&envelope)?;
    invalid.tables.get_mut("workspace_revision").unwrap()[0][1]=json!(2);
    let inconsistent=seal(&key,&invalid)?;
    assert!(restore(&target_db,&key,&inconsistent).await.is_err());
    assert_eq!(target_db.query("SELECT count(*) FROM members").scalar::<i64>().await?,Some(0));
    assert_eq!(target_db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(0));
    restore(&target_db,&key,&envelope).await?;
    assert!(capture(&target_db).await?==snapshot);
    assert!(restore(&target_db,&key,&envelope).await.is_err());
    assert_eq!(target_db.query("SELECT count(*) FROM auth_sessions").scalar::<i64>().await?,Some(0));
    target_db.close().await;
    drop(target);
    let target=app(target_dir.path(),false);
    target.command("migrate").await.assert_successful();
    browser(&target,"/research/v1/header/read").cookie(SESSION_COOKIE,&root).json(json!({"term":TERM})).await.assert_status(401);
    browser(&target,"/research/v1/auth/login").json(json!({"username":"root","secret":original})).await.assert_status(401);
    browser(&target,"/research/v1/auth/login").json(json!({"username":"member","secret":member_secret})).await.assert_status(401);
    let fresh=accounts::login_token(&target,"root",&recovered).await;
    browser(&target,"/research/v1/header/read").cookie(SESSION_COOKIE,&fresh).json(json!({"term":TERM})).await.assert_ok().assert_json(json!({"revision":1,"header":expected("رشته آزمایشی")}));
    browser(&target,"/research/v1/header/write").cookie(SESSION_COOKIE,&fresh).json(body(ARCHIVED,1,"Denied")).await.assert_status(403);
    let target_db=connection(&target).await?;
    assert!(capture(&target_db).await?==snapshot);
    assert!(capture(&db).await?==snapshot);
    target_db.close().await;
    db.close().await;
    Ok(())
}

#[tokio::test]
async fn academic_snapshot_round_trip()->laravel::Result<()>{
    let source_dir=tempfile::tempdir()?;let source=app(source_dir.path(),true);
    source.command("migrate").await.assert_successful();let db=connection(&source).await?;
    let secret=accounts::seed(&db,"synthetic-root","root","root").await?;
    let token=accounts::login_token(&source,"root",&secret).await;
    browser(&source,"/research/v1/academic/term/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":0,"name":"First"})).await.assert_ok();
    browser(&source,"/research/v1/academic/program/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":1,"term":"T-R-1","major":"برق","degree":"کارشناسی"})).await.assert_ok();
    browser(&source,"/research/v1/header/write").cookie(SESSION_COOKIE,&token).json(body("T-R-1",2,"Preserved")).await.assert_ok();
    browser(&source,"/research/v1/catalog/course/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":3,"term":"T-R-1","id":"C1","code":"001","name":"Synthetic","theoryCredits":2,"practicalCredits":1})).await.assert_ok();
    browser(&source,"/research/v1/catalog/instructor/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":4,"term":"T-R-1","id":"I1","name":"Synthetic","appointment":"مدعو","department":"","maxCredits":null,"external":false})).await.assert_ok();
    browser(&source,"/research/v1/catalog/alias/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":5,"term":"T-R-1","course":"C1","alias":"Former","curriculum":"A","status":"تأییدشده","entryFrom":"1400","entryThrough":"1402"})).await.assert_ok();
    browser(&source,"/research/v1/planning/eligibility/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":6,"term":"T-R-1","instructor":"I1","course":"C1","status":"تأییدشده","priority":null})).await.assert_ok();
    browser(&source,"/research/v1/planning/availability/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":7,"term":"T-R-1","instructor":"I1","day":"Saturday","startMinute":600,"endMinute":720,"status":"نامشخص"})).await.assert_ok();
    browser(&source,"/research/v1/planning/demand/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":8,"term":"T-R-1","course":"C1","requested":0})).await.assert_ok();
    browser(&source,"/research/v1/planning/demand/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":9,"term":"T-R-1","course":"C1","requested":3})).await.assert_ok();
    browser(&source,"/research/v1/timing/profile/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":10,"term":"T-R-1","profile":timing::synthetic_profile()})).await.assert_ok();
    browser(&source,"/research/v1/timing/slot/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":11,"term":"T-R-1","theoryCredits":1,"practicalCredits":1,"startMinute":660,"endMinute":840,"breakStartMinute":730,"breakEndMinute":760})).await.assert_ok();
    browser(&source,"/research/v1/resources/room/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":12,"term":"T-R-1","id":"R1","name":"Synthetic","kind":"mixed","capacity":40})).await.assert_ok();
    browser(&source,"/research/v1/resources/availability/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":13,"term":"T-R-1","room":"R1","day":"Saturday","startMinute":600,"endMinute":900,"status":"تأییدشده"})).await.assert_ok();
    browser(&source,"/research/v1/resources/expected-size/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":14,"term":"T-R-1","course":"C1","expectedSize":30})).await.assert_ok();
    browser(&source,"/research/v1/timing/slot/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":15,"term":"T-R-1","theoryCredits":2,"practicalCredits":1,"startMinute":480,"endMinute":680})).await.assert_ok();
    browser(&source,"/research/v1/planning/availability/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":16,"term":"T-R-1","instructor":"I1","day":"Saturday","startMinute":480,"endMinute":680,"status":"تأییدشده"})).await.assert_ok();
    browser(&source,"/research/v1/resources/availability/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":17,"term":"T-R-1","room":"R1","day":"Saturday","startMinute":480,"endMinute":600,"status":"تأییدشده"})).await.assert_ok();
    browser(&source,"/research/v1/sections/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":18,"term":"T-R-1","course":"C1","instructor":"I1","day":"Saturday","slot":"M_R_2_1_480_680_-1_-1","room":"R1"})).await.assert_ok().assert_json(json!({"committed":true}));
    browser(&source,"/research/v1/sections/cancel").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":19,"expectedSectionRevision":1,"term":"T-R-1","id":"S-R-19"})).await.assert_ok();
    browser(&source,"/research/v1/sections/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":20,"term":"T-R-1","course":"C1","instructor":"I1","day":"Saturday","slot":"M_R_2_1_480_680_-1_-1","room":"R1"})).await.assert_ok().assert_json(json!({"committed":true}));
    browser(&source,"/research/v1/timing/theory-persist").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":21,"term":"T-R-1","credits":2,"id":"T2_0800"})).await.assert_ok();
    browser(&source,"/research/v1/sections/lock").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":22,"expectedSectionRevision":1,"term":"T-R-1","id":"S-R-21","locked":true})).await.assert_ok();
    browser(&source,"/research/v1/sections/lock").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":23,"expectedSectionRevision":2,"term":"T-R-1","id":"S-R-21","locked":false})).await.assert_ok();
    browser(&source,"/research/v1/sections/update").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":24,"expectedSectionRevision":3,"term":"T-R-1","id":"S-R-21","course":"C1","instructor":"I1","day":"Saturday","slot":"M_R_2_1_480_680_-1_-1","room":"R1"})).await.assert_ok().assert_json(json!({"committed":true}));
    browser(&source,"/research/v1/sections/lock").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":25,"expectedSectionRevision":4,"term":"T-R-1","id":"S-R-21","locked":true})).await.assert_ok();
    browser(&source,"/research/v1/cohorts/create").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":26,"term":"T-R-1","id":"G","program":"P-R-2","label":"Synthetic"})).await.assert_ok();
    browser(&source,"/research/v1/cohorts/rule/save").cookie(SESSION_COOKIE,&token).json(json!({"expectedRevision":27,"term":"T-R-1","course":"C1","cohort":"G","policy":"hard"})).await.assert_ok();
    let snapshot=capture(&db).await?;
    let key:[u8;32]=Encrypter::new(Encrypter::generate_key(Cipher::Aes256Gcm),Cipher::Aes256Gcm)?.key().try_into().expect("key");
    let target_dir=tempfile::tempdir()?;let target=app(target_dir.path(),true);
    target.command("migrate").await.assert_successful();let target_db=connection(&target).await?;
    let mut broken:Snapshot=serde_json::from_str(&serde_json::to_string(&snapshot)?)?;
    // Target the demand update by stable revision and operation, not the last event.
    // Later availability inserts have null before-values, so that mutation would be a no-op.
    let changed=broken.tables.get_mut("planning_audit").expect("audit").iter_mut()
        .find(|row|row[0]==10&&row[3]=="demand").expect("demand update");
    assert_ne!(changed[5],json!("null"));
    changed[5]=json!("null");
    assert!(broken!=snapshot,"tamper fixture must actually differ");
    assert!(restore(&target_db,&key,&seal(&key,&broken)?).await.is_err());
    assert_eq!(target_db.query("SELECT count(*) FROM members").scalar::<i64>().await?,Some(0));
    let mut broken_timing:Snapshot=serde_json::from_str(&serde_json::to_string(&snapshot)?)?;
    broken_timing.tables.get_mut("timing_slots").expect("slots")[0][5]=json!(841);
    assert!(restore(&target_db,&key,&seal(&key,&broken_timing)?).await.is_err());
    assert_eq!(target_db.query("SELECT count(*) FROM members").scalar::<i64>().await?,Some(0));
    let mut broken_resource:Snapshot=serde_json::from_str(&serde_json::to_string(&snapshot)?)?;
    broken_resource.tables.get_mut("resource_rooms").expect("rooms")[0][4]=json!(0);
    assert!(restore(&target_db,&key,&seal(&key,&broken_resource)?).await.is_err());
    assert_eq!(target_db.query("SELECT count(*) FROM members").scalar::<i64>().await?,Some(0));
    let mut broken_section:Snapshot=serde_json::from_str(&serde_json::to_string(&snapshot)?)?;
    broken_section.tables.get_mut("draft_sections").expect("sections")[0][7]=json!("draft");
    broken_section.tables.get_mut("draft_sections").expect("sections")[0][8]=json!(1);
    assert!(restore(&target_db,&key,&seal(&key,&broken_section)?).await.is_err());
    assert_eq!(target_db.query("SELECT count(*) FROM members").scalar::<i64>().await?,Some(0));
    let mut broken_generated:Snapshot=serde_json::from_str(&serde_json::to_string(&snapshot)?)?;
    let generated=broken_generated.tables.get_mut("timing_slots").expect("slots").iter_mut().find(|r|r[1]=="T2_0800").expect("generated");
    generated[5]=json!(581);
    assert!(restore(&target_db,&key,&seal(&key,&broken_generated)?).await.is_err());
    assert_eq!(target_db.query("SELECT count(*) FROM members").scalar::<i64>().await?,Some(0));
    let mut broken_lock:Snapshot=serde_json::from_str(&serde_json::to_string(&snapshot)?)?;
    let locked=broken_lock.tables.get_mut("draft_sections").expect("sections").iter_mut().find(|r|r[1]=="S-R-21").expect("locked");
    assert_eq!(locked[9],1);locked[9]=json!(0);
    assert!(restore(&target_db,&key,&seal(&key,&broken_lock)?).await.is_err());
    assert_eq!(target_db.query("SELECT count(*) FROM members").scalar::<i64>().await?,Some(0));
    let mut broken_cohort:Snapshot=serde_json::from_str(&serde_json::to_string(&snapshot)?)?;
    broken_cohort.tables.get_mut("course_cohort_rules").expect("rules")[0][3]=json!("none");
    assert!(restore(&target_db,&key,&seal(&key,&broken_cohort)?).await.is_err());
    assert_eq!(target_db.query("SELECT count(*) FROM members").scalar::<i64>().await?,Some(0));
    restore(&target_db,&key,&seal(&key,&snapshot)?).await?;
    assert!(capture(&target_db).await?==snapshot);
    let fresh=accounts::login_token(&target,"root",&secret).await;
    browser(&target,"/research/v1/academic/read").cookie(SESSION_COOKIE,&fresh).json(json!({})).await.assert_ok().assert_json(json!({"revision":28,"terms":[{"id":"T-R-1","name":"First","archived":false}],"programs":[{"id":"P-R-2","term":"T-R-1","major":"برق","degree":"کارشناسی","track":""}]}));
    browser(&target,"/research/v1/catalog/read").cookie(SESSION_COOKIE,&fresh).json(json!({"term":"T-R-1"})).await.assert_ok().assert_json(json!({"revision":28,"courses":[{"id":"C1","code":"001","type":"mixed"}]}));
    browser(&target,"/research/v1/catalog/instructors/read").cookie(SESSION_COOKIE,&fresh).json(json!({"term":"T-R-1"})).await.assert_ok().assert_exact_json(json!({"revision":28,"term":"T-R-1","archived":false,"instructors":[{"term":"T-R-1","id":"I1","name":"Synthetic","appointment":"مدعو","department":"","maxCredits":null,"external":false}]}));
    browser(&target,"/research/v1/catalog/course/resolve").cookie(SESSION_COOKIE,&fresh).json(json!({"term":"T-R-1","reference":"Former","curriculum":"A"})).await.assert_ok().assert_exact_json(json!({"revision":28,"term":"T-R-1","course":"C1"}));
    browser(&target,"/research/v1/planning/read").cookie(SESSION_COOKIE,&fresh).json(json!({"term":"T-R-1"})).await.assert_exact_json(json!({"revision":28,"term":"T-R-1","archived":false,"eligibility":[{"term":"T-R-1","instructor":"I1","course":"C1","status":"تأییدشده","priority":null}],"availability":[{"term":"T-R-1","instructor":"I1","day":"Saturday","startMinute":480,"endMinute":680,"status":"تأییدشده"},{"term":"T-R-1","instructor":"I1","day":"Saturday","startMinute":600,"endMinute":720,"status":"نامشخص"}],"demand":[{"term":"T-R-1","course":"C1","requested":3}]}));
    browser(&target,"/research/v1/timing/read").cookie(SESSION_COOKIE,&fresh).json(json!({"term":"T-R-1"})).await.assert_ok().assert_json(json!({"revision":28,"slots":[{"id":"M_R_1_1_660_840_730_760","segments":[[660,730],[760,840]],"teachingMinutes":150,"occupiedMinutes":180,"provisional":true},{"id":"M_R_2_1_480_680_-1_-1","segments":[[480,680]],"teachingMinutes":200,"occupiedMinutes":200,"provisional":true},{"id":"T2_0800","segments":[[480,580]],"teachingMinutes":100,"occupiedMinutes":100,"provisional":true,"source":"generated"}]}));
    browser(&target,"/research/v1/resources/read").cookie(SESSION_COOKIE,&fresh).json(json!({"term":"T-R-1"})).await.assert_ok().assert_exact_json(json!({"revision":28,"term":"T-R-1","archived":false,"rooms":[{"term":"T-R-1","id":"R1","name":"Synthetic","kind":"mixed","capacity":40}],"availability":[{"term":"T-R-1","room":"R1","day":"Saturday","startMinute":480,"endMinute":600,"status":"تأییدشده"},{"term":"T-R-1","room":"R1","day":"Saturday","startMinute":600,"endMinute":900,"status":"تأییدشده"}],"expectedSizes":[{"term":"T-R-1","course":"C1","expectedSize":30}]}));
    browser(&target,"/research/v1/sections/read").cookie(SESSION_COOKIE,&fresh).json(json!({"term":"T-R-1"})).await.assert_ok().assert_json(json!({"revision":28,"sections":[{"id":"S-R-19","state":"cancelled","revision":2},{"id":"S-R-21","state":"draft","revision":5,"locked":true}],"requiresRevalidation":true}));
    browser(&target,"/research/v1/cohorts/read").cookie(SESSION_COOKIE,&fresh).json(json!({"term":"T-R-1"})).await.assert_ok().assert_exact_json(json!({"revision":28,"term":"T-R-1","archived":false,"cohorts":[{"term":"T-R-1","id":"G","program":"P-R-2","label":"Synthetic"}],"rules":[{"term":"T-R-1","course":"C1","cohort":"G","policy":"hard"}],"coverageConfirmed":false}));
    target_db.close().await;db.close().await;Ok(())
}

#[tokio::test]
async fn atomic_batch_two_editors_one_winner_and_authenticated_recovery()->laravel::Result<()>{
    let source_dir=tempfile::tempdir()?;let source=app(source_dir.path(),true);
    source.command("migrate").await.assert_successful();let db=connection(&source).await?;
    let root_secret=accounts::seed(&db,"synthetic-root","root","root").await?;
    let member_secret=accounts::seed(&db,"synthetic-member","member","member").await?;
    let root=accounts::login_token(&source,"root",&root_secret).await;
    let member=accounts::login_token(&source,"member",&member_secret).await;
    let mut rev=sections::seed_world(&source,&root).await;
    browser(&source,"/research/v1/catalog/course/create").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"term":"T-R-1","id":"E","name":"Synthetic","theoryCredits":1,"practicalCredits":1})).await.assert_ok();rev+=1;
    browser(&source,"/research/v1/planning/eligibility/save").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"term":"T-R-1","course":"E","instructor":"I","status":"تأییدشده"})).await.assert_ok();rev+=1;
    browser(&source,"/research/v1/resources/expected-size/save").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"term":"T-R-1","course":"E","expectedSize":20})).await.assert_ok();rev+=1;
    let first=json!({"course":"C","instructor":"I","day":"Saturday","slot":"M_R_1_1_660_840_730_760","room":"R"});
    let second=json!({"course":"C","instructor":"J","day":"Saturday","slot":"M_R_1_1_840_990_-1_-1","room":"R"});
    let mut unknown=first.clone();unknown["course"]=json!("E");
    let mut manual=unknown.clone();manual["expectedRevision"]=json!(rev);manual["term"]=json!("T-R-1");
    browser(&source,"/research/v1/sections/check").cookie(SESSION_COOKIE,&root).json(manual).await.assert_ok().assert_json(json!({"checksPassed":true}));
    let route="/research/v1/sections/apply";
    browser(&source,route).cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"term":"T-R-1","additions":[unknown]})).await.assert_status(409);
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev));
    browser(&source,"/research/v1/planning/demand/save").cookie(SESSION_COOKIE,&root).json(json!({"expectedRevision":rev,"term":"T-R-1","course":"C","requested":2})).await.assert_ok();rev+=1;
    let batch=json!({"expectedRevision":rev,"term":"T-R-1","additions":[first,second]});
    let (a,b)=tokio::join!(
        browser(&source,route).cookie(SESSION_COOKIE,&root).json(batch.clone()),
        browser(&source,route).cookie(SESSION_COOKIE,&member).json(batch.clone())
    );
    let rows=db.query("SELECT revision,actor FROM section_audit ORDER BY revision").select().await?;
    assert_eq!(rows.len(),2);
    let winner:String=rows[0].try_get("actor")?;
    assert_eq!(rows[1].try_get::<String>("actor")?,winner);
    assert_eq!(rows[0].try_get::<i64>("revision")?,rev+1);
    assert_eq!(rows[1].try_get::<i64>("revision")?,rev+2);
    if winner=="synthetic-root"{a.assert_ok();b.assert_status(409);}else{assert_eq!(winner,"synthetic-member");a.assert_status(409);b.assert_ok();}
    assert_eq!(db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev+2));
    assert_eq!(db.query("SELECT count(*) FROM draft_sections").scalar::<i64>().await?,Some(2));
    let snapshot=capture(&db).await?;
    let key:[u8;32]=Encrypter::new(Encrypter::generate_key(Cipher::Aes256Gcm),Cipher::Aes256Gcm)?.key().try_into().expect("key");
    let envelope=seal(&key,&snapshot)?;
    let target_dir=tempfile::tempdir()?;let target=app(target_dir.path(),true);
    target.command("migrate").await.assert_successful();let target_db=connection(&target).await?;
    restore(&target_db,&key,&envelope).await?;
    assert!(capture(&target_db).await?==snapshot);
    let read=json!({"term":"T-R-1"});
    browser(&target,"/research/v1/sections/read").cookie(SESSION_COOKIE,&root).json(read.clone()).await.assert_status(401);
    let fresh=accounts::login_token(&target,"member",&member_secret).await;
    browser(&target,"/research/v1/sections/read").cookie(SESSION_COOKIE,&fresh).json(read).await.assert_ok().assert_json(json!({"revision":rev+2,"sections":[{"id":format!("S-R-{}",rev+1),"state":"draft"},{"id":format!("S-R-{}",rev+2),"state":"draft"}]}));
    browser(&target,route).cookie(SESSION_COOKIE,&fresh).json(batch).await.assert_status(409);
    assert_eq!(target_db.query("SELECT count(*) FROM section_audit").scalar::<i64>().await?,Some(2));
    assert_eq!(target_db.query("SELECT revision FROM workspace_revision").scalar::<i64>().await?,Some(rev+2));
    target_db.close().await;db.close().await;Ok(())
}
