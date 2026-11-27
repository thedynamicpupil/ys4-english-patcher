/* SPDX-License-Identifier: MIT
 * node tests/selftest.cjs [--disc /path/to/32-track-original]
 */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const zlib=require('node:zlib');
const root=path.resolve(__dirname,'..'),P=require(path.join(root,'patcher.js'));
require(path.join(root,'manifest.js'));
const M=globalThis.YsManifest;
const metadata=JSON.parse(fs.readFileSync(path.join(root,'assets/metadata.json')));
function load(name){const file=path.join(root,'assets',name+'.js');delete require.cache[require.resolve(file)];require(file);return P.asset(name);}
function varint(n){const b=[n&127];while((n=Math.floor(n/128)))b.unshift((n&127)|128);return b;}
function window(sourceLength,sourceOffset,targetSize,data,inst,addr){
  const delta=[...varint(targetSize),0,...varint(data.length),...varint(inst.length),...varint(addr.length),...data,...inst,...addr];
  return [sourceLength?1:0,...(sourceLength?[...varint(sourceLength),...varint(sourceOffset)]:[]),...varint(delta.length),...delta];
}
function patch(...windows){return new Uint8Array([0xd6,0xc3,0xc4,0,0,...windows.flat()]);}
function checkSector(sector){const rebuilt=sector.slice();P.rebuildSector(rebuilt);assert.deepEqual(rebuilt,sector);}
async function main(){
  const fakeFiles=new Map(M.source.map((s,i)=>[`track ${String(i+1).padStart(2,'0')}.bin`,{size:s.length}]));
  for(const newline of ['\n','\r\n','\r'])assert.equal(P.parseCue(M.cueTemplate.replace(/\n/g,newline),fakeFiles,M).length,32);
  assert.throws(()=>P.parseCue(M.cueTemplate.replace('00:02:74','00:02:00'),fakeFiles,M));
  assert.throws(()=>P.parseCue(M.cueTemplate,new Map(),M));
  console.log('PASS CUE parsing for Linux, Windows and classic Mac line endings; invalid layout rejection');
  assert.equal(P.crc32(new TextEncoder().encode('123456789')),0xcbf43926);
  const data=new TextEncoder().encode('123456789');assert.equal(P.crc32(data.subarray(4),P.crc32(data.subarray(0,4))),0xcbf43926);
  // Default VCDIFF instructions: ADD, RUN, overlapping target COPY, source COPY.
  const empty=new Uint8Array();
  assert.equal(new TextDecoder().decode(P.vcdiff(empty,patch(window(0,0,3,[65,66,67],[4],[])),3)),'ABC');
  assert.equal(new TextDecoder().decode(P.vcdiff(empty,patch(window(0,0,9,[65],[0,9],[])),9)),'AAAAAAAAA');
  assert.equal(new TextDecoder().decode(P.vcdiff(empty,patch(window(0,0,8,[65,66],[3,19,6],[0])),8)),'ABABABAB');
  assert.equal(new TextDecoder().decode(P.vcdiff(data,patch(window(9,0,9,[],[19,9],[0])),9)),'123456789');
  // COPY from earlier target window (VCD_TARGET).
  const second=window(3,0,3,[],[19,3],[0]);second[0]=2;
  assert.equal(new TextDecoder().decode(P.vcdiff(empty,patch(window(0,0,3,[65,66,67],[4],[]),second),6)),'ABCABC');
  assert.throws(()=>P.vcdiff(empty,new Uint8Array([0]),0));
  assert.throws(()=>P.vcdiff(empty,patch(window(0,0,4,[65],[19,4],[0])),4));
  assert.throws(()=>P.ppf(new Uint8Array(8),new Uint8Array(60)));
  for(const name of Object.keys(metadata)){
    const bytes=await load(name);assert.equal(bytes.length,metadata[name].length);
    assert.equal(await P.sha256(bytes),metadata[name].sha256);
    // Independent Node zlib recovery also verifies the local JS wrappers.
    const other=zlib.gunzipSync(Buffer.from(globalThis.YsAssets[name].base64,'base64'));
    assert.deepEqual(Buffer.from(bytes),other);delete globalThis.YsAssets[name];
    console.log(`PASS bundled ${name}`);
  }
  // ZIP headers, payload and central offsets, including incremental CRC.
  const zip=new P.Zip();await zip.add('hello.txt','hello');await zip.add('binary.dat',new Uint8Array([0,255,8]));
  const zipped=new Uint8Array(await zip.finish().arrayBuffer()),view=new DataView(zipped.buffer);
  assert.equal(view.getUint32(0,true),0x04034b50);assert.equal(view.getUint32(14,true),P.crc32(new TextEncoder().encode('hello')));
  const end=zipped.length-22;assert.equal(view.getUint32(end,true),0x06054b50);assert.equal(view.getUint16(end+10,true),2);
  assert.equal(view.getUint32(view.getUint32(end+16,true),true),0x02014b50);
  const discAt=process.argv.indexOf('--disc');
  if(discAt>=0){
    assert(process.argv[discAt+1],'--disc requires a folder');const dir=path.resolve(process.argv[discAt+1]);
    const cueFile=fs.readdirSync(dir).find(f=>f.toLowerCase().endsWith('.cue'));assert(cueFile,'Missing CUE');
    const names=Array.from(fs.readFileSync(path.join(dir,cueFile),'utf8').matchAll(/^\s*FILE "([^"]+)" BINARY/gm),m=>m[1]);assert.equal(names.length,32);
    for(let i=0;i<32;i++)assert.equal(await P.sha256(fs.readFileSync(path.join(dir,names[i]))),M.source[i].sha256);
    const raw=new Uint8Array(fs.readFileSync(path.join(dir,names[1])));
    const dub=await P.patchData(raw,true,M,load);assert.equal(await P.sha256(dub.bytes),M.expectedDubTrack02Sha256);
    const text=await P.patchData(raw,false,M,load);assert.equal(await P.sha256(text.bytes),M.expectedTextTrack02Sha256);
    assert.equal(dub.textRecords,4498);assert.equal(text.textRecords,4498);
    assert.deepEqual(dub.bytes.subarray(0,224*2352),raw.subarray(0,224*2352));
    for(let i=224*2352;i<raw.length;i+=2352){checkSector(dub.bytes.slice(i,i+2352));checkSector(text.bytes.slice(i,i+2352));}
    console.log('PASS both complete disc patch modes, native reference hashes, and all rebuilt sector EDC/ECC');
  }
  console.log('All checks passed. No game files were written.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
