/* Bounded deterministic beam search. Draft proposals only; no storage side effects. */
function generateProposals(workspace,{engine,quality=null,summarize,beamWidth=20,maxExpansions=10000,maxAdded=100,maxProposals=3}={}){
  const copy=x=>JSON.parse(JSON.stringify(x));
  const fail=m=>{throw Error("تنظیم برنامه‌ریز نامعتبر: "+m)};
  for(const [x,min,max] of [[beamWidth,1,100],[maxExpansions,1,100000],[maxAdded,1,300],[maxProposals,1,20]])if(!Number.isSafeInteger(x)||x<min||x>max)fail("حد جست‌وجو");
  if(typeof engine!=="function"||typeof summarize!=="function")fail("موتور");
  const w=copy(workspace),initial=engine(w),audit=initial.audit();
  if(audit.some(x=>!x.ok))return {status:"blocked",message:"ابتدا تداخل‌های برنامه موجود را رفع کنید.",conflicts:audit.filter(x=>!x.ok),proposals:[],optimal:false};
  const courses=w.courses.slice().sort((a,b)=>a.id.localeCompare(b.id));
  const base=(w.sections||[]).slice(),active=base.filter(s=>s.state==="draft"||s.state==="approved");
  const demandByCourse=new Map(courses.map(c=>[c.id,initial.demand(c.id)]));
  const remaining=new Map(courses.map(c=>[c.id,demandByCourse.get(c.id).remaining]));
  const totalNeed=[...remaining.values()].reduce((a,b)=>a+b,0);
  // Guard the initial candidate enumeration against unbounded Cartesian products.
  const possible=courses.length*w.instructors.length*w.profile.days.length*w.profile.slots.length*((w.rooms||[]).length+1);
  if(possible>250000)return {status:"limited",message:"فضای گزینه‌ها بیش از حد اولیه جست‌وجو است؛ ترم را بخش‌بندی یا محدودیت‌ها را دقیق‌تر کنید.",proposals:[],optimal:false,searchLimited:true};
  const pool=new Map();
  for(const c of courses){if(!remaining.get(c.id))continue;const r=initial.candidates(c.id,{includeRejected:true});pool.set(c.id,{valid:r.results.filter(x=>x.ok),reasons:r.reasons});}
  const keys=s=>JSON.stringify([s.course,s.instructor,s.day,s.slot,s.room??null]);
  // Use quality only if all potentially relevant instructor/course pairs have evidence.
  // This avoids quietly favoring a rated instructor over an unrated one.
  const scoreCache=new Map();
  const rated=s=>{const key=JSON.stringify([s.instructor,s.course]);if(!scoreCache.has(key))scoreCache.set(key,quality?(quality.effective||quality.score)(s.instructor,s.course):{score:null});return scoreCache.get(key)};
  const relevant=[...active,...[...pool.values()].flatMap(x=>x.valid)];
  const qualityApplied=!!quality&&relevant.length>0&&relevant.every(s=>rated(s).score!==null);
  const scoreModel=quality?{score:(instructor,course)=>rated({instructor,course})}:null;
  const signature=xs=>JSON.stringify(xs.map(keys).sort());
  const baseIds=new Set(base.map(s=>s.id));let prefix="PROPOSAL_";while([...baseIds].some(s=>s.startsWith(prefix)))prefix="_"+prefix;
  function metrics(additions,warnings){
    const sections=[...base,...additions],q=summarize(sections,scoreModel),counts=new Map(),groups=new Map();let completeQuality=true;
    for(const a of additions)counts.set(a.course,(counts.get(a.course)||0)+1);
    for(const s of sections){
      if(s.state!=="draft"&&s.state!=="approved")continue;
      const score=rated(s).score;
      if(score===null){completeQuality=false;continue;}
      if(!groups.has(s.course))groups.set(s.course,[]);
      groups.get(s.course).push(score);
    }
    const withinCourseSpread=completeQuality&&groups.size?[...groups.values()].reduce((sum,values)=>{let min=Infinity,max=-Infinity;for(const value of values){min=Math.min(min,value);max=Math.max(max,value);}return sum+max-min;},0):null;
    const coverage=courses.filter(c=>c.demand>0).map(c=>Math.min(1,(demandByCourse.get(c.id).active+(counts.get(c.id)||0))/c.demand));
    return {added:additions.length,minimumCoverage:coverage.length?Math.min(...coverage):1,timingWarnings:warnings.filter(x=>x.code==="TIMING_PROVISIONAL").length,resourceWarnings:warnings.filter(x=>["ROOM_MISSING","ROOM_UNCONFIRMED","CAPACITY_UNKNOWN"].includes(x.code)).length,cohortWarnings:warnings.filter(x=>x.code==="COHORT_WARNING").length,quality:{...q,withinCourseSpread}};
  }
  function rank(a,b){const x=a.metrics,y=b.metrics;
    return y.added-x.added || y.minimumCoverage-x.minimumCoverage || x.timingWarnings-y.timingWarnings || x.resourceWarnings-y.resourceWarnings || x.cohortWarnings-y.cohortWarnings ||
      (qualityApplied?((y.quality.minimum??0)-(x.quality.minimum??0)||(y.quality.mean??0)-(x.quality.mean??0)||(x.quality.spread??0)-(y.quality.spread??0)||(x.quality.withinCourseSpread??0)-(y.quality.withinCourseSpread??0)):0) || a.signature.localeCompare(b.signature);
  }
  function node(additions,warnings){return {additions,warnings,signature:signature(additions),metrics:metrics(additions,warnings)}}
  let beam=[node([],[])],best=beam,expansions=0,truncated=false;
  const depthLimit=Math.min(totalNeed,maxAdded);
  for(let depth=0;depth<depthLimit;depth++){
    // Retain full signatures for first-occurrence deduplication, but only the best beamWidth nodes.
    // Insert after equal-ranked nodes, preserving the stable sort's original encounter order.
    const seen=new Set(),next=[];let budget=false;
    outer:for(const state of beam){
      const e=engine({...w,sections:[...base,...state.additions]});
      // Try scarce courses first but branch across all courses.
      const order=courses.filter(c=>e.demand(c.id).remaining>0).sort((a,b)=>(pool.get(a.id)?.valid.length||0)-(pool.get(b.id)?.valid.length||0)||a.id.localeCompare(b.id));
      for(const c of order)for(const option of pool.get(c.id)?.valid||[]){
        if(expansions>=maxExpansions){budget=true;break outer;}expansions++;
        const candidate={id:prefix+(depth+1),course:option.course,instructor:option.instructor,day:option.day,slot:option.slot,room:option.room,state:"draft",locked:false,revision:1};
        const validation=e.validate(candidate);if(!validation.ok)continue;
        const additions=[...state.additions,candidate],sig=signature(additions);
        if(seen.has(sig))continue;
        seen.add(sig);
        const candidateNode=node(additions,[...state.warnings,...validation.warnings]);
        let lo=0,hi=next.length;
        while(lo<hi){const mid=(lo+hi)>>1;if(rank(candidateNode,next[mid])<0)hi=mid;else lo=mid+1;}
        if(lo<beamWidth){next.splice(lo,0,candidateNode);if(next.length>beamWidth)next.pop();}
      }
    }
    if(!next.length){if(budget)truncated=true;break;}
    if(seen.size>beamWidth)truncated=true;
    beam=next;best=beam;
    if(budget){truncated=true;break;}
  }
  if(totalNeed>maxAdded)truncated=true;
  const proposals=best.slice(0,maxProposals).map((state,i)=>{
    const e=engine({...w,sections:[...base,...state.additions]});
    const errors=e.audit().filter(x=>!x.ok);if(errors.length)throw Error("برنامه پیشنهادی نامعتبر");
    const unmet=courses.map(c=>({course:c.id,...e.demand(c.id)})).filter(c=>c.remaining>0).map(c=>{
      const r=e.candidates(c.course,{includeRejected:true}),counts=new Map();
      for(const x of r.results)for(const reason of x.errors)counts.set(reason.code,{code:reason.code,message:reason.message,count:(counts.get(reason.code)?.count||0)+1});
      const feasible=r.results.filter(x=>x.ok).length;
      return {...c,feasibleCandidates:feasible,reasons:[...r.reasons,...counts.values(),...(feasible?[{code:"SEARCH_LIMIT",message:"گزینه مجاز وجود دارد؛ جست‌وجوی محدود تضمین تکمیل نمی‌دهد."}]:[]),...(!feasible&&!r.reasons.length&&!counts.size?[{code:"NO_CANDIDATES",message:"استاد یا منبع واجد شرایط یافت نشد."}]:[])]};
    });
    return {id:"P"+(i+1),additions:state.additions,existingCount:active.length,metrics:state.metrics,unmet};
  });
  return {status:proposals[0]?.unmet.length?"partial":"complete",proposals,qualityApplied,qualityReason:qualityApplied?"امتیازهای قابل مقایسه در دسترس هستند.":"اطلاعات کامل یا سیاست ارزیابی تأییدشده برای همه گزینه‌های مرتبط در دسترس نیست؛ کیفیت در رتبه‌بندی اعمال نشد.",searchLimited:truncated,expansions,optimal:false};
}
if(typeof module!=="undefined"&&module.exports)module.exports={generateProposals};
