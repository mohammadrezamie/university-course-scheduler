"use strict";
// Independent bounded STORE ZIP reader for synthetic workbook acceptance, not a production parser.
const assert=require("node:assert/strict");
const crc32=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
function workbookEntries(bytes){
 assert.ok(Buffer.isBuffer(bytes)&&bytes.length>=22&&bytes.length<=16_100_000);
 const end=bytes.length-22;assert.equal(bytes.readUInt32LE(end),0x06054b50);assert.equal(bytes.readUInt16LE(end+20),0);
 assert.equal(bytes.readUInt16LE(end+4),0);assert.equal(bytes.readUInt16LE(end+6),0);
 const count=bytes.readUInt16LE(end+10),central=bytes.readUInt32LE(end+16);assert.ok(count>0&&count<=32);assert.equal(bytes.readUInt16LE(end+8),count);assert.equal(central+bytes.readUInt32LE(end+12),end);
 const result=new Map();let at=central,localEnd=0;
 for(let i=0;i<count;i++){
  assert.ok(at+46<=end);assert.equal(bytes.readUInt32LE(at),0x02014b50);assert.equal(bytes.readUInt16LE(at+8),0);assert.equal(bytes.readUInt16LE(at+10),0);
  const crc=bytes.readUInt32LE(at+16),length=bytes.readUInt32LE(at+24),n=bytes.readUInt16LE(at+28),extra=bytes.readUInt16LE(at+30),comment=bytes.readUInt16LE(at+32),loc=bytes.readUInt32LE(at+42);
  assert.equal(bytes.readUInt32LE(at+20),length);assert.ok(n>0&&n<=255&&extra===0&&comment===0&&length<=4_000_000&&at+46+n<=end);
  const name=bytes.subarray(at+46,at+46+n).toString("utf8");assert.match(name,/^[A-Za-z0-9_./\[\]-]+$/);assert.ok(!name.startsWith("/")&&!name.split("/").includes("..")&&!result.has(name));
  assert.equal(loc,localEnd);assert.ok(loc+30+n+length<=central);assert.equal(bytes.readUInt32LE(loc),0x04034b50);assert.equal(bytes.readUInt16LE(loc+6),0);assert.equal(bytes.readUInt16LE(loc+8),0);
  assert.equal(bytes.readUInt32LE(loc+14),crc);assert.equal(bytes.readUInt32LE(loc+18),length);assert.equal(bytes.readUInt32LE(loc+22),length);assert.equal(bytes.readUInt16LE(loc+26),n);assert.equal(bytes.readUInt16LE(loc+28),0);assert.equal(bytes.subarray(loc+30,loc+30+n).toString("utf8"),name);
  const data=bytes.subarray(loc+30+n,loc+30+n+length);assert.equal(crc32(data),crc,"part CRC: "+name);
  if(name.endsWith(".png")){assert.ok(data.length>=33&&data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));assert.ok(data.readUInt32BE(16)>0&&data.readUInt32BE(16)<=192&&data.readUInt32BE(20)>0&&data.readUInt32BE(20)<=192);}
  result.set(name,data.toString("utf8"));localEnd=loc+30+n+length;at+=46+n;
 }
 assert.equal(at,end);assert.equal(localEnd,central);return result;
}
function verifyBrandedWorkbook(bytes,expected,markCount){
 const parts=workbookEntries(bytes),model=workbookEntries(Buffer.from(expected)),sheetPath="xl/worksheets/sheet2.xml";
 const drawing=parts.get("xl/drawings/drawing1.xml"),links=parts.get("xl/drawings/_rels/drawing1.xml.rels");
 assert.ok(drawing&&links&&parts.has("xl/worksheets/_rels/sheet2.xml.rels"));
 const anchors=[...drawing.matchAll(/<xdr:oneCellAnchor>([\s\S]*?)<\/xdr:oneCellAnchor>/g)].map(m=>m[1]);
 assert.equal(anchors.length,markCount);
 const names=["واحدچی","aidarc","azad-university","science-research-branch","takin","takinpro","takintech"];
 assert.deepEqual(anchors.map(a=>a.match(/<xdr:cNvPr id="\d+" name="([^"]+)"/)?.[1]),names.slice(0,markCount));
 assert.equal(anchors[0].match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1],"0","product header");
 if(markCount===7){
  assert.match(model.get(sheetPath),/رشته \/ مقطع \/ گرایش:/);
  assert.match(model.get(sheetPath),/mergeCell ref="A3:M3"/);
  const sheet=model.get(sheetPath),book=model.get("xl/workbook.xml");
  const last=Number(sheet.match(/autoFilter ref="A5:M(\d+)"/)?.[1]);
  const footer=Number(sheet.match(/dimension ref="A1:M(\d+)"/)?.[1]);
  assert.ok(Number.isSafeInteger(last)&&last>=5);
  assert.ok(Number.isSafeInteger(footer)&&footer>last&&footer<=3006);
  // The change appendix is printable but outside the filterable active rows.
  const rowNumbers=[...sheet.matchAll(/<row r="(\d+)"/g)].map(m=>Number(m[1]));
  assert.equal(rowNumbers.length,footer,"all printable rows including footer");
  assert.ok(rowNumbers.every((n,i)=>n===i+1),"continuous printable rows");
  assert.ok(sheet.includes('<row r="'+footer+'" ht="52" customHeight="1">'),"dedicated logo row");
  assert.ok(book.includes("!$A$1:$M$"+footer+"</definedName>"),"print area includes logos");
  for(let n=last+1;n<=footer;n++)assert.ok(sheet.includes('<mergeCell ref="A'+n+':M'+n+'"/>'),"appendix/footer outside active table");
  assert.equal(footer>last+1,sheet.includes("تغییرات نسبت به نسخه "),"appendix present only for a comparison");
  for(const [i,a] of anchors.slice(1).entries()){
   assert.equal(Number(a.match(/<xdr:row>(\d+)<\/xdr:row>/)?.[1]),footer-1,"partner footer row after all notices");
   assert.equal(Number(a.match(/<xdr:col>(\d+)<\/xdr:col>/)?.[1]),2*i,"ordered partner columns");
  }
 }
 for(const [i,a] of anchors.entries())assert.ok(a.includes('r:embed="rId'+(i+1)+'"')&&links.includes('Id="rId'+(i+1)+'"')&&links.includes('Target="../media/mark-'+(i+1)+'.png"'));
 assert.equal([...links.matchAll(/Target="\.\.\/media\/mark-\d+\.png"/g)].length,markCount);
 assert.equal([...parts.keys()].filter(k=>k.startsWith("xl/media/")).length,markCount);
 for(let i=1;i<=markCount;i++)assert.ok(parts.has("xl/media/mark-"+i+".png"));
 assert.equal(parts.size,model.size+markCount+3);
 for(const [name,value] of model){
  if(name===sheetPath){assert.equal(parts.get(name).replace(/ xmlns:r="[^"]+"/,"").replace('<drawing r:id="rId1"/>',""),value);}
  else if(name==="[Content_Types].xml"){assert.equal(parts.get(name).replace('<Default Extension="png" ContentType="image/png"/>',"").replace('<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>',""),value);}
  else assert.equal(parts.get(name),value,name);
 }
 return parts;
}
function verifyEducationDownload(bytes,expected){
 const parts=verifyBrandedWorkbook(bytes,expected,1);
 const sheet=parts.get("xl/worksheets/sheet2.xml"),book=parts.get("xl/workbook.xml");
 assert.ok(sheet&&book);assert.equal([...book.matchAll(/<sheet /g)].length,1);assert.ok(!parts.has("xl/worksheets/sheet1.xml"));assert.match(book,/localSheetId="0"/);assert.match(sheet,/rightToLeft="1"/);assert.match(sheet,/mergeCell ref="H6:I6"/);assert.match(sheet,/paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/);assert.match(sheet,/<oddFooter>&amp;Lصفحه &amp;P از &amp;N&amp;Rواحدچی — پیش‌نویس<\/oddFooter>/);assert.match(book,/_xlnm.Print_Titles/);assert.match(book,/_xlnm.Print_Area/);
 assert.ok(![...parts.values()].some(s=>/<f(?:\s|>)/.test(s)||s.includes("PRIVATE_APPROVAL")||s.includes("PRIVATE_EVIDENCE")));
 return sheet;
}
module.exports={workbookEntries,verifyEducationDownload,verifyBrandedWorkbook};
