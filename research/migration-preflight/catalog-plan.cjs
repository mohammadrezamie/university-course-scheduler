"use strict";
// Typed private projection of validated legacy catalog. No database or authority here.
const {scopePlan}=require("./scope-plan.cjs");
const {createHash}=require("node:crypto");
const {parseWorkspace}=require("../../src/sheets-adapter");
const fail=()=>{throw Error("Legacy catalog mapping refused.");};
const check=v=>{if(!v)fail();};
const text=v=>String(v??"").trim().replace(/[۰-۹]/g,x=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(x))).replace(/[٠-٩]/g,x=>String("٠١٢٣٤٥٦٧٨٩".indexOf(x)));
function clean(v,required=false){const s=text(v);check((!required||s.length)&&s.length<=250&&!/[\x00-\x1f]/.test(s));return s;}
function whole(v){const s=text(v);check(/^\d+$/.test(s));const n=Number(s);check(Number.isSafeInteger(n)&&n<=1000000);return n;}
function credits(v){const n=whole(v);check(n<=10000);return n*100;}
function records(tabs,name){
 const [header,...rows]=tabs[name];
 return rows.filter(r=>r.some(x=>text(x)!=="")).map(r=>Object.fromEntries(header.map((k,i)=>[k,r[i]])));
}
const appointments=new Map([["هیئت علمی","faculty"],["مدعو","visiting"],["دستیار آموزشی","assistant"],["نامشخص","unknown"]]);
function allocate(rows,kind){
 const count=new Map(),used=new Set();
 for(const x of rows)count.set(x.sourceId,(count.get(x.sourceId)||0)+1);
 for(const x of rows){
  // Unique legacy IDs remain unchanged; a collision is explicitly namespaced by full source scope.
  const id=count.get(x.sourceId)===1?x.sourceId:"legacy-"+createHash("sha256").update(JSON.stringify([kind,x.space,x.term,x.file,x.sourceId])).digest("hex");
  check(!used.has(id));used.add(id);x.id=id;
 }
}
function catalogPlan(workspace,accounts,request){
 const scope=scopePlan(workspace,accounts,request),p=JSON.parse(workspace.payload).payload;
 const courses=[],instructors=[],demand=[],files=[];
 const termById=new Map(p.registry.terms.map(t=>[t.id,t]));
 const stores=new Map(p.stores.map(s=>[s.term,s]));
 for(const m of scope.terms){
  const t=termById.get(m.sourceTerm),tabs=stores.get(t.id).state.data;
  const stamp={space:m.workspaceId,term:t.id,file:m.fileId};
  const source=parseWorkspace(tabs,t.id,{demo:true});
  files.push({...stamp,name:t.name,archived:t.archived});
  const courseRows=records(tabs,"دروس"),instructorRows=records(tabs,"استادان");
  const demands=records(tabs,"نیازسنجی");
  check(courseRows.length===source.courses.length&&instructorRows.length===source.instructors.length);
  const cById=new Map(),iById=new Set(),dById=new Map();
  for(const row of courseRows){
   const sourceId=clean(row["شناسه درس"],true);
   check(!cById.has(sourceId));
   const c={...stamp,sourceId,code:clean(row["کد درس"]),name:clean(row["نام درس"],true),theory100:credits(row["واحد نظری"]),practical100:credits(row["واحد عملی"])};
   const decoded=source.courses.find(x=>x.id===sourceId);
   check(decoded&&decoded.name===c.name&&decoded.theoryCredits*100===c.theory100&&decoded.practicalCredits*100===c.practical100&&c.theory100+c.practical100>0);
   courses.push(c);cById.set(sourceId,c);
  }
  for(const row of instructorRows){
   const sourceId=clean(row["شناسه استاد"],true),appointment=appointments.get(text(row["نوع همکاری"]));
   check(!iById.has(sourceId)&&appointment);iById.add(sourceId);
   const external=text(row["دریافتی از گروه دیگر"]);check(external==="بله"||external==="خیر");
   const max=text(row["سقف واحد"]),department=clean(row["گروه آموزشی"]);
   const i={...stamp,sourceId,name:clean(row["نام نمایشی"],true),appointment,department,external:external==="بله",max100:max===""?null:credits(max)};
   const decoded=source.instructors.find(x=>x.id===sourceId);
   check(decoded&&decoded.name===i.name&&decoded.department===i.department&&decoded.external===i.external&&(decoded.maxCredits===null?null:decoded.maxCredits*100)===i.max100&&(!i.external||i.department));
   instructors.push(i);
  }
  for(const row of demands){
   const id=text(row["شناسه درس"]);check(text(row["شناسه ترم"])===t.id&&cById.has(id)&&!dById.has(id));
   dById.set(id,whole(row["کلاس موردنیاز"]));
  }
  // Missing legacy demand means unknown, not the demo engine's default zero.
  for(const c of cById.values())demand.push({course:c,requested:dById.has(c.sourceId)?dById.get(c.sourceId):null});
 }
 allocate(courses,"course");allocate(instructors,"instructor");
 return {source:scope.source,workspaces:scope.workspaces,terms:p.registry.terms,files,courses,instructors,demand:demand.map(({course,requested})=>({space:course.space,term:course.term,file:course.file,course:course.id,requested})),grants:scope.grants,importAllowed:false};
}
module.exports={catalogPlan};
