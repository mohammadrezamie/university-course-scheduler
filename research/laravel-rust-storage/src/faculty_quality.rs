use super::*;
// Immutable manual assessment policy; editable defaults must not retroactively alter scores.
pub(super) fn manual_score(scores:&std::collections::BTreeMap<String,Option<i64>>)->Result<Option<f64>,&'static str>{
 let policy:Value=serde_json::from_str(include_str!("../../../contracts/faculty-quality/v1/manual-policy.json")).map_err(|_|"policy")?;
 if policy["id"]!="research-manual-100-v1"||policy["scale"]!=json!({"min":0,"max":100,"step":1}){return Err("policy")}
 let criteria=policy["criteria"].as_array().ok_or("criteria")?;
 if scores.len()!=criteria.len(){return Err("criteria")}
 let mut total=0_i64;let mut weighted=0_i64;let mut complete=true;
 for c in criteria{
  let id=c["id"].as_str().ok_or("criterion")?;let weight=c["weight"].as_i64().ok_or("weight")?;
  total+=weight;
  match scores.get(id).ok_or("missing criterion")?{
   Some(v) if (0..=100).contains(v)=>weighted+=v*weight,
   Some(_)=>return Err("score outside normalized scale"),
   None=>complete=false,
  }
 }
 if total!=100{return Err("weights")}
 Ok(if complete{Some(weighted as f64/total as f64)}else{None})
}
