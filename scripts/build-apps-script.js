const fs=require("node:fs"),path=require("node:path");
const root=path.join(__dirname,".."),out=path.join(root,"dist","apps-script");
const modules=["slot-rules","sheets-adapter","scheduler","intake","assignment-service","proposal-service","quality","quality-sheets-adapter","quality-intake","planner","student-export","export-files","education-report","apps-script-backend"];
const code=modules.map(m=>fs.readFileSync(path.join(root,"src",m+".js"),"utf8")).join("\n");
new Function(code); // syntax smoke check only; no Apps Script API execution
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,"Code.gs"),code);
fs.copyFileSync(path.join(root,"web","Index.html"),path.join(out,"Index.html"));
fs.writeFileSync(path.join(out,"appsscript.json"),JSON.stringify({timeZone:"Asia/Tehran",runtimeVersion:"V8",exceptionLogging:"STACKDRIVER",dependencies:{enabledAdvancedServices:[{userSymbol:"Sheets",version:"v4",serviceId:"sheets"}]},oauthScopes:["https://www.googleapis.com/auth/spreadsheets","https://www.googleapis.com/auth/userinfo.email"]},null,2)+"\n");
console.log("Private pilot bundle prepared; no deployment or configuration performed.");
