"use strict";
// Compare identical synthetic workload boundaries, never infer production capacity.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const locks={"0.3.0":"3bd7b169745d4170cc2ac814c392ae44c47278b9331425b10f8778a6bc9c5292","0.4.0":"851b22b6aabdf99c39e4d52cbc729924bf292c856cb6e043d8b1ae924e224762"};
function read(dir,version){
 const file=n=>fs.readFileSync(path.join(dir,version,n),"utf8").trim();
 const m=JSON.parse(file("planner-workload-metrics.json")),hash=file("binary-sha256.txt");
 assert.match(hash,/^[a-f0-9]{64}$/);assert.equal(m.binarySha256,hash);
 assert.equal(file("lock-sha256.txt"),locks[version]);assert.equal(m.build,"release");
 assert.equal(m.syntheticOnly,true);assert.equal(m.files,205);assert.equal(m.editors,5);
 assert.equal(m.previewSamples,15);
 const f=m.fullTerm,r=f.referenceComparison;
 assert.equal(f.totalFiles,205);assert.equal(f.totalContexts,18);assert.equal(f.totalSessions,210);
 assert.equal(f.encryptedRestoreVerified,true);assert.equal(f.exactAllReportReadback,true);
 assert.equal(r.completeGroups,204);assert.equal(r.remaining,0);assert.equal(r.nodeDeterministicContexts,17);
 assert.equal(r.rustHttp.samples,17);assert.equal(m.commonSubsetComparison.sameCompleteDemand,true);
 assert.equal(m.commonSubsetComparison.sameQualityObjective,true);
 const values={binaryBytes:Number(file("binary-bytes.txt")),fiveEditorP95Ms:m.previewP95Ms,concurrentApplyMs:m.concurrentApplyMs,fullTermP95Ms:r.rustHttp.p95Ms,fullTermPreviewCpuMs:r.rustHttp.cpuMs,fullTermPeakRssKiB:f.servicePeakRssKiB,fullTermBackupMs:f.backupMs,fullTermRestoreMs:f.restoreMs};
 for(const [k,v] of Object.entries(values))assert.ok(Number.isFinite(v)&&v>0,k);
 return {hash,values,quality:{common:m.commonSubsetComparison.rustBest,completeGroups:r.completeGroups,remaining:r.remaining,minimum:r.minimumQuality,mean:r.meanQuality,spread:r.qualitySpread}};
}
function compare(dir){
 const commit=fs.readFileSync(path.join(dir,"source-commit.txt"),"utf8").trim();assert.match(commit,/^[a-f0-9]{40}$/);
 const baseline=read(dir,"0.3.0"),candidate=read(dir,"0.4.0");
 assert.deepEqual(candidate.quality,baseline.quality,"Synthetic objective parity");
 const metrics=Object.fromEntries(Object.entries(baseline.values).map(([k,v])=>[k,{baseline:v,candidate:candidate.values[k],changePercent:Math.round((candidate.values[k]/v-1)*1000)/10}]));
 return {syntheticOnly:true,publicationAllowed:false,commit,comparisonOrder:["0.3.0","0.4.0"],sameRunner:true,independentReviewRequired:true,baselineBinary:baseline.hash,candidateBinary:candidate.hash,quality:baseline.quality,metrics,caveat:"Sequential single-run comparison; runner noise and order effects remain. No automatic promotion or speed claim."};
}
if(require.main===module){const dir=process.argv[2];assert.ok(dir);const result=compare(dir);fs.writeFileSync(path.join(dir,"comparison.json"),JSON.stringify(result,null,2)+"\n");console.log(JSON.stringify(result));}
module.exports={compare};
