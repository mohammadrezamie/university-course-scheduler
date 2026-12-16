import { createRoot, type Root } from "react-dom/client";
import { flushSync } from "react-dom";
import type { Agenda, AgendaFilter, AuditEvent, Day, FacultyGroup, Overview, Proposal, Session, ViewBridge } from "./contracts";
import "./theme.css";
const weekdays=["شنبه","یکشنبه","دوشنبه","سه‌شنبه","چهارشنبه","پنجشنبه","جمعه"] as const;
const fa=(n:number)=>n.toLocaleString("fa-IR");
const clock=(n:number)=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
const label=(d:number)=>weekdays[d]??"نامشخص";
function FacultyList({groups}:{groups:readonly FacultyGroup[]}){
 return <>{groups.map(group=><li key={group.id}>
  <strong>{group.title} · {fa(group.people.length)}</strong>
  <ul>{group.people.map(person=><li key={person.id}>
   <bdi>{person.name}</bdi> · {person.detail}
  </li>)}</ul>
 </li>)}</>;
}
function OverviewCards({model}:{model:Overview|null}){
 if(!model)return null;
 const cards=[["درس",model.courses],["استاد",model.instructors],["گروه فیزیکی",model.groups],["جلسه فعال محیط",model.contextSessions]] as const;
 return <>{cards.map(([name,value])=><div key={name} className="bg-vc-canvas border-vc-line rounded-xl p-4"><span className="text-vc-muted">{name}</span><strong className="text-vc-ink tabular-nums">{fa(value)}</strong></div>)}</>;
}
function visibleDays(model:Agenda,filter:AgendaFilter):Day[]{
 return model.days.filter(d=>filter.day==="all"||String(d.day)===filter.day).map(d=>({...d,sessions:d.sessions.filter(s=>!filter.instructor||s.instructor===filter.instructor)}));
}
function ticks(model:Agenda){const out:number[]=[];for(let n=Math.ceil(model.start/60)*60;n<model.end;n+=60)out.push(n);return out;}
function Timeline({model,filter}:{model:Agenda;filter:AgendaFilter}){
 const height=(model.end-model.start)*1.1,times=ticks(model);
 return <><div className="agenda-axis"><div className="agenda-day-title">ساعت</div><div className="agenda-track" style={{height}}>{times.map(n=><span key={n} className={n===model.start?"axis-start":undefined} style={{top:(n-model.start)*1.1}}>{clock(n)}</span>)}</div></div>{visibleDays(model,filter).map(d=><div key={d.day} className="agenda-col"><h4 className="agenda-day-title">{label(d.day)}</h4><div className="agenda-track" style={{height}}>{times.map(n=><div key={n} className="agenda-line" style={{top:(n-model.start)*1.1}}/>)}{d.sessions.map(x=><div key={x.id} className={"agenda-event"+(x.external?" external":"")} style={{top:(x.startMinute-model.start)*1.1,height:(x.endMinute-x.startMinute)*1.1,insetInlineStart:(100*x.lane/x.lanes)+"%",width:(100/x.lanes)+"%"}}><span dir="ltr">{clock(x.startMinute)}–{clock(x.endMinute)}</span><strong dir="auto">{x.title}</strong>{x.breaks.map(b=><i key={b.startMinute} className="agenda-break" style={{top:((b.startMinute-x.startMinute)/(x.endMinute-x.startMinute)*100)+"%",height:((b.endMinute-b.startMinute)/(x.endMinute-x.startMinute)*100)+"%"}}/>)}</div>)}</div></div>)}</>;
}
function SessionDetails({x}:{x:Session}){
 return <li className="rounded-lg border-vc-line"><strong>{x.title}</strong><span><bdi dir="ltr">{clock(x.startMinute)} – {clock(x.endMinute)}</bdi>{" · "+(x.instructor||"استاد نامشخص")+" · "+(x.room||"اتاق نامشخص")+" · گروه "+(x.group||"نامشخص")+(x.provisional?" (موقت)":"")+(x.external?" · زمان گزارش‌شده بیرونی، بدون رزرو محلی":"")+(x.coverageUnknown?" · پوشش نامشخص":"")}</span><span className="agenda-timing">{x.external?"زمان تدریس محلی ندارد":x.teachingMinutes===null?"زمان تدریس نامشخص":<>تدریس: {fa(x.teachingMinutes)} دقیقه · اشغال: {fa(x.endMinute-x.startMinute)} دقیقه · {x.segments.map(s=><span key={s.startMinute}>{s.kind==="theory"?"نظری":"عملی"} <bdi dir="ltr">{clock(s.startMinute)}–{clock(s.endMinute)}</bdi></span>)}{x.breaks.length>0&&<>وقفه: {x.breaks.map(b=><bdi key={b.startMinute} dir="ltr">{clock(b.startMinute)}–{clock(b.endMinute)} </bdi>)}</>}</>}</span></li>;
}
function AgendaList({model,filter}:{model:Agenda;filter:AgendaFilter}){
 return <>{visibleDays(model,filter).map(d=><section key={d.day} className="border-0 p-0 mb-4"><h4>{label(d.day)} · {fa(d.sessions.length)} جلسه</h4><ul className="agenda-items">{d.sessions.length?d.sessions.map(x=><SessionDetails key={x.id} x={x}/>):<li>جلسه‌ای ثبت نشده است.</li>}</ul></section>)}</>;
}
function ProposalReview({model}:{model:Proposal}){
 return <><p>جلسات پیشنهادی: {fa(model.rows.length)} · اهداف بدون تخصیص: {model.unassigned===null?"نامشخص":fa(model.unassigned)}</p><p>{model.qualityStatus}{model.quality&&<> · کمترین میانگین درس: {fa(model.quality.minimum)} · میانگین کل: {fa(model.quality.mean)} · فاصله میان درس‌ها: {fa(model.quality.spread)}</>}</p><ul className="proposal-rows">{model.rows.map(([course,teacher,room,day,time],i)=><li key={i}><strong dir="auto">{course}</strong><span>{day} · <bdi dir="ltr">{time}</bdi> · {teacher} · {room}</span></li>)}</ul></>;
}
const roles:Readonly<Record<string,string>>={root:"مدیر سامانه",manager:"مدیر گروه",representative:"نماینده"};
function AuditRows({rows}:{rows:readonly AuditEvent[]}){
 return <>{rows.length?rows.map(e=><li key={e.id}><details><summary>{fa(e.revision)} · <bdi dir="ltr">{e.at}</bdi> · {roles[e.role]??e.role} · <bdi dir="auto">{e.operation}</bdi></summary><pre>{JSON.stringify({id:e.id,term:e.term,actor:e.actor,entity:e.entity,changedFields:e.changedFields,before:e.before,after:e.after},null,2)}</pre></details></li>):<li>رویداد منطبق در این صفحه نیست.</li>}</>;
}
// Each host has one rendering owner. Clear synchronously before scope/revision transitions.
const roots=new WeakMap<HTMLElement,Root>();
function root(host:HTMLElement){let r=roots.get(host);if(!r){r=createRoot(host);roots.set(host,r);}return r;}
function clear(host:HTMLElement){const r=roots.get(host);if(r){flushSync(()=>r.unmount());roots.delete(host);}host.replaceChildren();delete host.dataset.renderer;}
const bridge:ViewBridge=Object.freeze({
 history(host:HTMLElement,rows:readonly AuditEvent[]){flushSync(()=>root(host).render(<AuditRows rows={rows}/>));host.dataset.renderer="react";},
 proposal(host:HTMLElement,model:Proposal){flushSync(()=>root(host).render(<ProposalReview model={model}/>));host.dataset.renderer="react";},
 overview(host:HTMLElement,model:Overview|null){if(!model){clear(host);return;}flushSync(()=>root(host).render(<OverviewCards model={model}/>));host.dataset.renderer="react";},
 agenda(grid:HTMLElement,list:HTMLElement,model:Agenda,filter:AgendaFilter){if(!filter.showGrid)clear(grid);flushSync(()=>{if(filter.showGrid)root(grid).render(<Timeline model={model} filter={filter}/>);root(list).render(<AgendaList model={model} filter={filter}/>);});if(filter.showGrid)grid.dataset.renderer="react";list.dataset.renderer="react";},
 table(host:HTMLElement,rows:readonly (readonly (string|number)[])[]){if(!rows.length){clear(host);return;}flushSync(()=>root(host).render(<>{rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</>));host.dataset.renderer="react";},
 faculty(host:HTMLElement,groups:readonly FacultyGroup[]){
  if(!groups.length){clear(host);return;}
  flushSync(()=>root(host).render(<FacultyList groups={groups}/>));
  host.dataset.renderer="react";
 },
 names(host:HTMLElement,rows:readonly Readonly<{id:string;name:string}>[]){if(!rows.length){clear(host);return;}flushSync(()=>root(host).render(<>{rows.map(row=><li key={row.id}>{row.name}</li>)}</>));host.dataset.renderer="react";},
 clear
});
window.VahedchiTypedViews=bridge;
