/* SPDX-License-Identifier: MIT
 * Ys IV patch application. Original patch assets retain their own terms.
 * VCDIFF default-table decoder implements RFC 3284 (no secondary encoding).
 * No libraries, network requests, or executable downloads.
 */
(function (scope) {
  'use strict';
  const fail = message => { throw new Error(message); };
  const assert = (condition, message) => { if (!condition) fail(message); };
  const equal = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const text = new TextEncoder();
  const u32 = (b, o) => new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(o, true);
  const sha256 = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    x => x.toString(16).padStart(2, '0')).join('');

  function parseCue(cue, files, manifest) {
    const lines=cue.split(/\r\n|\n|\r/).map(line=>line.trim()).filter(Boolean);
    const names=lines.map(line=>line.match(/^FILE\s+"([^"]+)"\s+BINARY$/i)).filter(Boolean).map(m=>m[1]);
    assert(names.length===32,'Expected a CUE referencing 32 separate BIN tracks. Single-BIN, CHD and ISO/WAV rips are not supported.');
    const normalize=s=>s.split(/\r\n|\n|\r/).map(line=>line.trim())
      .filter(line=>line && !/^(CATALOG|REM)\b/i.test(line))
      .map(line=>/^FILE\b/i.test(line)?'FILE':line.replace(/\s+/g,' ').toUpperCase()).join('\n');
    assert(normalize(cue)===normalize(manifest.cueTemplate),'The CUE track modes or indexes do not match the supported Rev 3 disc.');
    return names.map((name,i)=>{
      assert(!/[\\/]/.test(name),'Keep your CUE and BIN files in one folder; CUE file paths must be plain filenames.');
      const file=files.get(name.toLowerCase());assert(file,`Missing track ${i+1}: ${name}`);
      assert(file.size===manifest.source[i].length,`Track ${i+1} has an unexpected size. Use an unpatched Japan (Rev 3) dump.`);return file;
    });
  }

  function ppf(data, patch) {
    assert(equal(patch.slice(0, 6), new Uint8Array([80,80,70,51,48,2])) &&
      patch.slice(56, 60).every(x => x === 0), 'Unsupported text patch header.');
    const records = [];
    for (let p = 60; p < patch.length;) {
      assert(p + 9 <= patch.length, 'Truncated PPF record.');
      const offset = u32(patch,p), high = u32(patch,p+4), size = patch[p+8]; p += 9;
      assert(high === 0 && p+size <= patch.length && offset+size <= data.length,
        'Text patch record outside data track.');
      const bytes = patch.slice(p,p+size); data.set(bytes,offset); p += size;
      records.push([offset,bytes]);
    }
    assert(records.length === 4498, 'Unexpected text patch record count.');
    return records;
  }

  class Reader {
    constructor(bytes) { this.bytes=bytes; this.pos=0; }
    byte() { assert(this.pos<this.bytes.length,'Truncated VCDIFF data.'); return this.bytes[this.pos++]; }
    int() {
      let n=0,b,count=0;
      do { b=this.byte(); n=n*128+(b&127); assert(++count<=8 && Number.isSafeInteger(n),'Invalid VCDIFF integer.'); } while(b&128);
      return n;
    }
    take(n) { assert(n>=0 && this.pos+n<=this.bytes.length,'Truncated VCDIFF section.');
      const b=this.bytes.subarray(this.pos,this.pos+n);this.pos+=n;return b; }
  }
  function codeTable() {
    const table=[[[2,0,0]]];
    for(let s=0;s<=17;s++)table.push([[1,s,0]]);
    for(let m=0;m<9;m++) for(const s of [0,...Array.from({length:15},(_,i)=>i+4)])table.push([[3,s,m]]);
    for(let m=0;m<6;m++)for(let a=1;a<=4;a++)for(let c=4;c<=6;c++)table.push([[1,a,0],[3,c,m]]);
    for(let m=6;m<9;m++)for(let a=1;a<=4;a++)table.push([[1,a,0],[3,4,m]]);
    for(let m=0;m<9;m++)table.push([[3,4,m],[1,1,0]]);
    assert(table.length===256,'Invalid code table.');return table;
  }
  function vcdiff(source, patch, expectedSize) {
    const r=new Reader(patch), table=codeTable();
    assert(equal(r.take(4),new Uint8Array([0xd6,0xc3,0xc4,0])), 'Invalid VCDIFF magic.');
    const flags=r.byte();assert((flags&~4)===0,'Secondary compression or custom VCDIFF tables are unsupported.');
    if(flags&4)r.take(r.int());
    const result=new Uint8Array(expectedSize); let total=0, windows=0;
    while(r.pos<patch.length) {
      const indicator=r.byte();assert((indicator&~7)===0 && (indicator&3)!==3,'Invalid VCDIFF window.');
      let sourceLength=0, sourceOffset=0;
      if(indicator&3){sourceLength=r.int();sourceOffset=r.int();}
      const base=(indicator&2)?result:source;
      assert(sourceOffset+sourceLength<=((indicator&2)?total:source.length),'VCDIFF source window out of range.');
      const deltaSize=r.int(), deltaStart=r.pos, targetSize=r.int();
      assert(total+targetSize<=expectedSize,'VCDIFF target too large.');
      assert(r.byte()===0,'Compressed VCDIFF sections unsupported.');
      const dataSize=r.int(), instSize=r.int(), addrSize=r.int();
      let checksum=null;
      if(indicator&4){const c=r.take(4);checksum=((c[0]*16777216)+(c[1]<<16)+(c[2]<<8)+c[3])>>>0;}
      const data=new Reader(r.take(dataSize)), inst=new Reader(r.take(instSize)), addr=new Reader(r.take(addrSize));
      assert(r.pos-deltaStart===deltaSize,'Incorrect VCDIFF window size.');
      const near=new Uint32Array(4),same=new Uint32Array(768);let nextNear=0, used=0;
      while(inst.pos<inst.bytes.length) {
        for(const [type,implicit,mode] of table[inst.byte()]) {
          const size=implicit||inst.int();assert(used+size<=targetSize,'VCDIFF instruction overruns target.');
          if(type===1){result.set(data.take(size),total+used);used+=size;}
          else if(type===2){result.fill(data.byte(),total+used,total+used+size);used+=size;}
          else {
            let address;
            if(mode===0)address=addr.int();
            else if(mode===1)address=sourceLength+used-addr.int();
            else if(mode<6)address=near[mode-2]+addr.int();
            else address=same[(mode-6)*256+addr.byte()];
            assert(address>=0 && address<sourceLength+used,'Invalid VCDIFF COPY address.');
            near[nextNear]=address;nextNear=(nextNear+1)%4;same[address%768]=address;
            for(let i=0;i<size;i++,address++,used++) {
              result[total+used]=address<sourceLength?base[sourceOffset+address]:result[total+address-sourceLength];
            }
          }
        }
      }
      assert(used===targetSize && data.pos===dataSize && addr.pos===addrSize,'Incomplete VCDIFF window.');
      if(checksum!==null){let a=1,b=0;for(const v of result.subarray(total,total+used)){a=(a+v)%65521;b=(b+a)%65521;}
        assert((((b<<16)|a)>>>0)===checksum,'VCDIFF checksum mismatch.');}
      total+=used;windows++;
    }
    assert(total===expectedSize && windows>0,'Incorrect final VCDIFF size.');return result;
  }

  const edcTable=new Uint32Array(256), ef=new Uint8Array(256),eb=new Uint8Array(256),crcTable=new Uint32Array(256);
  for(let i=0;i<256;i++) {
    const j=(i<<1)^((i&128)?0x11d:0);ef[i]=j;eb[i^j]=i;
    let c=i,d=i;for(let n=0;n<8;n++){c=(c>>>1)^((c&1)?0xd8018001:0);d=(d>>>1)^((d&1)?0xedb88320:0);}
    edcTable[i]=c;crcTable[i]=d;
  }
  function ecc(s,major,minor,mult,inc,offset) {
    const size=major*minor;
    for(let m=0;m<major;m++) {
      let idx=(m>>1)*mult+(m&1),a=0,b=0;
      for(let n=0;n<minor;n++){const t=s[12+idx];idx+=inc;if(idx>=size)idx-=size;a^=t;b^=t;a=ef[a];}
      a=eb[ef[a]^b];s[offset+m]=a;s[offset+m+major]=a^b;
    }
  }
  function rebuildSector(s) {
    let c=0;for(let i=0;i<2064;i++)c=(c>>>8)^edcTable[(c^s[i])&255];
    new DataView(s.buffer,s.byteOffset,s.byteLength).setUint32(2064,c,true);s.fill(0,2068,2076);
    ecc(s,86,24,2,86,2076);ecc(s,52,43,86,88,2248);
  }
  function extract(raw) {
    assert(raw.length===77954688,'Unexpected Track 02 size.');
    const data=new Uint8Array(67420160);
    for(let i=224*2352,p=0;i<raw.length;i+=2352,p+=2048) {
      assert(raw[i+15]===1,'Expected MODE1 sectors.');data.set(raw.subarray(i+16,i+2064),p);
    }
    return data;
  }
  function reinsert(raw,data) {
    assert(data.length===67420160,'Incorrect patched data size.');let changed=0;
    const out=raw.slice();
    for(let i=224*2352,p=0;i<raw.length;i+=2352,p+=2048) {
      if(equal(raw.subarray(i+16,i+2064),data.subarray(p,p+2048)))continue;
      out.set(data.subarray(p,p+2048),i+16);rebuildSector(out.subarray(i,i+2352));changed++;
    }
    return {bytes:out,changed};
  }
  async function asset(name) {
    const info=scope.YsAssets?.[name];assert(info,`Missing bundled asset: ${name}. Extract the entire repository first.`);
    const compressed=Uint8Array.from(atob(info.base64),c=>c.charCodeAt(0));
    const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
    const bytes=new Uint8Array(await new Response(stream).arrayBuffer());
    assert(bytes.length===info.length && await sha256(bytes)===info.sha256,`Bundled asset failed verification: ${name}`);
    return bytes;
  }
  async function patchData(raw, dub, manifest, load=asset) {
    const data=extract(raw), records=ppf(data,await load('translation'));
    let final=data;
    if(dub) {
      for(const [offset,size] of manifest.nullRanges){assert(offset+size<=data.length,'Invalid zero-fill range.');data.fill(0,offset,offset+size);}
      final=vcdiff(data,await load('dub'),data.length);
    }
    assert(records.every(([o,b])=>equal(final.subarray(o,o+b.length),b)),'Dub patch changed translated text.');
    return {...reinsert(raw,final),textRecords:records.length};
  }
  function crc32(bytes,initial=0) {let c=(initial^0xffffffff)>>>0;for(const b of bytes)c=(c>>>8)^crcTable[(c^b)&255];return(c^0xffffffff)>>>0;}
  class Zip {
    constructor(){this.parts=[];this.central=[];this.offset=0;this.count=0;}
    async add(name,file) {
      const filename=text.encode(name), blob=file instanceof Blob?file:new Blob([file]);
      let crc=0;const reader=blob.stream().getReader();
      for(;;){const {done,value}=await reader.read();if(done)break;crc=crc32(value,crc);}
      const h=new Uint8Array(30+filename.length),v=new DataView(h.buffer);
      v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);
      v.setUint16(12,0x21,true);v.setUint32(14,crc,true);v.setUint32(18,blob.size,true);v.setUint32(22,blob.size,true);
      v.setUint16(26,filename.length,true);h.set(filename,30);
      const c=new Uint8Array(46+filename.length),cv=new DataView(c.buffer);
      cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);
      cv.setUint16(14,0x21,true);cv.setUint32(16,crc,true);cv.setUint32(20,blob.size,true);cv.setUint32(24,blob.size,true);
      cv.setUint16(28,filename.length,true);cv.setUint32(42,this.offset,true);c.set(filename,46);
      this.parts.push(h,blob);this.central.push(c);this.offset+=h.length+blob.size;this.count++;
      assert(this.offset<0xffffffff && this.count<65535,'ZIP exceeds supported size.');
    }
    finish() {
      const centralSize=this.central.reduce((n,b)=>n+b.length,0),end=new Uint8Array(22),v=new DataView(end.buffer);
      v.setUint32(0,0x06054b50,true);v.setUint16(8,this.count,true);v.setUint16(10,this.count,true);
      v.setUint32(12,centralSize,true);v.setUint32(16,this.offset,true);
      return new Blob([...this.parts,...this.central,end],{type:'application/zip'});
    }
  }
  const api={assert,equal,sha256,parseCue,ppf,vcdiff,rebuildSector,extract,reinsert,asset,patchData,crc32,Zip};
  scope.YsPatcher=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
