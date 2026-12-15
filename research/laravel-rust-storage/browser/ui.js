"use strict";
(()=>{
 const {createScopedBrowserClient,credits100,nullableInt}=VahedchiScopedClient,c=createScopedBrowserClient(),$=id=>document.getElementById(id);
 const status=(text,code="ok")=>{$("status").textContent=text;$("status").dataset.state=code;};
 const values=(select,items,label="انتخاب کنید",chosen="")=>{select.replaceChildren(new Option(label,""));for(const i of items)select.add(new Option(i.name,i.id));select.value=chosen;};
 let running=false,previousScope=null;
 function render(){const s=c.state(),d=s.details,scopeKey=s.session&&s.workspace?JSON.stringify([s.workspace.id,s.term?.id??null,s.file?.id??null]):null;
  if(scopeKey!==previousScope||!s.session||s.stale){for(const id of ["new-file","new-course","new-teacher","demand"])$(id).reset();}previousScope=scopeKey;
  if(!s.session)$("signin").reset(); $("signin").hidden=s.session;$("workspace").hidden=!s.session;$("details").hidden=!s.file;
  values($("spaces"),s.workspaces,"انتخاب فضا",s.workspace?.id);values($("terms"),s.terms,"انتخاب ترم",s.term?.id);values($("files"),s.files,"انتخاب پرونده",s.file?.id);
  $("more-spaces").hidden=!s.workspaceAfter;$("more-terms").hidden=!s.termAfter;$("more-files").hidden=!s.fileCursor;$("new-file").hidden=!s.term||s.term.archived;
  $("scope").textContent=s.file?[s.workspace.name,s.term.name,s.file.name,"نسخه "+s.workspace.revision+"/"+s.term.revision+"/"+s.file.revision,s.term.archived||s.file.archived?"بایگانی؛ فقط خواندن":"پیش‌نویس"].join(" · "):"";
  $("courses").replaceChildren();$("teachers").replaceChildren();$("report-summary").textContent="";$("context").textContent=d?.context?.name||"";
  const demands=new Map((d?.demand||[]).map(x=>[x.id,x]));
  for(const x of d?.courses||[]){const tr=document.createElement("tr"),row=demands.get(x.id);for(const v of [x.code,x.name,x.theory100/100,x.practical100/100,row?.requested??"نامشخص",row?.draftGroups??"—"]){const td=document.createElement("td");td.textContent=v;tr.append(td);}$("courses").append(tr);}
  for(const x of d?.instructors||[]){const li=document.createElement("li");li.textContent=x.name;$("teachers").append(li);}
  values($("demand").elements.course,d?.demand||[],"انتخاب درس");
  $("page-note").textContent=d&&Object.values(d.more).some(Boolean)?"نمایش صفحه اول؛ موارد بیشتر در مراحل بعدی رابط آزمایشی":"";
  const disabled=!s.file||s.file.archived||s.term.archived||!d;for(const form of [$("new-course"),$("new-teacher"),$("demand")])for(const x of form.elements)x.disabled=disabled;
 }
 async function act(fn,success="انجام شد",refreshDetails=false){if(running)return;running=true;status("در حال دریافت…","busy");document.body.setAttribute("aria-busy","true");try{await fn();if(refreshDetails){status("ثبت شد؛ در حال بازخوانی","saved");await c.loadDetails();}render();status(success);}
 catch(e){render();const saved=$("status").dataset.state==="saved";status(e.status===409?(saved?"ثبت انجام شد؛ اطلاعات تغییر کرده، فضا را دوباره انتخاب کنید":"اطلاعات تغییر کرده؛ فضا را دوباره انتخاب کنید. ثبت خودکار انجام نشد."):e.status===401||e.status===403||e.status===404?"دسترسی برقرار نیست؛ دوباره وارد شوید.":e.status===422?"اطلاعات یا قالب خروجی معتبر نیست؛ ورودی را بررسی کنید.":"عملیات تأیید نشد؛ اطلاعات را بازخوانی کنید.",e.status===409?"stale":"error");}
 finally{running=false;document.body.removeAttribute("aria-busy");}}
 const submit=(id,fn)=>$(id).addEventListener("submit",e=>{e.preventDefault();const form=e.currentTarget,fields=Object.fromEntries(new FormData(form));fn(fields,form);});
 submit("signin",(v,form)=>act(async()=>{try{await c.login(v.username,v.secret);}finally{form.elements.secret.value="";}},"ورود موفق"));
 $("refresh").onclick=()=>act(()=>c.refresh());$("logout").onclick=()=>act(()=>c.logout(),"خروج انجام شد");
 $("spaces").onchange=e=>{if(e.target.value)act(()=>c.chooseWorkspace(e.target.value));};$("terms").onchange=e=>{if(e.target.value)act(()=>c.chooseTerm(e.target.value));};$("files").onchange=e=>{if(e.target.value)act(()=>c.chooseFile(e.target.value));};
 $("more-spaces").onclick=()=>act(()=>c.nextWorkspaces());$("more-terms").onclick=()=>act(()=>c.nextTerms());$("more-files").onclick=()=>act(()=>c.nextFiles());
 submit("new-file",(v,form)=>act(async()=>{await c.createFile(v.name);form.reset();},"پرونده ثبت شد",true));
 submit("new-course",(v,form)=>act(async()=>{await c.createCourse(v.code,v.name,credits100(v.theory),credits100(v.practical));form.reset();},"درس ثبت شد",true));
 submit("new-teacher",(v,form)=>act(async()=>{await c.createInstructor(v.name,v.appointment,v.cap.trim()?credits100(v.cap):null);form.reset();},"استاد ثبت شد",true));
 $("demand").elements.course.onchange=e=>{const row=c.state().details?.demand.find(x=>x.id===e.target.value);$("demand").elements.requested.value=row?.requested??"";};
 submit("demand",v=>act(()=>c.saveDemand(v.course,nullableInt(v.requested)),"تقاضا ثبت شد",true));
 $("report").onclick=async()=>{let report;await act(async()=>{report=await c.report("student");},"گزارش پیش‌نویس دریافت شد");if(report)$("report-summary").textContent=report.termLabel+" · "+report.fileLabel+" · "+report.offerings.reduce((n,o)=>n+o.sessions.length,0)+" جلسه";}
 const download=kind=>act(async()=>{const result=await c.download(kind),url=URL.createObjectURL(result.blob),a=document.createElement("a");a.href=url;a.download=result.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);},"فایل دریافت شد");
 $("png").onclick=()=>download("student");$("xlsx").onclick=()=>download("education");render();
})();
