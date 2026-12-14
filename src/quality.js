/* Configurable assessment aggregation, no imputation for missing evidence. */
function createQualityModel({criteria,aggregates,terms,sources,demo=false,approved=false,allowEstimates=false}){
  const fail=m=>{throw Error("تنظیم ارزیابی نامعتبر: "+m)};
  const text=x=>typeof x==="string"&&x.trim()!=="";
  if(!demo&&!approved)fail("معیارها باید تأیید شوند");
  if(!Array.isArray(criteria)||!criteria.length||!Array.isArray(aggregates)||!Array.isArray(terms)||!terms.length||!Array.isArray(sources)||!sources.length||[...terms,...sources].some(x=>!text(x)))fail("معیار، دوره یا منبع");
  const map=new Map();
  for(const c of criteria){if(!text(c.id)||map.has(c.id)||!Number.isFinite(c.weight)||c.weight<0||!Number.isFinite(c.min)||!Number.isFinite(c.max)||c.max<=c.min||!Number.isSafeInteger(c.minSamples)||c.minSamples<1||(!demo&&c.approved!==true))fail("معیار");map.set(c.id,c)}
  const active=criteria.filter(c=>c.weight>0);const total=active.reduce((a,c)=>a+c.weight,0);if(!Number.isFinite(total)||total<=0)fail("وزن");
  const rows=new Map(),key=(...x)=>JSON.stringify(x);
  for(const a of aggregates){
    if(!text(a.instructor)||!text(a.course)||!text(a.term)||!text(a.source)||!map.has(a.criterion)||!Number.isSafeInteger(a.sampleCount)||a.sampleCount<0||!(a.mean===null||Number.isFinite(a.mean))||typeof a.verified!=="boolean")fail("ردیف ارزیابی");
    const c=map.get(a.criterion);if(a.mean!==null&&(a.mean<c.min||a.mean>c.max||a.sampleCount===0))fail("مقدار ارزیابی");
    const k=key(a.instructor,a.course,a.criterion,a.term,a.source);if(rows.has(k))fail("ارزیابی تکراری");rows.set(k,a);
  }
  // Exactly one aggregate per criterion, selected by explicit term/source priority.
  // Never sum sample counts across potentially overlapping surveys.
  function score(instructor,course){
    let sum=0;const details=[],missing=[];
    for(const c of active){
      let chosen=null;outer:for(const term of terms)for(const source of sources){const a=rows.get(key(instructor,course,c.id,term,source));if(a&&a.verified&&a.mean!==null&&a.sampleCount>=c.minSamples){chosen=a;break outer}}
      if(!chosen){missing.push(c.id);continue;}
      const normalized=100*(chosen.mean-c.min)/(c.max-c.min);sum+=normalized*c.weight;
      details.push({criterion:c.id,normalized,weight:c.weight,term:chosen.term,source:chosen.source,sampleCount:chosen.sampleCount});
    }
    return {status:missing.length?"unknown":"known",score:missing.length?null:sum/total,missing,details};
  }
  const coursesByInstructor=new Map();
  for(const a of aggregates){if(!coursesByInstructor.has(a.instructor))coursesByInstructor.set(a.instructor,new Set());coursesByInstructor.get(a.instructor).add(a.course);}
  function overall(instructor){const evaluated=[...(coursesByInstructor.get(instructor)||[])].sort().map(course=>({course,...score(instructor,course)})).filter(x=>x.score!==null);return {score:evaluated.length?evaluated.reduce((n,x)=>n+x.score,0)/evaluated.length:null,evaluatedCourses:evaluated.length,courseIds:evaluated.map(x=>x.course)};}
  function estimate(instructor,course){const direct=score(instructor,course);if(direct.score!==null)return {...direct,status:"measured",directScore:direct.score,evaluatedCourses:overall(instructor).evaluatedCourses};const evidence=overall(instructor);return {status:evidence.score===null?"unknown":"estimated",score:evidence.score,directScore:null,evaluatedCourses:evidence.evaluatedCourses,missing:direct.missing};}
  function effective(instructor,course){const result=estimate(instructor,course);return result.status==="estimated"&&!allowEstimates?{...result,score:null,status:"unknown"}:result;}
  return {score,overall,estimate,effective};
}
function summarizeQuality(sections,quality){
  const groups=new Map();
  for(const s of sections){if(!["draft","approved"].includes(s.state))continue;const g=groups.get(s.course)||{course:s.course,total:0,known:0,estimated:0,sum:0};g.total++;const v=quality?quality.score(s.instructor,s.course):{score:null};if(v.score!==null){if(!Number.isFinite(v.score)||v.score<0||v.score>100)throw Error("امتیاز نامعتبر");g.known++;if(v.status==="estimated")g.estimated++;g.sum+=v.score}groups.set(s.course,g)}
  const courses=[...groups.values()].sort((a,b)=>a.course.localeCompare(b.course)).map(g=>({course:g.course,total:g.total,known:g.known,estimated:g.estimated,measured:g.known-g.estimated,unknown:g.total-g.known,knownMean:g.known?g.sum/g.known:null,mean:g.known===g.total?g.sum/g.known:null}));
  const total=courses.reduce((a,c)=>a+c.total,0),known=courses.reduce((a,c)=>a+c.known,0);
  const complete=total>0&&total===known;
  return {courses,total,known,estimated:courses.reduce((a,c)=>a+c.estimated,0),unknown:total-known,complete,minimum:complete?Math.min(...courses.map(c=>c.mean)):null,mean:complete?courses.reduce((a,c)=>a+c.mean*c.total,0)/total:null,spread:complete?Math.max(...courses.map(c=>c.mean))-Math.min(...courses.map(c=>c.mean)):null};
}
if(typeof module!=="undefined"&&module.exports)module.exports={createQualityModel,summarizeQuality};
