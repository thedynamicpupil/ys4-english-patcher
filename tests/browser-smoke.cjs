/* SPDX-License-Identifier: MIT
 * Optional developer test: CHROME_BIN=google-chrome node tests/browser-smoke.cjs
 * Add --disc PATH --mode text|dub --download-dir PATH for full UI integration.
 * Requires a local Chromium browser and Node.js 22+; never needed by users.
 */
'use strict';
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process');
const {pathToFileURL}=require('node:url'),assert=require('node:assert/strict');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const option=(key,fallback)=>{const i=process.argv.indexOf(key);return i<0?fallback:process.argv[i+1];};
async function main(){
  const root=path.resolve(__dirname,'..'),profile=fs.mkdtempSync(path.join(os.tmpdir(),'ys4-chrome-'));
  const args=['--headless','--disable-gpu','--no-sandbox','--remote-debugging-pipe',`--user-data-dir=${profile}`,'about:blank'];
  const chrome=spawn(process.env.CHROME_BIN||'google-chrome',args,{stdio:['ignore','ignore','pipe','pipe','pipe']});
  let stderr='';chrome.stderr.on('data',b=>{stderr+=b;});
  let session,seq=0,buffer='';const pending=new Map(),external=[],errors=[];
  const rejectPending=reason=>{for(const cb of pending.values())cb.reject(Error(reason+'\n'+stderr));pending.clear();};
  for(const stream of [chrome.stdio[3],chrome.stdio[4]])stream.on('error',e=>rejectPending('Chrome pipe failed: '+e.message));
  chrome.on('error',e=>rejectPending('Chrome launch failed: '+e.message));
  chrome.on('exit',(code,signal)=>rejectPending(`Chrome exited: ${code??signal}`));
  chrome.stdio[4].on('data',chunk=>{buffer+=chunk;let at;while((at=buffer.indexOf('\0'))>=0){
    const raw=buffer.slice(0,at);buffer=buffer.slice(at+1);if(!raw)continue;const m=JSON.parse(raw);
    if(m.id){const cb=pending.get(m.id);if(!cb)continue;pending.delete(m.id);m.error?cb.reject(Error(JSON.stringify(m.error))):cb.resolve(m.result);}
    else if(m.method==='Network.requestWillBeSent' && /^https?:/.test(m.params.request.url))external.push(m.params.request.url);
    else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);
  }});
  const call=(method,params={},browser=false)=>new Promise((resolve,reject)=>{const id=++seq;
    const timeout=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout '+method+'\n'+stderr));},120000);
    pending.set(id,{resolve:v=>{clearTimeout(timeout);resolve(v);},reject:e=>{clearTimeout(timeout);reject(e);}});
    chrome.stdio[3].write(JSON.stringify({id,method,params,...(!browser&&session?{sessionId:session}:{})})+'\0');});
  try {
    const mode=option('--mode','text');assert(['text','dub'].includes(mode));
    const url=pathToFileURL(path.join(root,'index.html')).href+'#'+mode;
    const target=await call('Target.createTarget',{url},true);
    session=(await call('Target.attachToTarget',{targetId:target.targetId,flatten:true},true)).sessionId;
    const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});assert(!r.exceptionDetails,JSON.stringify(r.exceptionDetails));return r.result.value;};
    await call('Runtime.enable');await call('Network.enable');
    for(let i=0;i<100;i++){if(await evaluate('Boolean(globalThis.YsPatcher && globalThis.YsManifest && document.querySelector("#patch-button"))'))break;await sleep(50);}
    assert.equal(await evaluate('document.querySelector("input[name=mode]:checked").value'),mode);
    assert.equal(await evaluate('typeof DecompressionStream'), 'function');
    assert.equal(await evaluate('(async()=>{const b=await loadAsset("translation");return b.length;})()'),427465);
    console.log('PASS file:// scripts, CSP, SHA-256, gzip asset recovery, and launcher-selected mode');
    const disc=option('--disc');
    if(disc){
      const dir=path.resolve(disc),files=fs.readdirSync(dir).filter(f=>/\.(cue|bin)$/i.test(f)).map(f=>path.join(dir,f));
      const download=path.resolve(option('--download-dir',path.join(os.tmpdir(),'ys4-browser-output')));fs.mkdirSync(download,{recursive:true});
      await call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:download},true);
      const doc=await call('DOM.getDocument');const input=await call('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'#disc-files'});
      await call('DOM.setFileInputFiles',{nodeId:input.nodeId,files});
      await evaluate('document.querySelector("#patch-form").requestSubmit();');
      let ready=false,last='';
      for(let i=0;i<600;i++){
        const state=await evaluate('({title:document.querySelector("#status-title").textContent,done:!document.querySelector("#download").hidden,log:document.querySelector("#log").textContent})');
        if(state.title!==last){last=state.title;console.log(last);}
        if(state.done){ready=true;break;}
        if(state.title==='Could not patch this disc')throw Error(state.log);
        await sleep(250);
      }
      assert(ready,'Full browser patching timed out');
      await evaluate('document.querySelector("#download").click();');
      const name=mode==='dub'?'Ys-IV-English-Text-and-Dub.zip':'Ys-IV-English-Text.zip';
      let complete=false;for(let i=0;i<240;i++){if(fs.existsSync(path.join(download,name))){complete=true;break;}await sleep(250);}
      assert(complete,'ZIP download timed out');console.log('PASS full offline UI and ZIP download:',path.join(download,name));
    }
    assert.deepEqual(external,[],'Unexpected network requests');assert.deepEqual(errors,[],'Browser runtime errors');
    console.log('PASS no HTTP requests or browser runtime errors');
  }finally{chrome.kill();await sleep(500);fs.rmSync(profile,{recursive:true,force:true});}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
