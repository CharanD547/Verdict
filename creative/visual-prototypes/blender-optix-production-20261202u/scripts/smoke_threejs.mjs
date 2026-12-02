#!/usr/bin/env node
// Real local Chrome + Three.js + Meshopt smoke via native CDP/WebSocket; no package download/install; no remote network.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE=path.dirname(fileURLToPath(import.meta.url));
const OUT=path.resolve(HERE,"..");
const ROOT=path.resolve(OUT,"../..");
const SITE=path.join(OUT,"site");
const RECEIPT=path.join(OUT,"receipts","threejs-live-load.json");
fs.mkdirSync(path.join(OUT,"_cache"),{recursive:true});
const PROFILE=fs.mkdtempSync(path.join(OUT,"_cache","threejs-chrome-"));
const CHROME=process.env.MORTGAGE_BROWSER||(fs.existsSync("C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe")?"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe":fs.existsSync("C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe")?"C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe":null);
if(!CHROME)throw new Error("No existing Chrome/Edge; no download/install");
const MIME={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json; charset=utf-8",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".glb":"model/gltf-binary",".mp4":"video/mp4",".exr":"image/x-exr",".woff2":"font/woff2"};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function safe(root,urlPath){let p;try{p=decodeURIComponent(urlPath);}catch{return null;}const norm=path.posix.normalize(p).replace(/^(\.\.(\/|\\|$))+/,"");const resolved=path.resolve(root,"."+path.sep+norm.replaceAll("/",path.sep));const base=path.resolve(root);return resolved===base||resolved.startsWith(base+path.sep)?resolved:null;}
const server=http.createServer((req,res)=>{const url=new URL(req.url||"/",`http://127.0.0.1:${server.address().port}`);let file=safe(ROOT,url.pathname);if(!file){res.writeHead(403);res.end();return;}if(fs.existsSync(file)&&fs.statSync(file).isDirectory())file=path.join(file,"index.html");if(!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end("not found");return;}res.writeHead(200,{"Content-Type":MIME[path.extname(file).toLowerCase()]||"application/octet-stream","Cache-Control":"no-store"});fs.createReadStream(file).pipe(res);});
await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
const urlPath="/"+path.relative(ROOT,path.join(SITE,"threejs-smoke.html")).split(path.sep).join("/");
const url=`http://127.0.0.1:${server.address().port}${urlPath}`;

let child=null;let ws=null;let stderr="";let nextId=1;const pending=new Map();const exceptions=[];
function cdpSend(method,params={}){const id=nextId++;return new Promise((resolve,reject)=>{pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(){const expression=`JSON.stringify((()=>{const r=document.getElementById('result');let s=null;try{s=JSON.parse(r.textContent);}catch{}return{ready:r.dataset.ready==='1',bodyMode:document.body.dataset.mode,bodyReady:document.body.dataset.ready==='1',mode:s&&s.mode,meshCount:s&&s.meshCount,clips:s&&s.animationClips,assetBounds:s&&s.assetBounds,semanticNodeCount:s&&s.semanticNodeCount,error:s&&s.error,text:r.textContent.slice(0,1000)};})())`;const msg=await cdpSend("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});return JSON.parse(msg.result?.result?.value||"{}");}
function writeReport(report){fs.mkdirSync(path.dirname(RECEIPT),{recursive:true});fs.writeFileSync(RECEIPT,JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify(report,null,2));}

try{
  child=spawn(CHROME,["--headless=new",`--user-data-dir=${PROFILE}`,"--no-first-run","--no-default-browser-check","--disable-extensions","--disable-background-networking","--disable-component-update","--disable-sync","--disable-background-timer-throttling","--disable-renderer-backgrounding","--disable-dev-shm-usage","--mute-audio","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","about:blank"],{stdio:["ignore","ignore","pipe"],windowsHide:true});
  child.stderr.on("data",d=>{stderr=(stderr+d.toString("utf8")).slice(-4000);});
  let devtoolsWs=null;const deadline=Date.now()+30000;
  while(!devtoolsWs&&Date.now()<deadline){const match=stderr.match(/DevTools listening on (ws:\/\/\S+)/);if(match)devtoolsWs=match[1];else await sleep(50);}
  if(!devtoolsWs)throw new Error("Chrome DevTools endpoint unavailable");
  const devUrl=new URL(devtoolsWs);const targets=await(await fetch(`http://${devUrl.host}/json/list`)).json();const page=targets.find(t=>t.type==="page");if(!page)throw new Error("No Chrome page target");
  ws=new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",()=>reject(new Error("CDP websocket error")),{once:true});});
  ws.addEventListener("message",event=>{const msg=JSON.parse(event.data);if(msg.method==="Runtime.exceptionThrown")exceptions.push(msg.params);if(msg.method==="Log.entryAdded")exceptions.push(msg.params.entry);if(msg.id&&pending.has(msg.id)){const p=pending.get(msg.id);pending.delete(msg.id);if(msg.error)p.reject(new Error(JSON.stringify(msg.error)));else p.resolve(msg);}});
  await cdpSend("Page.enable");await cdpSend("Runtime.enable");await cdpSend("Log.enable");await cdpSend("Page.navigate",{url});
  let observed=null;const end=Date.now()+60000;
  while(Date.now()<end){observed=await evaluate();if(observed.ready&&observed.bodyMode==="webgl")break;if(observed.bodyMode==="fallback")break;await sleep(200);}
  const clips=Array.isArray(observed?.clips)?observed.clips:[];
  const required=["01_Converge","02_Align_Check","03_Arrest_Drop","04_Human_Gate_Hold"];const missing=required.filter(x=>!clips.includes(x));
  const ready=Boolean(observed?.ready);const bodyWebgl=observed?.bodyMode==="webgl";const mode=observed?.mode||observed?.bodyMode;
  const ok=ready&&bodyWebgl&&mode==="webgl"&&Number(observed?.meshCount)>0&&missing.length===0&&Boolean(observed?.assetBounds);
  writeReport({status:ok?"PASS":"FAIL",kind:"ACTUAL_CHROME_THREEJS_MESHOPT_LIVE_LOAD",browser:path.basename(CHROME),ready,bodyWebgl,mode,meshCount:observed?.meshCount??null,animationClips:clips,missingClips:missing,assetBounds:observed?.assetBounds??null,semanticNodeCount:observed?.semanticNodeCount??null,error:observed?.error??null,model:"site/assets/mortgage-closing-instrument-web.glb",fallback:"site/assets/fallback-intact.glb",reducedMotion:"hold",notIndependentAcceptance:true,urlScheme:"loopback-http",runtimeExceptions:exceptions.slice(-10),chromeStderr:stderr.slice(-1000)});
  if(!ok)process.exitCode=1;
}catch(error){
  writeReport({status:"FAIL",kind:"ACTUAL_CHROME_THREEJS_MESHOPT_LIVE_LOAD",error:error.message||String(error),chromeStderr:stderr.slice(-1000)});process.exitCode=1;
}finally{
  if(ws)ws.close();if(child)child.kill();await new Promise(resolve=>server.close(resolve));await sleep(200);try{fs.rmSync(PROFILE,{recursive:true,force:true,maxRetries:3,retryDelay:100});}catch{}
}
