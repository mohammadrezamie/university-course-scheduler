/* Term/program registry; filters never narrow the scheduling validation workspace. */
function createAcademicRegistry(initial={terms:[],programs:[],links:[]}){
 let state=JSON.parse(JSON.stringify(initial));const copy=x=>JSON.parse(JSON.stringify(x));
 const label=(v,optional=false)=>{const s=String(v??"").normalize("NFC").replace(/ي/g,"ی").replace(/ك/g,"ک").replace(/\s+/g," ").trim();if((!optional&&!s)||s.length>120||/[\u0000-\u001f]/.test(s))throw Error("عنوان نامعتبر است.");return s;};
 const id=v=>{if(typeof v!=="string"||!/^[A-Za-z0-9_-]{1,100}$/.test(v))throw Error("شناسه نامعتبر است.");return v;};
 const term=(t,write=false)=>{const r=state.terms.find(x=>x.id===t);if(!r)throw Error("ترم پیدا نشد.");if(write&&r.archived)throw Error("ترم بایگانی شده است.");return r;};
 function apply(cmd,actor,now){
  if(typeof actor!=="string"||!actor||typeof now!=="string"||!Number.isFinite(Date.parse(now)))throw Error("کاربر یا زمان نامعتبر است.");
  const next=copy(state);let before=null,after=null,record="",termId;
  if(cmd.action==="createTerm"){
   termId=id(cmd.id);const name=label(cmd.name);if(next.terms.some(x=>x.id===termId||x.name===name))throw Error("ترم تکراری است.");
   after={id:termId,name,archived:false};next.terms.push(after);record=termId;
  }else if(cmd.action==="archiveTerm"){
   termId=id(cmd.term);before=term(termId,true);after={...before,archived:true};next.terms[next.terms.findIndex(x=>x.id===termId)]=after;record=termId;
  }else if(cmd.action==="createProgram"){
   termId=id(cmd.term);term(termId,true);const programId=id(cmd.id),major=label(cmd.major),degree=label(cmd.degree),track=label(cmd.track,true);
   if(next.programs.some(x=>x.id===programId||x.term===termId&&x.major===major&&x.degree===degree&&x.track===track))throw Error("رشته و مقطع تکراری است.");
   after={id:programId,term:termId,major,degree,track};next.programs.push(after);record=programId;
  }else if(cmd.action==="setSectionPrograms"){
   termId=id(cmd.term);term(termId,true);const section=id(cmd.section);
   if(!Array.isArray(cmd.programs)||cmd.programs.length>100)throw Error("فهرست رشته نامعتبر است.");
   const programs=[...new Set(cmd.programs.map(id))].sort();
   if(programs.some(p=>!next.programs.some(x=>x.id===p&&x.term===termId)))throw Error("رشته در این ترم تعریف نشده است.");
   const at=next.links.findIndex(x=>x.term===termId&&x.section===section);before=at>=0?next.links[at]:null;after={term:termId,section,programs};if(at>=0)next.links[at]=after;else next.links.push(after);record=section;
  }else throw Error("عملیات نامعتبر است.");
  state=next;return {before:copy(before),after:copy(after),actor,time:now,action:cmd.action,term:termId,record};
 }
 function list(t){if(t!=null)term(t);return copy({terms:state.terms,programs:state.programs.filter(x=>t==null||x.term===t),links:state.links.filter(x=>t==null||x.term===t)});}
 // Display/export filter only. The scheduling engine always receives the entire term.
 function filterSections(workspace,programs=null){
  term(workspace.term);if(programs==null)return workspace.sections.slice();if(!Array.isArray(programs))throw Error("فیلتر نامعتبر است.");
  if(programs.some(p=>p!==""&&!state.programs.some(x=>x.id===p&&x.term===workspace.term)))throw Error("رشته در این ترم تعریف نشده است.");
  const wanted=new Set(programs),links=new Map(state.links.filter(l=>l.term===workspace.term).map(l=>[l.section,l.programs]));return workspace.sections.filter(s=>{const assigned=links.get(s.id)||[];return assigned.length?assigned.some(p=>wanted.has(p)):wanted.has("");});
 }
 return {apply,list,filterSections,term:t=>copy(term(t))};
}
if(typeof module!=="undefined"&&module.exports)module.exports={createAcademicRegistry};
