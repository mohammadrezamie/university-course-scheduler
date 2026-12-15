"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto"),assert=require("node:assert/strict"),{manifestShape,verify,expected}=require("../scripts/scoped-candidate-artifact.cjs");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"vahedchi-artifact-contract-")),manifest=path.join(dir,"candidate-manifest.json"),bin="bin/vahedchi-laravel-storage-research";
const hash=b=>crypto.createHash("sha256").update(b).digest("hex"),data=name=>name===bin?Buffer.from([127,69,76,70,0,1]):Buffer.from("Synthetic fixture "+name),file=name=>path.join(dir,name);
const m={schema:"vahedchi-scoped-candidate-v1",syntheticOnly:true,publicationAllowed:false,build:"debug",testedCommit:"a".repeat(40),platform:"linux-x64",node:"26.15.0",playwright:"1.66.0",files:expected.map(name=>({path:name,bytes:data(name).length,sha256:hash(data(name)),mode:name===bin?0o755:0o644}))};
const write=(name,body,mode)=>{fs.mkdirSync(path.dirname(file(name)),{recursive:true});fs.writeFileSync(file(name),body);fs.chmodSync(file(name),mode);};
const save=x=>fs.writeFileSync(manifest,JSON.stringify(x));
let negative=0;const deny=fn=>{assert.throws(fn);negative++;};
try{
 for(const x of m.files)write(x.path,data(x.path),x.mode);save(m);assert.deepEqual(verify(dir),m);
 for(const edit of [v=>{v.publicationAllowed=true},v=>{v.syntheticOnly=false},v=>{v.files[0].path="../outside"},v=>{v.files.push(v.files[0])},v=>{v.files[0].sha256="0"},v=>{v.files[0].bytes=0},v=>{v.files[0].mode=0o777},v=>{v.secret="forbidden"},v=>{v.testedCommit="unknown"}]){const v=structuredClone(m);edit(v);deny(()=>manifestShape(v));}
 write("unlisted.txt","synthetic",0o644);deny(()=>verify(dir));fs.unlinkSync(file("unlisted.txt"));
 fs.mkdirSync(file("unlisted-empty"));deny(()=>verify(dir));fs.rmdirSync(file("unlisted-empty"));
 const entry=m.files.find(x=>x.path!==bin);fs.unlinkSync(file(entry.path));deny(()=>verify(dir));fs.symlinkSync(file(bin),file(entry.path));deny(()=>verify(dir));fs.unlinkSync(file(entry.path));write(entry.path,data(entry.path),entry.mode);
 const tampered=Buffer.from(data(entry.path));tampered[0]^=1;write(entry.path,tampered,entry.mode);deny(()=>verify(dir));write(entry.path,data(entry.path),0o600);deny(()=>verify(dir));fs.chmodSync(file(entry.path),entry.mode);
 const v=structuredClone(m),fake=Buffer.from("not ELF");write(bin,fake,0o755);const b=v.files.find(x=>x.path===bin);b.bytes=fake.length;b.sha256=hash(fake);save(v);deny(()=>verify(dir));write(bin,data(bin),0o755);save(m);
 assert.deepEqual(verify(dir),m);console.log("Synthetic candidate manifest: "+m.files.length+" exact files, "+negative+" invalid/tampered package cases refused.");
}finally{fs.rmSync(dir,{recursive:true,force:true});}
