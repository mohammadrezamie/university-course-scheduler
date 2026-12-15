"use strict";
const assert=require("node:assert/strict"),{readFileSync}=require("node:fs"),{join}=require("node:path"),{createHash}=require("node:crypto");
const root=join(__dirname,".."),read=p=>readFileSync(join(root,p),"utf8");
const {accountPage}=require("../src/account-page");
const bytes=Buffer.from(read("assets/branding/vahedchi-icon.svg")),hash=createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex");
assert.equal(hash,"c6bea903427301feb456522339b3c73b4d87c014");
const icon=bytes.toString("utf8").trim();
for(const p of ["web/Index.html","web/Landing.html","examples/pilot-demo.html"]){const html=read(p);assert.ok(html.includes(icon),p);assert.ok(html.includes("VAHEDCHI"),p);assert.ok(html.includes("واحدچی"),p);assert.ok(html.includes(encodeURIComponent(icon)),p);assert.equal((html.match(/class="brand-partner"/g)||[]).length,6,p);}
const footer=read("web/Index.html").match(/<footer class="identity-footer"[\s\S]*?<\/footer>/)[0];
for(const p of ["web/Index.html","web/Landing.html","examples/pilot-demo.html"]){const footer=read(p).match(/<footer class="identity-footer"[\s\S]*?<\/footer>/)[0];assert.ok(footer.includes(icon),p+" exact product footer mark");assert.equal((footer.match(/class="vc-footer-icon"/g)||[]).length,1,p);}
assert.ok(footer.includes(icon));
for(const admin of [false,true]){const html=accountPage("synthetic-token",admin,"",footer);assert.equal((html.match(/class="brand-partner"/g)||[]).length,6);assert.ok(html.includes(icon));assert.ok(html.match(/<footer class="identity-footer"[\s\S]*?<\/footer>/)[0].includes(icon));assert.ok(html.includes("واحدچی"));assert.ok(html.includes("VAHEDCHI"));}
assert.ok(read("src/demo-backup.js").includes('format:"vahedchin-synthetic"'));
assert.ok(read("src/apps-script-backend.js").includes('format:"vahedchin-private-pilot"'));
assert.ok(read("src/local-server.js").includes("X-Vahedchin-Local"));
assert.ok(read("src/education-report.js").includes("واحدچی | گزارش آموزش"));
assert.ok(read("src/student-export.js").includes("واحدچی · VAHEDCHI"));
console.log("7 brand and compatibility checks passed");
