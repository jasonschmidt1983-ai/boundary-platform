// Automatic error reports for administrators. Nothing a person typed or read may leave in one:
// quoted text, links, emails, codes and long numbers are removed here, then again in the database.
export function scrubError(value){
 const text=String(value??'').slice(0,2000)
  .replace(/\s+/g,' ')
  .replace(/[a-z][a-z0-9+.-]*:\/\/[^ ]+/gi,'[link]')
  .replace(/[^ @]+@[^ @]+/g,'[email]')
  .replace(/"[^"]*("|$)|`[^`]*(`|$)|“[^”]*(”|$)|‘[^’]*(’|$)/g,'[text]')
  .replace(/(^|[^\p{L}\p{N}])'([^']|'[\p{L}\p{N}])*('|$)/gu,'$1[text]')
  .replace(/=\([^)]*(\)|$)/g,'=[text]')
  .replace(/[A-Za-z0-9_+/=.-]{20,}/g,'[removed]')
  .replace(/[0-9][0-9 -]{2,}[0-9]/g,'[number]')
  .slice(0,200).trim();
 return text||'Unknown error';
}
// "GET announcements returned 500". Never the query, the body or the reply.
export function requestError(url,method,status){
 let path;try{path=new URL(url).pathname;}catch{return null;}
 const m=path.match(/^\/(rest|functions)\/v1\/(rpc\/)?([a-z0-9_-]+)$/);
 // Sign-in requests are never reported. 409 is a repeated tap. Functions explain their own 4xx on screen.
 if(!m||m[3]==='boundary_log_error'||status===409||(m[1]==='functions'&&status<500))return null;
 return (method||'GET').toUpperCase()+' '+m[3]+' returned '+status;
}
const offline=text=>/failed to fetch|networkerror|load failed|network request|aborted/i.test(text);
export function createErrorLog(now=Date.now){
 let send=null,page='other';const seen=new Map();
 return {
  setSender(fn){send=fn;},
  setPage(p){page=p;},
  report(value){
   const raw=value instanceof Error?value.name+': '+value.message:typeof value==='string'?value:value?.code?'Request failed '+value.code:'Unknown error';
   // "Script error." is a browser's empty report for a script from another site (often an extension): nothing to act on.
   if(!send||offline(raw)||/ResizeObserver loop/.test(raw)||/^Script error\.?$/i.test(raw.trim()))return false;
   const text=scrubError(raw),key=page+'|'+text,t=now();
   for(const [k,at] of seen)if(t-at>60000)seen.delete(k);
   if(seen.has(key)||seen.size>=10)return false;
   seen.set(key,t);
   // A failed report is dropped: reporting it would loop.
   Promise.resolve().then(()=>send(text,page)).catch(()=>{});
   return true;
  }
 };
}
export const errorLog=createErrorLog();
export function watchErrors(target){
 target.addEventListener('error',e=>{if(e.error||e.message)errorLog.report(e.error||e.message);});
 target.addEventListener('unhandledrejection',e=>errorLog.report(e.reason));
}
