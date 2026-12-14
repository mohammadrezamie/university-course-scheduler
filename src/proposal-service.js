/* Signed, expiring draft proposals and atomic acceptance contract. */
function stableJson(value){
  if(value===null||typeof value!=="object"){if(typeof value==="number"&&!Number.isFinite(value))throw Error("عدد نامعتبر");if(value===undefined)throw Error("مقدار نامعتبر");return JSON.stringify(value)}
  if(Array.isArray(value))return "["+value.map(stableJson).join(",")+"]";
  return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+stableJson(value[k])).join(",")+"}";
}
function createProposalService({repository,engine,authorize,sign,verify,digest,makeId,now,ttlMs=600000}){
  const error=(code,message)=>({ok:false,errors:[{code,message}],warnings:[]});
  const validId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
  const fields=x=>({course:x.course,instructor:x.instructor,day:x.day,slot:x.slot,room:x.room??null});
  const fingerprint=(workspace,qualityStamp)=>digest(stableJson({workspace,qualityStamp:qualityStamp??null}));
  function issue(actor,workspace,qualityStamp,additions){
    if(!actor?.id||!authorize(actor,workspace.term,"propose"))throw Error("دسترسی ندارید.");
    if(!Array.isArray(additions)||!additions.length||additions.length>300)throw Error("تعداد تخصیص پیشنهادی نامعتبر است.");
    const payload={version:1,actor:actor.id,term:workspace.term,expiresAt:now()+ttlMs,snapshot:fingerprint(workspace,qualityStamp),additions:additions.map(fields)};
    return {payload,signature:sign(stableJson(payload))};
  }
  function accept(actor,ticket){
    const p=ticket?.payload;
    if(!actor?.id||!p||p.version!==1||!validId(p.term)||p.actor!==actor.id||!Array.isArray(p.additions)||!p.additions.length||p.additions.length>300||typeof ticket.signature!=="string"||!Number.isSafeInteger(p.expiresAt))return error("INVALID_TICKET","پیشنهاد معتبر نیست.");
    if(!authorize(actor,p.term,"acceptProposal"))return error("FORBIDDEN","دسترسی ندارید.");
    try{if(!verify(stableJson(p),ticket.signature))return error("INVALID_TICKET","امضای پیشنهاد معتبر نیست.")}catch{return error("INVALID_TICKET","پیشنهاد معتبر نیست.")}
    if(now()>=p.expiresAt)return error("EXPIRED","اعتبار پیشنهاد پایان یافته است.");
    return repository.transaction(p.term,tx=>{
      if(!authorize(actor,p.term,"acceptProposal"))return error("FORBIDDEN","دسترسی ندارید.");
      if(now()>=p.expiresAt)return error("EXPIRED","اعتبار پیشنهاد پایان یافته است.");
      const {workspace:w,qualityStamp}=tx.read();
      if(w.term!==p.term||fingerprint(w,qualityStamp)!==p.snapshot)return error("STALE_SNAPSHOT","اطلاعات برنامه یا ارزیابی تغییر کرده است؛ پیشنهاد جدید بسازید.");
      const base=engine(w);if(base.audit().some(x=>!x.ok))return error("BASE_CONFLICT","ابتدا تداخل‌های برنامه موجود را رفع کنید.");
      const staged=[],warnings=[],ids=new Set(w.sections.map(s=>s.id));
      for(const row of p.additions){
        if(!row||!["course","instructor","slot"].every(k=>validId(row[k]))||(row.room!==null&&!validId(row.room))||typeof row.day!=="string")return error("INVALID_TICKET","مشخصات تخصیص نامعتبر است.");
        const id=makeId();if(!validId(id)||ids.has(id))throw Error("شناسه تخصیص تکراری است.");
        ids.add(id);
        const e=engine({...w,sections:[...w.sections,...staged]});
        const next={...fields(row),id,state:"draft",locked:false,revision:1};
        const validation=e.validate(next);if(!validation.ok)return validation;
        if(e.demand(next.course).remaining===0)return error("DEMAND_FILLED","تعداد کلاس‌های موردنیاز تکمیل شده است.");
        staged.push(next);warnings.push(...validation.warnings);
      }
      if(engine({...w,sections:[...w.sections,...staged]}).audit().some(x=>!x.ok))return error("FINAL_CONFLICT","برنامه نهایی تداخل دارد.");
      const timestamp=new Date(now()).toISOString();
      const events=staged.map(next=>({timestamp,actor:actor.id,action:"create",term:w.term,id:next.id,revision:1,before:null,after:next}));
      if(!authorize(actor,p.term,"acceptProposal"))return error("FORBIDDEN","دسترسی ندارید.");
      tx.commitAll({sections:staged,events});
      return {ok:true,sections:staged,warnings,errors:[]};
    });
  }
  return {issue,accept,fingerprint};
}
if(typeof module!=="undefined"&&module.exports)module.exports={stableJson,createProposalService};
