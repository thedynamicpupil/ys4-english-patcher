/* SPDX-License-Identifier: MIT */
'use strict';
const $=selector=>document.querySelector(selector);
const P=globalThis.YsPatcher, M=globalThis.YsManifest;
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
let downloadUrl=null;
if(location.hash==='#text')$('input[value=text]').checked=true;
if(location.hash==='#dub')$('input[value=dub]').checked=true;
$('#disc-files').addEventListener('change',()=>{
  const n=$('#disc-files').files.length;
  $('#selection').textContent=`${n} file${n===1?'':'s'} selected. Expected: 1 CUE + 32 BIN files.`;
});
const log=message=>{const area=$('#log');area.textContent+=message+'\n';area.scrollTop=area.scrollHeight;};
async function loadAsset(name) {
  if(!globalThis.YsAssets?.[name])await new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=`assets/${name}.js`;
    script.onload=()=>{script.remove();resolve();};
    script.onerror=()=>{script.remove();reject(new Error(`Could not load assets/${name}.js. Extract the whole repository before running.`));};
    document.head.append(script);
  });
  const bytes=await P.asset(name);delete globalThis.YsAssets[name];return bytes;
}
function parseCue(cue,files) {
  const names=Array.from(cue.matchAll(/^\s*FILE\s+"([^"]+)"\s+BINARY\s*$/gmi),m=>m[1]);
  P.assert(names.length===32,'Expected a CUE referencing 32 separate BIN tracks. Single-BIN, CHD and ISO/WAV rips are not supported.');
  const normalize=s=>s.replace(/^\s*(?:CATALOG|REM)[^\n]*$/gmi,'')
    .replace(/^\s*FILE[^\n]*$/gmi,'FILE').split(/\r?\n/).map(l=>l.trim().replace(/\s+/g,' ').toUpperCase()).filter(Boolean).join('\n');
  P.assert(normalize(cue)===normalize(M.cueTemplate),'The CUE track modes or indexes do not match the supported Rev 3 disc.');
  return names.map((name,i)=>{
    P.assert(!/[\\/]/.test(name),'Keep your CUE and BIN files in one folder; CUE file paths must be plain filenames.');
    const file=files.get(name.toLowerCase());P.assert(file,`Missing track ${i+1}: ${name}`);
    P.assert(file.size===M.source[i].length,`Track ${i+1} has an unexpected size. Use an unpatched Japan (Rev 3) dump.`);return file;
  });
}
async function run(event) {
  event.preventDefault();const button=$('#patch-button');button.disabled=true;
  $('#status').hidden=false;$('#download').hidden=true;$('#done-note').hidden=true;$('#log').textContent='';$('#progress').value=0;
  $('#status-title').textContent='Checking your original disc';
  if(downloadUrl){URL.revokeObjectURL(downloadUrl);downloadUrl=null;}
  try {
    P.assert(typeof DecompressionStream!=='undefined' && crypto?.subtle,
      'This browser lacks offline decompression or SHA-256 support. Open index.html in a current desktop browser.');
    const dub=$('input[name=mode]:checked').value==='dub', files=new Map();
    for(const f of $('#disc-files').files){const key=f.name.toLowerCase();P.assert(!files.has(key),'Duplicate selected filename: '+f.name);files.set(key,f);}
    const cues=[...files.values()].filter(f=>/\.cue$/i.test(f.name));P.assert(cues.length===1,'Select exactly one CUE and all its 32 BIN files together.');
    const tracks=parseCue(await cues[0].text(),files);
    log(dub?'Mode: English text + English dub.':'Mode: English text, original Japanese voices.');
    log('Checking all 32 source track SHA-256 hashes. Your originals remain untouched.');
    // Validate the complete disc before building any output.
    for(let i=0;i<tracks.length;i++){
      await pause();const hash=await P.sha256(await tracks[i].arrayBuffer());
      P.assert(hash===M.source[i].sha256,`Track ${i+1} does not match the unpatched Japan (Rev 3) disc. Already-patched or other revisions are not supported.`);
      $('#progress').value=i+1;log(`Verified original track ${String(i+1).padStart(2,'0')}.`);
    }
    $('#status-title').textContent='Applying your English patches';$('#progress').value=0;await pause();
    const raw=new Uint8Array(await tracks[1].arrayBuffer());
    const patched=await P.patchData(raw,dub,M,loadAsset);
    if(dub)P.assert(await P.sha256(patched.bytes)===M.expectedDubTrack02Sha256,'Patched data track differs from the verified native-tool result.');
    log(`Applied and verified ${patched.textRecords} translation records; rebuilt ${patched.changed} data sectors.`);
    const zip=new P.Zip(), verification={mode:dub?'text-and-dub':'text-only',disc:M.supportedDisc,textRecords:patched.textRecords,
      changedDataSectors:patched.changed,sourceHashesVerified:32,originalsUnchanged:true,trackLengthsPreserved:true,outputSha256:{}};
    for(let i=0;i<tracks.length;i++) {
      const t=i+1;let result=tracks[i];await pause();
      if(t===2)result=new Blob([patched.bytes]);
      else if(dub && M.dubTracks.includes(t)){
        log(`Loading and verifying bundled English voice track ${String(t).padStart(2,'0')}…`);await pause();
        const audio=await loadAsset(`audio${String(t).padStart(2,'0')}`), padding=t===1?new Uint8Array(2352):new Uint8Array();
        result=new Blob([audio,padding]);P.assert(result.size===tracks[i].size,`English track ${t} length mismatch.`);
      }
      const name=`Track ${String(t).padStart(2,'0')}.bin`;
      if(t===2 || (dub && M.dubTracks.includes(t)))verification.outputSha256[name]=await P.sha256(await result.arrayBuffer());
      else verification.outputSha256[name]=M.source[i].sha256;
      await zip.add(name,result);$('#progress').value=t;log(`Packaged ${name}.`);
    }
    await zip.add('Ys IV - English.cue',M.cueTemplate);
    await zip.add('verification.json',JSON.stringify(verification,null,2)+'\n');
    const blob=zip.finish();downloadUrl=URL.createObjectURL(blob);
    const link=$('#download');link.href=downloadUrl;link.download=dub?'Ys-IV-English-Text-and-Dub.zip':'Ys-IV-English-Text.zip';link.hidden=false;
    $('#done-note').hidden=false;$('#status-title').textContent='Your English disc is ready';
    log('Complete. Save and extract the ZIP, then open its CUE in your emulator.');link.focus();
  } catch(error){$('#status-title').textContent='Could not patch this disc';log(error.message);}
  finally{button.disabled=false;}
}
$('#patch-form').addEventListener('submit',run);
