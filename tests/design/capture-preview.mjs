import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const output = process.argv[2] || '/tmp/bonsai-design-evidence';
mkdirSync(output, {recursive:true});
const profile = mkdtempSync(join(tmpdir(), 'bonsai-design-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
 '--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check',
 '--remote-debugging-port=9338',`--user-data-dir=${profile}`,'about:blank'
], {stdio:'ignore'});
const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));
let socket;
try {
 let tabs;
 for(let i=0;i<60;i++){try{tabs=await (await fetch('http://127.0.0.1:9338/json')).json();break}catch{await sleep(250)}}
 if(!tabs) throw Error('Chrome unavailable');
 socket = new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
 let id=0; const pending=new Map();
 socket.onmessage=event=>{const message=JSON.parse(event.data);if(message.id && pending.has(message.id)){const {resolve,reject}=pending.get(message.id);pending.delete(message.id);message.error?reject(Error(message.error.message)):resolve(message.result)}};
 const send=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params}))});
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value};
 await send('Page.enable'); await send('Runtime.enable');
 await send('Page.navigate',{url:process.env.BONSAI_PREVIEW_URL || 'http://127.0.0.1:1420'});
 for(let i=0;i<60;i++){await sleep(150);if(await evaluate("!!document.querySelector('.app-shell')"))break}
 const rows=[];
 for(const theme of ['white','green','black']) for(const locale of ['ru','en']) for(const width of [820,1180]) for(const collapsed of [false,true]) {
   await send('Emulation.setDeviceMetricsOverride',{width,height:width===820?680:820,deviceScaleFactor:1,mobile:false});
   await evaluate(`localStorage.setItem('bonsai-local-sidebar-collapsed','false');localStorage.setItem('bonsai-local-theme',${JSON.stringify(theme)});localStorage.setItem('bonsai-local-settings-v1',JSON.stringify({locale:${JSON.stringify(locale)}}));location.reload()`);
   await sleep(350);
   for(let retry=0;retry<5;retry++) {
     const ready=await evaluate(`document.documentElement.lang === ${JSON.stringify(locale)} && !!document.querySelector('.app-shell')`);
     if(ready) break;
     await evaluate(`localStorage.setItem('bonsai-local-settings-v1',JSON.stringify({locale:${JSON.stringify(locale)}}));location.reload()`);
     await sleep(500);
   }
   if(collapsed) {await evaluate(`document.querySelector('[aria-label="Скрыть боковую панель"],[aria-label="Hide sidebar"]')?.click()`);await sleep(100)}
   const row=await evaluate(`(()=>{const shell=document.querySelector('.app-shell');const sidebar=document.querySelector('.sidebar');return {theme:document.documentElement.dataset.theme,locale:document.documentElement.lang,collapsed:shell?.classList.contains('sidebar-collapsed'),windowWidth:innerWidth,scrollWidth:document.documentElement.scrollWidth,sidebarWidth:sidebar?.getBoundingClientRect().width??null}})()`);
   const color = await evaluate(`(()=>{const e=document.documentElement;const c=getComputedStyle(e);const b=getComputedStyle(document.body);return {foreground:c.color,background:c.backgroundColor==='rgba(0, 0, 0, 0)'?b.backgroundColor:c.backgroundColor}})()`);
   const zoom = await evaluate(`(()=>{document.documentElement.style.zoom='1.25';const result={scrollWidth:document.documentElement.scrollWidth,windowWidth:innerWidth};document.documentElement.style.zoom='';return result})()`);
   await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab'});
   await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab'});
   const focus = await evaluate(`({tag:document.activeElement?.tagName,visible:document.activeElement?.matches(':focus-visible')})`);
   rows.push({requested:{theme,locale,width,collapsed},observed:row,color,zoom125Css:zoom,tabFocus:focus});
   if((locale==='en' && width===1180 && !collapsed)||(theme==='green' && locale==='ru' && width===820 && collapsed)){
     const shot=await send('Page.captureScreenshot',{format:'png'});writeFileSync(join(output,`${theme}-${locale}-${width}-${collapsed?'collapsed':'open'}.png`),Buffer.from(shot.data,'base64'));
   }
 }
 if(process.env.BONSAI_CAPTURE_SCREENS === '1') {
   const click = async expression => {
     const clicked=await evaluate(`(()=>{const target=${expression};if(!target)return false;target.click();return true})()`);
     if(!clicked) throw Error('Preview navigation target missing');
     await sleep(250);
   };
   const shot = async name => {
     const result=await send('Page.captureScreenshot',{format:'png'});
     writeFileSync(join(output,name+'.png'),Buffer.from(result.data,'base64'));
   };
   await send('Emulation.setDeviceMetricsOverride',{width:1180,height:820,deviceScaleFactor:1,mobile:false});
   await click("document.querySelector('[aria-label=Settings]')");
   await shot('settings-preview');
   await click("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Models')");
   const count=await evaluate("document.querySelectorAll('.model-row').length");
   if(count!==6) throw Error('Expected six preview catalog rows, got '+count);
   await shot('catalog-preview');
   await click("document.querySelector('[aria-label=Settings]')");
   await click("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Integrations')");
   await shot('integrations-preview');
 }
 writeFileSync(join(output,'matrix.json'),JSON.stringify(rows,null,2));
} finally {socket?.close();if(chrome.exitCode===null){const exited=new Promise(resolve=>chrome.once('exit',resolve));chrome.kill();await exited}await sleep(1000);rmSync(profile,{recursive:true,force:true,maxRetries:10,retryDelay:200})}
