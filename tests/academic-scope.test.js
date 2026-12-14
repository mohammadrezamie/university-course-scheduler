const {createAcademicRegistry}=require("../src/academic-scope");
function scopeTests(create){const r=create(),a=c=>r.apply(c,"synthetic-admin","2026-12-15T00:00:00Z");let n=0;const t=(l,f)=>{if(!f())throw Error(l);n++};const fails=f=>{try{f();return false}catch{return true}};
 t("empty registry",()=>r.list().terms.length===0);a({action:"createTerm",id:"T1",name:"ترم اول"});a({action:"createTerm",id:"T2",name:"ترم دوم"});
 t("duplicate term",()=>fails(()=>a({action:"createTerm",id:"T3",name:"ترم اول"})));
 t("optional classification",()=>r.list("T1").programs.length===0);
 a({action:"createProgram",term:"T1",id:"P1",major:"مهندسی برق",degree:"کارشناسی"});a({action:"createProgram",term:"T1",id:"P2",major:"مهندسی برق",degree:"ارشد",track:"قدرت"});a({action:"createProgram",term:"T2",id:"P3",major:"مهندسی برق",degree:"ارشد",track:"قدرت"});
 t("same major distinct degree",()=>r.list("T1").programs.length===2);
 t("duplicate program normalization",()=>fails(()=>a({action:"createProgram",term:"T1",id:"P4",major:"مهندسي برق",degree:"كارشناسی"})));
 t("cross term denied",()=>fails(()=>a({action:"setSectionPrograms",term:"T1",section:"S1",programs:["P3"]})));
 const w={term:"T1",sections:[{id:"S1"},{id:"S2"},{id:"S3"}]};a({action:"setSectionPrograms",term:"T1",section:"S1",programs:["P1","P2","P1"]});a({action:"setSectionPrograms",term:"T1",section:"S2",programs:["P2"]});
 t("shared class once",()=>r.filterSections(w,["P1","P2"]).length===2);
 t("unclassified",()=>r.filterSections(w,[""])[0].id==="S3");
 t("whole term unchanged",()=>r.filterSections(w).length===3&&w.sections.length===3);
 t("view only filtered",()=>r.filterSections(w,["P1"]).length===1);
 const evt=a({action:"archiveTerm",term:"T1"});t("audit before after",()=>evt.actor==="synthetic-admin"&&!evt.before.archived&&evt.after.archived);
 t("archived immutable",()=>fails(()=>a({action:"createProgram",term:"T1",id:"P5",major:"ورزش",degree:"کارشناسی"})));
 t("archive remains readable",()=>r.filterSections(w,["P1"]).length===1);
 t("other term remains writable",()=>a({action:"createProgram",term:"T2",id:"P6",major:"ورزش",degree:"کارشناسی"}).after.id==="P6");return n;}
console.log(scopeTests(createAcademicRegistry)+" academic registry checks passed");
