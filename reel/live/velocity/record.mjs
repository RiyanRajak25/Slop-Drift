import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
const dir=path.dirname(fileURLToPath(import.meta.url)),root=path.resolve(dir,'../../..');
const server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:5298,strictPort:true},logLevel:'error'});
await server.listen();
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'slop-cam-'));
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port=0','--user-data-dir='+profile,'--window-size=800,1000','--autoplay-policy=no-user-gesture-required','--disable-background-networking','--no-first-run','about:blank'],{windowsHide:true,stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
try{
 const portFile=path.join(profile,'DevToolsActivePort');while(!fs.existsSync(portFile)) await sleep(100);
 const port=fs.readFileSync(portFile,'utf8').split('\n')[0];const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 const ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 let seq=0;const callbacks=new Map();
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(callbacks.has(m.id)){callbacks.get(m.id)(m);callbacks.delete(m.id)}};
 const call=(method,params={})=>new Promise(resolve=>{let id=++seq;callbacks.set(id,resolve);ws.send(JSON.stringify({id,method,params}))});
 const ev=async expression=>{const m=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(m.result?.exceptionDetails||m.error)throw Error(JSON.stringify(m.result?.exceptionDetails||m.error));return m.result.result.value};
 for(const take of process.argv.slice(2)){const map=take.split('-')[0];
  await call('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('slop-drift-settings-v2',"+JSON.stringify(JSON.stringify({map,quality:'Medium',startGate:false,timeOfDay:'day'}))+");"});
  await call('Page.navigate',{url:'http://127.0.0.1:5298/reel/live/stage.html?map='+map+'&take='+take});
  let ok=false;for(let i=0;i<160;i++){await sleep(500);try{if(await ev('!!globalThis.__SLOP_DRIFT__?.frameHandle && globalThis.__SLOP_DRIFT__.map.id === '+JSON.stringify(map))){ok=true;break}}catch{}}
  if(!ok)throw Error(await ev('document.body.innerText.slice(-1500)'));
  console.log('ready',map);console.log(await ev(fs.readFileSync(path.join(dir,'director.js'),'utf8')));
  fs.mkdirSync(path.join(dir,take),{recursive:true});const log=[];
  for(let i=0;i<105;i++){
    const v=await ev('capture('+i+')');fs.writeFileSync(path.join(dir,take,String(i).padStart(4,'0')+'.jpg'),Buffer.from(v.jpg,'base64'));log.push(v.motion);if(i%30===0)console.log(map,i,v.motion);
  }fs.writeFileSync(path.join(dir,take,'drive.json'),JSON.stringify(log)); 
 }ws.close()
}finally{chrome.kill();await server.close();}


