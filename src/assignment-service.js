/* Transactional assignment service; trusted server actor and atomic repository required. */
function createAssignmentService({repository,engine,authorize,makeId,now}) {
  const err=(code,message)=>({ok:false,errors:[{code,message}],warnings:[]});
  const idOk=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
  const fields=(x)=>({course:x.course,instructor:x.instructor,day:x.day,slot:x.slot,room:x.room||null});
  function execute(actor,command){
    if(!actor||!actor.id||!command||!idOk(command.term))return err("BAD_REQUEST","درخواست یا شناسه ترم معتبر نیست.");
    const action=command.action;
    if(!["create","update","cancel","lock","unlock","approve"].includes(action))return err("BAD_ACTION","عملیات نامعتبر است.");
    if(!authorize(actor,command.term,action))return err("FORBIDDEN","برای این عملیات دسترسی ندارید.");
    return repository.transaction(command.term,tx=>{
      // Authorization and snapshot must be checked under the same lock as the write.
      if(!authorize(actor,command.term,action))return err("FORBIDDEN","دسترسی شما تغییر کرده است.");
      const w=tx.read();
      if(w.term!==command.term)throw new Error("ترم داده با درخواست یکسان نیست.");
      const e=engine(w);
      let before=null,next;
      if(action==="create"){
        if(!command.assignment||typeof command.assignment!=="object")return err("BAD_REQUEST","مشخصات کلاس ناقص است.");
        const id=makeId();if(!idOk(id)||w.sections.some(s=>s.id===id))throw new Error("شناسه جدید معتبر نیست.");
        next={...fields(command.assignment),id,state:"draft",locked:false,revision:1};
      }else{
        if(!idOk(command.id))return err("BAD_REQUEST","شناسه کلاس نامعتبر است.");
        before=w.sections.find(s=>s.id===command.id);
        if(!before)return err("NOT_FOUND","کلاس پیدا نشد.");
        if(!Number.isSafeInteger(command.expectedRevision)||command.expectedRevision!==before.revision)return err("STALE_REVISION","کلاس تغییر کرده است؛ اطلاعات را دوباره بارگیری کنید.");
        if(before.state==="cancelled"||before.state==="approved")return err("IMMUTABLE","کلاس لغوشده یا تأییدشده قابل تغییر نیست.");
        if(before.locked&&action!=="unlock")return err("LOCKED","کلاس قفل شده است.");
        if(action==="update"&&(!command.assignment||typeof command.assignment!=="object"))return err("BAD_REQUEST","مشخصات کلاس ناقص است.");
        next={...before,revision:before.revision+1};
        if(action==="update")Object.assign(next,fields(command.assignment));
        if(action==="cancel")next.state="cancelled";
        if(action==="lock")next.locked=true;
        if(action==="unlock")next.locked=false;
        if(action==="approve"){next.state="approved";next.locked=true;}
      }
      let result={ok:true,errors:[],warnings:[]};
      if(["create","update","approve"].includes(action)){
        result=e.validate(next,{editId:before?before.id:null});
        if(!result.ok)return result;
        if(action==="approve"){
          if(w.synthetic===true||w.profile.requireRoom!==true||w.profile.requireConfirmedRoom!==true)return err("POLICY_UNCONFIRMED","تأیید نهایی تا تعیین قوانین و تأیید منابع مجاز نیست.");
          if(result.warnings.some(x=>["ROOM_MISSING","ROOM_UNCONFIRMED","DEMAND_FILLED"].includes(x.code)))return err("APPROVAL_BLOCKED","هشدارهای منابع یا نیازسنجی باید پیش از تأیید رفع شوند.");
        }
      }
      if(next.room!==null&&!idOk(next.room))return err("BAD_REQUEST","شناسه منبع نامعتبر است.");
      for(const k of ["course","instructor","slot","id"])if(!idOk(next[k]))return err("BAD_REQUEST","شناسه تخصیص نامعتبر است.");
      const audit={timestamp:now(),actor:actor.id,action,term:w.term,id:next.id,revision:next.revision,before,after:next};
      // Adapter contract: commit section and audit atomically, or neither.
      tx.commit({before,next,audit});
      return {...result,section:next};
    });
  }
  return {execute};
}
if(typeof module!=="undefined"&&module.exports)module.exports={createAssignmentService};
