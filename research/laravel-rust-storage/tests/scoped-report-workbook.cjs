"use strict";
// Independent bounded STORE ZIP reader for synthetic workbook acceptance, not a production parser.
const assert=require("node:assert/strict");
const crc32=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
function workbookEntries(bytes,binary=false){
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
  result.set(name,binary&&name.endsWith(".png")?data:data.toString("utf8"));localEnd=loc+30+n+length;at+=46+n;
 }
 assert.equal(at,end);assert.equal(localEnd,central);return result;
}
function verifyBrandedDownload(bytes,expected,audience){
 const {brandWorkbook,BRAND_NAMES}=require("../../../src/scoped-print-workbook");
 const actual=workbookEntries(bytes,true),base=workbookEntries(Buffer.from(expected),true),names=BRAND_NAMES.slice(0,audience==="education"?1:7);
 const marks=names.map((name,i)=>{
  const b=actual.get("xl/media/brand-"+name+".png");
  assert.ok(Buffer.isBuffer(b));assert.equal(b.readUInt32BE(16),192);assert.equal(b.readUInt32BE(20),i?112:192);
  return {name,bytes:b};
 });
 const drawing=actual.get("xl/drawings/drawing1.xml");
 const anchors=[...drawing.matchAll(/<xdr:oneCellAnchor>([\s\S]*?)<\/xdr:oneCellAnchor>/g)];
 assert.equal(anchors.length,names.length);
 const sheet=actual.get("xl/worksheets/sheet2.xml"),book=actual.get("xl/workbook.xml");
 const last=Number(book.match(audience==="education"?/\$O\$(\d+)/:/\$M\$(\d+)/)[1]);
 for(const [i,anchor] of anchors.entries()){
  assert.match(anchor[1],new RegExp("<xdr:row>"+(i?last-1:0)+"</xdr:row>"));
  assert.ok(anchor[1].includes('name="'+names[i]+'"'));
  assert.ok(anchor[1].includes('r:embed="rId'+(i+1)+'"'));
 }
 assert.match(sheet,/<drawing xmlns:r="[^"]+" r:id="rId1"\/>/);
 assert.match(actual.get("xl/worksheets/_rels/sheet2.xml.rels"),/Target="\.\.\/drawings\/drawing1\.xml"/);
 const relations=actual.get("xl/drawings/_rels/drawing1.xml.rels");
 for(const name of names)assert.ok(relations.includes('Target="../media/brand-'+name+'.png"'));
 if(audience==="student"){assert.match(sheet,/mergeCell ref="A2:M2"/);assert.match(sheet,/نیمسال: /);assert.match(book,/\$1:\$3/);}
 assert.deepEqual(actual,brandWorkbook(base,audience,marks),"Branded download must preserve exact pinned report parts and expected drawing package");
 return workbookEntries(bytes);
}
function verifyEducationDownload(bytes,expected){
 const parts=verifyBrandedDownload(bytes,expected,"education");
 const sheet=parts.get("xl/worksheets/sheet2.xml"),book=parts.get("xl/workbook.xml");
 assert.ok(sheet&&book);assert.equal([...book.matchAll(/<sheet\s/g)].length,1);assert.ok(!parts.has("xl/worksheets/sheet1.xml"));assert.equal([...book.matchAll(/localSheetId="0"/g)].length,2);assert.match(sheet,/rightToLeft="1"/);assert.match(sheet,/mergeCell ref="H6:I6"/);assert.match(sheet,/paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/);assert.match(sheet,/<oddFooter>&amp;Lصفحه &amp;P از &amp;N&amp;Rواحدچی — پیش‌نویس<\/oddFooter>/);assert.match(book,/_xlnm.Print_Titles/);assert.match(book,/_xlnm.Print_Area/);
 assert.ok(![...parts.values()].some(s=>/<f(?:\s|>)/.test(s)||s.includes("PRIVATE_APPROVAL")||s.includes("PRIVATE_EVIDENCE")));
 return sheet;
}
module.exports={workbookEntries,verifyEducationDownload,verifyBrandedDownload};
