"use strict";
(()=>{
 const {createScopedBrowserClient,credits100,nullableInt,minute,clock,parseRuleWindows}=VahedchiScopedClient,c=createScopedBrowserClient(),$=id=>document.getElementById(id);
 const status=(text,code="ok")=>{$("status").textContent=text;$("status").dataset.state=code;};
 const values=(select,items,label="انتخاب کنید",chosen="")=>{select.replaceChildren(new Option(label,""));for(const i of items)select.add(new Option(i.name,i.id));select.value=chosen;};
 let running=false,previousScope=null,historyCursor=null,historyRevision=null,evalKey=null,ruleKey=null,editKey=null,sharedRuleKey=null;
 const days=["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"],form=id=>$(id).elements,scoreIds=["K01","K02","K03","K04","K05","K06"];
 const planForms=["edit-rule","append-policy","batch-plan","split-component","shared-rule","shared-policy","shared-offering","shared-context","evaluation","new-offering","new-context","teacher-rule","teaching-policy","manual-session","auto-plan","edit-session"];
 const fillDays=(id,name,optional=false)=>{const s=form(id)[name];s.replaceChildren();if(optional)s.add(new Option("بدون روز دوم",""));days.forEach((v,i)=>s.add(new Option(v,String(i))));};
 for(const id of ["append-policy","shared-rule","shared-policy","teacher-rule","teaching-policy","manual-session","edit-session"]){fillDays(id,"day");if(form(id).day2)fillDays(id,"day2",true);if(form(id).day3)fillDays(id,"day3",true);}
 const opts=(s,items)=>values(s,items,"انتخاب کنید",s.value);
 const bound=(v,max)=>{const n=nullableInt(v);if(n!==null&&n>max)throw Error("Outside range");return n;};
 const windows=v=>[v.day,...(v.day2!==""?[v.day2]:[])].map(day=>({day:Number(day),startMinute:minute(v.start),endMinute:minute(v.end)}));
 const setEnabled=(id,yes)=>{for(const e of form(id))e.disabled=!yes;};
 const sessionChoice=()=>c.state().details?.sessions.find(x=>x.id===form("edit-session").id.value);
 function sessionButtons(){const x=sessionChoice(),s=c.state(),ok=x&&x.state==="draft"&&x.instructorFile===s.file?.id&&!s.file.archived&&!s.term.archived&&s.details?.context&&s.details.offerings.some(o=>o.id===x.offering&&o.state==="draft");$("session-edit").disabled=!ok||x.locked;$("session-lock").disabled=!ok||x.locked;$("session-unlock").disabled=!ok||!x.locked;$("session-cancel").disabled=!ok||x.locked;}
 function showProposal(){const s=c.state(),p=s.preview?.proposals.find(x=>x.proposal===$("proposals").value);$("proposal-detail").textContent=p?JSON.stringify({rank:p.rank,unassigned:p.unassignedTargets,assignments:p.assignments.map(a=>({course:s.details.offerings.find(o=>o.id===a.template)?.courses.map(x=>x.name).join(" / "),teacher:s.details.instructors.find(x=>x.id===a.assignment.instructor)?.name||("استاد پرونده "+a.assignment.instructorFile.slice(0,8)+" · "+a.assignment.instructor.slice(0,8)),room:s.details.context.rooms.find(x=>x.id===a.assignment.room)?.name,day:days[a.assignment.slot.day],start:clock(a.assignment.slot.startMinute),end:clock(a.assignment.slot.endMinute)}))},null,2):"";$("apply-plan").disabled=!p||!p.assignments.length||s.file.archived||s.term.archived;}
 function renderPlanning(s){const d=s.details,ok=!!d&&!s.file.archived&&!s.term.archived,local=ok&&d.context?.files.length===1&&d.context.files[0].file===s.file.id,o=s.selectedOffering;
  for(const id of ["evaluation","new-offering","teacher-rule","teaching-policy"])opts(form(id).course,d?.courses||[]);
  for(const id of ["evaluation","teacher-rule","manual-session","edit-session"])opts(form(id).instructor,d?.instructors||[]);
  for(const id of ["manual-session","edit-session"])opts(form(id).room,d?.context?.rooms||[]);
  opts($("offering"),(d?.offerings||[]).map(x=>({id:x.id,name:x.courses.map(y=>y.name).join(" / ")+" · "+x.id.slice(0,8)+(x.shared?" (مشترک)":"")+(x.state==="cancelled"?" (لغوشده)":"")})));
  if(o)$("offering").value=o.id;
  const peer=s.coord?.peer,ready=ok&&!!peer;
  opts($("peer-file"),s.coord?.files||[]);$("peer-file").value=peer?.file.id||"";
  $("peer-files").disabled=!ok;$("peer-next-files").disabled=!ok||!s.coord?.cursor;$("peer-next-courses").disabled=!ready||!peer.next;
  $("peer-summary").textContent=peer?peer.file.name+" · نسخه "+peer.file.revision+" · "+peer.courses.length+" درس":"";
  opts(form("shared-offering").main,d?.courses||[]);opts(form("shared-offering").other,peer?.courses||[]);
  setEnabled("shared-offering",ready);setEnabled("shared-context",ready&&!d.context&&peer.context===null);
  const same=o?.participants.length>=2&&o.participants.every(x=>x.theory100===o.participants[0].theory100&&x.practical100===o.participants[0].practical100);
  const ids=o?[...new Set(o.participants.map(x=>x.file))]:[];
  const inContext=!!d?.context&&ids.includes(s.file.id)&&ids.every(id=>d.context.files.some(x=>x.file===id&&!x.archived));
  const canConfigure=ok&&o?.state==="draft"&&o.components.length===0&&(inContext||ready&&ids.length===2&&ids.includes(peer.file.id)&&ids.includes(s.file.id));
  $("configure-shared").disabled=!same||!canConfigure;
  $("split-signatures").textContent=o?.participants.map(x=>x.name+" · "+x.theory100/100+" نظری / "+x.practical100/100+" عملی").join(" | ")||"";
  setEnabled("split-component",canConfigure&&o.participants.length===2);
  const whole=ok&&inContext&&d.context.files.length===2&&ids.length===2&&o.participants.length===2&&o.state==="draft";
  opts(form("shared-rule").instructor,d?.instructors||[]);setEnabled("shared-rule",whole);setEnabled("shared-policy",whole&&!d.policy&&o.components.length>0);
  const sr=form("shared-rule").instructor.value;if(!s.rule||s.rule.instructor!==sharedRuleKey)sharedRuleKey=null;
  $("shared-rule-save").disabled=!whole||!sharedRuleKey||sharedRuleKey!==sr||s.rule?.instructor!==sr||s.rule?.record!==null;
  $("shared-rule-result").textContent=whole&&s.rule&&sharedRuleKey===sr?(s.rule.record?"شرایط قبلی موجود است؛ ویرایش کامل لازم است":"شرایط قبلی ثبت نشده"):"";
  const localGroup=ok&&o?.state==="draft"&&o.participants.length===1&&o.participants[0].file===s.file.id;
  $("offering-summary").textContent=o?o.participants.map(x=>x.name+" · سهم "+(x.seats??"نامشخص")).join(" / ")+" · "+o.components.length+" جزء":"";
  $("configure-component").disabled=!localGroup||o.components.length>0;
  opts(form("manual-session").component,(o?.components||[]).map(x=>({id:x.id,name:x.theory100/100+" نظری / "+x.practical100/100+" عملی"})));
  $("new-context").hidden=!!d?.context;$("local-teaching").hidden=!d?.context;
  for(const id of ["evaluation","new-offering"])setEnabled(id,ok);
  setEnabled("new-context",ok&&!d.context);setEnabled("teacher-rule",local);setEnabled("teaching-policy",local&&!d.policy);setEnabled("manual-session",ok&&inContext&&o.state==="draft"&&o.components.length>0);setEnabled("auto-plan",ok&&inContext&&o.state==="draft"&&o.components.length>0&&!!d.policy);setEnabled("edit-session",ok&&!!d.context);
  const er=form("edit-rule"),usable=ok&&!!d.context&&d.context.files.every(x=>!x.archived);opts(er.instructor,d?.instructors||[]);
  const loaded=usable&&!!s.rule?.record&&s.rule.instructor===er.instructor.value&&editKey===er.instructor.value;
  setEnabled("edit-rule",usable);for(const e of [er.remove,er.windows,er.cap,er.confirm,$("edit-rule-save")])e.disabled=!loaded;
  er.addSelected.disabled=!loaded||!inContext||o?.state!=="draft";if(er.addSelected.disabled)er.addSelected.checked=false;
  $("edit-rule-group").textContent=inContext?o.participants.map(x=>x.name).join(" / "):"گروهی برای افزودن انتخاب نشده است";
  if(!loaded){editKey=null;er.remove.replaceChildren();er.windows.value="";er.cap.value="";er.confirm.checked=false;}
  $("edit-rule-result").textContent=loaded?"شرایط فعلی خوانده شده؛ فقط حذف‌های انتخاب‌شده اعمال می‌شوند":"برای اصلاح، ابتدا شرایط استاد را بخوانید.";
  const ap=form("append-policy");opts(ap.source,(d?.policy?.policy?.templates||[]).map((x,i)=>({id:String(i),name:days[x.day]+" "+clock(x.startMinute)+"–"+clock(x.endMinute)+" · "+x.theory100/100+" نظری / "+x.practical100/100+" عملی"})));
  setEnabled("append-policy",usable&&!!d.policy&&!d.sessions.some(x=>x.state==="draft")&&d.policy.policy.templates.length<200);
  const batch=form("batch-plan").targets,chosen=new Set([...batch.selectedOptions].map(x=>x.value));
  batch.replaceChildren();for(const x of d?.offerings||[]){if(x.state!=="draft"||x.componentCount===0)continue;const option=new Option(x.courses.map(y=>y.name).join(" / ")+" · "+x.id.slice(0,8),x.id);option.selected=chosen.has(x.id);batch.add(option);}
  setEnabled("batch-plan",ok&&!!d.context&&!!d.policy&&d.context.files.every(x=>!x.archived)&&batch.options.length>0);
  const ek=s.evaluation&&form("evaluation").instructor.value&&form("evaluation").course.value?JSON.stringify([form("evaluation").instructor.value,form("evaluation").course.value]):null;
  $("evaluation-save").disabled=!ok||!ek||ek!==evalKey;$("evaluation-result").textContent=s.evaluation&&ek===evalKey?"امتیاز مستقیم: "+(s.evaluation.directScore??"نامشخص")+" · "+s.evaluation.status:"";
  for(const k of scoreIds)form("evaluation")[k].disabled=!ok||!ek||ek!==evalKey;
  $("rule-save").disabled=!local||s.rule?.instructor!==form("teacher-rule").instructor.value||ruleKey!==form("teacher-rule").instructor.value;
  $("rule-result").textContent=s.rule&&s.rule.instructor===ruleKey?(s.rule.record?"شرایط ثبت‌شده":"شرایط ثبت نشده"):"";
  $("policy-result").textContent=d?.policy?"نسخه الگو "+d.policy.revision+"؛ بدون تأیید رسمی":"الگوی صریح ثبت نشده";
  $("sessions").replaceChildren();for(const x of d?.sessions||[]){const tr=document.createElement("tr");for(const v of [days[x.day],clock(x.startMinute)+" – "+clock(x.endMinute),d.instructors.find(t=>t.id===x.instructor)?.name||"استاد پرونده دیگر",d.context.rooms.find(r=>r.id===x.room)?.name||"—",x.state==="cancelled"?"لغوشده":x.locked?"قفل":"پیش‌نویس"]){const td=document.createElement("td");td.textContent=v;tr.append(td);}$("sessions").append(tr);}
  opts(form("edit-session").id,(d?.sessions||[]).filter(x=>x.state==="draft").map(x=>({id:x.id,name:days[x.day]+" "+clock(x.startMinute)+" · "+x.id.slice(0,8)})));sessionButtons();
  opts($("proposals"),(s.preview?.proposals||[]).map((x,i)=>({id:x.proposal,name:"پیشنهاد "+(i+1)+" · "+x.assignments.length+" جلسه"})));$("plan-diagnostics").textContent=s.preview?(s.preview.searchPruned?"جست‌وجوی محدود؛ ":"")+JSON.stringify(s.preview.bestProposalOutcomes):"";showProposal();
  if(historyRevision!==s.workspace?.revision||!s.session||s.stale){$("history-list").replaceChildren();historyCursor=null;historyRevision=null;}$("history-next").hidden=!historyCursor;$("archive").disabled=!ok;
 }
 function detailButtons(){const d=c.state().details,k=$("detail-kind").value,stack=d?.pages[k];$("detail-position").textContent=stack?"صفحه "+stack.length+" · "+d[k].length+" مورد":"";$("detail-first").disabled=$("detail-previous").disabled=!stack||stack.length===1;$("detail-next").disabled=!d?.more[k];}
 function render(){const s=c.state(),d=s.details,scopeKey=s.session&&s.workspace?JSON.stringify([s.workspace.id,s.term?.id??null,s.file?.id??null]):null;
  if(scopeKey!==previousScope||!s.session||s.stale){for(const id of ["new-file","new-course","new-teacher","demand",...planForms])$(id).reset();evalKey=null;ruleKey=null;editKey=null;sharedRuleKey=null;historyCursor=null;historyRevision=null;$("history-list").replaceChildren();}previousScope=scopeKey;
  if(!s.session)$("signin").reset(); $("signin").hidden=s.session;$("workspace").hidden=!s.session;$("details").hidden=!s.file;
  values($("spaces"),s.workspaces,"انتخاب فضا",s.workspace?.id);values($("terms"),s.terms,"انتخاب ترم",s.term?.id);values($("files"),s.files,"انتخاب پرونده",s.file?.id);
  $("more-spaces").hidden=!s.workspaceAfter;$("more-terms").hidden=!s.termAfter;$("more-files").hidden=!s.fileCursor;$("new-file").hidden=!s.term||s.term.archived;
  $("scope").textContent=s.file?[s.workspace.name,s.term.name,s.file.name,"نسخه "+s.workspace.revision+"/"+s.term.revision+"/"+s.file.revision,s.term.archived||s.file.archived?"بایگانی؛ فقط خواندن":"پیش‌نویس"].join(" · "):"";
  $("courses").replaceChildren();$("teachers").replaceChildren();$("report-summary").textContent="";$("context").textContent=d?.context?.name||"";
  const demands=new Map((d?.demand||[]).map(x=>[x.id,x]));
  for(const x of d?.courses||[]){const tr=document.createElement("tr"),row=demands.get(x.id);for(const v of [x.code,x.name,x.theory100/100,x.practical100/100,row?(row.requested??"نامشخص"):"در صفحه تقاضا نیست",row?.draftGroups??"—"]){const td=document.createElement("td");td.textContent=v;tr.append(td);}$("courses").append(tr);}
  for(const x of d?.instructors||[]){const li=document.createElement("li");li.textContent=x.name;$("teachers").append(li);}
  values($("demand").elements.course,d?.demand||[],"انتخاب درس");
  $("page-note").textContent=d?"فهرست‌ها مستقل صفحه‌بندی می‌شوند؛ نبودن تقاضا در صفحه جاری به معنای نامشخص بودن آن نیست. تغییر صفحه انتخاب‌های عملیاتی را بازخوانی می‌کند.":"";
  detailButtons();$("first-spaces").disabled=!s.session;$("first-terms").disabled=!s.workspace;$("first-files").disabled=!s.term;
  const disabled=!s.file||s.file.archived||s.term.archived||!d;for(const form of [$("new-course"),$("new-teacher"),$("demand")])for(const x of form.elements)x.disabled=disabled;
  if(!s.evaluation||!evalKey){evalKey=null;for(const k of scoreIds)form("evaluation")[k].value="";}if(!s.rule||!ruleKey){ruleKey=null;form("teacher-rule").cap.value="";}renderPlanning(s);
 }
 async function act(fn,success="انجام شد",refreshDetails=false){if(running)return;running=true;status("در حال دریافت…","busy");document.body.setAttribute("aria-busy","true");for(const id of ["signin","workspace","details"])$(id).inert=true;try{await fn();if(refreshDetails){status("ثبت شد؛ در حال بازخوانی","saved");await c.loadDetails();}render();status(success);}
 catch(e){render();const saved=$("status").dataset.state==="saved";status(e.status===409?(saved?"ثبت انجام شد؛ اطلاعات تغییر کرده، فضا را دوباره انتخاب کنید":"اطلاعات تغییر کرده؛ فضا را دوباره انتخاب کنید. ثبت خودکار انجام نشد."):e.status===401||e.status===403||e.status===404?"دسترسی برقرار نیست؛ دوباره وارد شوید.":e.status===422?"اطلاعات یا قالب خروجی معتبر نیست؛ ورودی را بررسی کنید.":"عملیات تأیید نشد؛ اطلاعات را بازخوانی کنید.",e.status===409?"stale":"error");}
 finally{for(const id of ["signin","workspace","details"])$(id).inert=false;running=false;document.body.removeAttribute("aria-busy");}}
 const submit=(id,fn)=>$(id).addEventListener("submit",e=>{e.preventDefault();const form=e.currentTarget,fields=Object.fromEntries(new FormData(form));fn(fields,form);});
 submit("signin",(v,form)=>act(async()=>{try{await c.login(v.username,v.secret);}finally{form.elements.secret.value="";}},"ورود موفق"));
 $("refresh").onclick=()=>act(()=>c.refresh());$("logout").onclick=()=>act(()=>c.logout(),"خروج انجام شد");
 $("spaces").onchange=e=>{if(e.target.value)act(()=>c.chooseWorkspace(e.target.value));};$("terms").onchange=e=>{if(e.target.value)act(()=>c.chooseTerm(e.target.value));};$("files").onchange=e=>{if(e.target.value)act(()=>c.chooseFile(e.target.value));};
 $("detail-kind").onchange=detailButtons;
 for(const direction of ["first","previous","next"])$("detail-"+direction).onclick=()=>act(()=>c.detailPage($("detail-kind").value,direction));
 $("first-spaces").onclick=()=>act(()=>c.firstWorkspaces());$("first-terms").onclick=()=>act(()=>c.firstTerms());$("first-files").onclick=()=>act(()=>c.firstFiles());
 $("more-spaces").onclick=()=>act(()=>c.nextWorkspaces());$("more-terms").onclick=()=>act(()=>c.nextTerms());$("more-files").onclick=()=>act(()=>c.nextFiles());
 submit("new-file",(v,form)=>act(async()=>{await c.createFile(v.name);form.reset();},"پرونده ثبت شد",true));
 submit("new-course",(v,form)=>act(async()=>{await c.createCourse(v.code,v.name,credits100(v.theory),credits100(v.practical));form.reset();},"درس ثبت شد",true));
 submit("new-teacher",(v,form)=>act(async()=>{await c.createInstructor(v.name,v.appointment,v.cap.trim()?credits100(v.cap):null);form.reset();},"استاد ثبت شد",true));
 $("demand").elements.course.onchange=e=>{const row=c.state().details?.demand.find(x=>x.id===e.target.value);$("demand").elements.requested.value=row?.requested??"";};
 submit("demand",v=>act(()=>c.saveDemand(v.course,nullableInt(v.requested)),"تقاضا ثبت شد",true));
 form("evaluation").instructor.onchange=form("evaluation").course.onchange=()=>{evalKey=null;for(const k of scoreIds)form("evaluation")[k].value="";$("evaluation-result").textContent="";$("evaluation-save").disabled=true;};
 $("evaluation-read").onclick=()=>act(async()=>{const e=form("evaluation"),v=await c.readEvaluation(e.instructor.value,e.course.value);evalKey=JSON.stringify([e.instructor.value,e.course.value]);for(const k of scoreIds)e[k].value=v.evaluation?.scores[k]??"";},"ارزیابی خوانده شد");
 submit("evaluation",v=>act(()=>c.saveEvaluation(v.instructor,v.course,c.state().evaluation?.evaluation?.revision??0,scoreIds.map(criterion=>({criterion,score:bound(v[criterion],100)}))),"ارزیابی ثبت شد",true));
 submit("new-offering",(v,f)=>act(async()=>{await c.createOffering(v.course,nullableInt(v.capacity),nullableInt(v.seats),v.program,v.cohort);f.reset();},"گروه ثبت شد",true));
 $("offering").onchange=e=>{if(e.target.value)act(()=>c.readOffering(e.target.value),"گروه خوانده شد");else act(()=>c.readOffering(null));};
 $("peer-files").onclick=()=>act(()=>c.peerFiles());$("peer-next-files").onclick=()=>act(()=>c.peerNextFiles());
 $("peer-file").onchange=e=>{if(e.target.value)act(()=>c.peerRead(e.target.value),"پرونده دوم خوانده شد");else act(()=>c.peerFiles());};
 $("peer-next-courses").onclick=()=>act(()=>c.peerNextCourses(),"پرونده دوم خوانده شد");
 submit("shared-offering",v=>act(()=>c.createSharedOffering(v.main,v.other,nullableInt(v.capacity),nullableInt(v.seats),nullableInt(v.otherSeats),v.program,v.cohort,v.otherProgram,v.otherCohort),"گروه مشترک ثبت شد",true));
 submit("shared-context",v=>act(()=>c.createSharedContext(v.name,[{name:v.room,capacity:nullableInt(v.capacity)}]),"محیط مشترک ثبت شد",true));
 submit("split-component",(v,f)=>act(()=>c.configureSplitComponent(c.state().selectedOffering.id,credits100(v.theory),credits100(v.practical)),"اجزای متفاوت ثبت شد",true));
 $("edit-rule-read").onclick=()=>act(async()=>{const e=form("edit-rule"),instructor=e.instructor.value,v=await c.readSharedRule(instructor);editKey=v.record?instructor:null;e.remove.replaceChildren();e.addSelected.checked=false;e.confirm.checked=false;
  if(v.record){for(const [file,course] of v.record.eligible){const s=c.state(),name=file===s.file.id?s.details.courses.find(x=>x.id===course)?.name:null;e.remove.add(new Option((name||course)+" · "+file,JSON.stringify([file,course])));}e.windows.value=v.record.availability.map(([d,a,b])=>d+" "+clock(a)+" "+clock(b)).join("\n");e.cap.value=v.record.maxOccupiedMinutes??"";}
 },"شرایط فعلی خوانده شد");
 form("edit-rule").instructor.onchange=()=>{if(form("edit-rule").instructor.value!==editKey){editKey=null;renderPlanning(c.state());}};
 submit("edit-rule",(v,f)=>act(()=>c.editContextRule(v.instructor,[...f.elements.remove.selectedOptions].map(x=>x.value),f.elements.addSelected.checked?c.state().selectedOffering.id:null,parseRuleWindows(v.windows),bound(v.cap,10080)),"اصلاح شرایط ثبت شد",true));
 submit("append-policy",(v,f)=>act(()=>c.appendPolicySlot(c.state().details.policy.revision,Number(v.source),Number(v.day),minute(v.start)),"بازه جدید ثبت شد",true));
 $("shared-rule-read").onclick=()=>act(async()=>{const id=form("shared-rule").instructor.value;sharedRuleKey=null;await c.readSharedRule(id);sharedRuleKey=id;},"شرایط مشترک خوانده شد");
 form("shared-rule").instructor.onchange=()=>{if(form("shared-rule").instructor.value!==sharedRuleKey){sharedRuleKey=null;$("shared-rule-save").disabled=true;$("shared-rule-result").textContent="";}};
 submit("shared-rule",v=>act(()=>c.createSharedRule(c.state().selectedOffering.id,v.instructor,windows(v),bound(v.cap,10080)),"شرایط مشترک ثبت شد",true));
 submit("shared-policy",(v,f)=>act(()=>c.createSharedPolicy(c.state().selectedOffering.id,v.reference,bound(v.theory,1440),bound(v.practical,1440),bound(v.gap,1440),[{day:Number(v.day),startMinute:minute(v.start)},...(v.day2!==""?[{day:Number(v.day2),startMinute:minute(v.start2)}]:[]),...(v.day3!==""?[{day:Number(v.day3),startMinute:minute(v.start3)}]:[])],bound(v.minimum,100),f.elements.knownCap.checked),"الگوی مشترک ثبت شد",true));
 $("configure-shared").onclick=()=>act(()=>c.configureSharedComponent(c.state().selectedOffering.id),"جزء مشترک ثبت شد",true);
 $("configure-component").onclick=()=>act(()=>c.configureComponent(c.state().selectedOffering.id),"جزء ثبت شد",true);
 submit("new-context",v=>act(()=>c.createContext(v.name,[{name:v.room,capacity:nullableInt(v.capacity)},...(v.room2.trim()?[{name:v.room2,capacity:nullableInt(v.capacity2)}]:[])]),"محیط ثبت شد",true));
 form("teacher-rule").instructor.onchange=()=>{ruleKey=null;$("rule-save").disabled=true;$("rule-result").textContent="";};
 $("rule-read").onclick=()=>act(async()=>{const e=form("teacher-rule"),v=await c.readRule(e.instructor.value);ruleKey=e.instructor.value;if(v.record){const a=v.record.availability;if(v.record.eligible.length!==1||a.length<1||a.length>2||a.length===2&&(a[0][1]!==a[1][1]||a[0][2]!==a[1][2])){ruleKey=null;throw Error("Use complete rule editor");}e.course.value=v.record.eligible[0][1];if(a.length){e.day.value=String(a[0][0]);e.start.value=clock(a[0][1]);e.end.value=clock(a[0][2]);}e.day2.value=a.length===2?String(a[1][0]):"";e.cap.value=v.record.maxOccupiedMinutes??"";}},"شرایط خوانده شد");
 submit("teacher-rule",v=>act(()=>c.saveRule(v.instructor,v.course,windows(v),bound(v.cap,10080)),"شرایط ثبت شد",true));
 submit("teaching-policy",(v,f)=>act(()=>c.savePolicy(v.course,v.reference,bound(v.theory,1440),bound(v.practical,1440),bound(v.gap,1440),[{day:Number(v.day),startMinute:minute(v.start)},...(v.day2!==""?[{day:Number(v.day2),startMinute:minute(v.start2)}]:[])],bound(v.minimum,100),f.elements.knownCap.checked),"الگو ثبت شد",true));
 submit("manual-session",v=>act(()=>c.createSession(c.state().selectedOffering.id,v.component,v.instructor,v.room,v.day,v.start,v.end),"جلسه ثبت شد",true));
 submit("auto-plan",v=>act(()=>c.previewPlan(c.state().selectedOffering.id,nullableInt(v.newGroups)),"پیشنهاد آماده است"));
 submit("batch-plan",(v,f)=>act(()=>c.previewBatch([...f.elements.targets.selectedOptions].map(x=>({offering:x.value,newGroups:nullableInt(v.newGroups)}))),"پیشنهاد آماده است"));
 const invalidatePlan=()=>{if(!running){c.clearPreview();$("proposals").replaceChildren(new Option("انتخاب کنید",""));$("plan-diagnostics").textContent="";showProposal();}};
 form("auto-plan").newGroups.oninput=invalidatePlan;form("batch-plan").newGroups.oninput=invalidatePlan;form("batch-plan").targets.onchange=invalidatePlan;
 $("proposals").onchange=showProposal;$("apply-plan").onclick=()=>act(()=>c.applyPlan($("proposals").value),"پیشنهاد ثبت شد",true);
 form("edit-session").id.onchange=()=>{const x=sessionChoice(),e=form("edit-session");if(x){e.instructor.value=x.instructor;e.room.value=x.room;e.day.value=String(x.day);e.start.value=clock(x.startMinute);e.end.value=clock(x.endMinute);}sessionButtons();};
 submit("edit-session",v=>act(()=>c.editSession(v.id,v.instructor,v.room,v.day,v.start,v.end),"جلسه ویرایش شد",true));
 for(const op of ["lock","unlock","cancel"])$("session-"+op).onclick=()=>{if(op!=="cancel"||confirm("این جلسه لغو شود؟"))act(()=>c.changeSession(form("edit-session").id.value,op),"وضعیت جلسه ثبت شد",true);};
 function historyPage(cursor){return act(async()=>{const v=await c.history(cursor);historyRevision=v.revision;historyCursor=v.cursor;$("history-list").replaceChildren();for(const e of v.events){const li=document.createElement("li"),d=document.createElement("details"),s=document.createElement("summary"),p=document.createElement("pre");s.textContent=e.revision+" · "+e.at+" · "+e.role+" · "+e.operation;p.textContent=JSON.stringify({actor:e.actor,entity:e.entity,changedFields:e.changedFields,before:e.before,after:e.after},null,2);d.append(s,p);li.append(d);$("history-list").append(li);}},"تاریخچه خوانده شد");}
 $("history").onclick=()=>historyPage(null);$("history-next").onclick=()=>historyPage(historyCursor);$("archive").onclick=()=>{if(confirm("پرونده بایگانی و فقط خواندنی شود؟"))act(()=>c.archiveFile(),"پرونده بایگانی شد",true);};
 $("report").onclick=async()=>{let report;await act(async()=>{report=await c.report("student");},"گزارش پیش‌نویس دریافت شد");if(report)$("report-summary").textContent=report.termLabel+" · "+report.fileLabel+" · "+report.offerings.reduce((n,o)=>n+o.sessions.length,0)+" جلسه";}
 const download=(kind,format)=>act(async()=>{const result=await c.download(kind,format),url=URL.createObjectURL(result.blob),a=document.createElement("a");a.href=url;a.download=result.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);},"فایل دریافت شد");
 $("png").onclick=()=>download("student");$("mobile-png").onclick=()=>download("student","mobile");$("xlsx").onclick=()=>download("education");render();
})();
