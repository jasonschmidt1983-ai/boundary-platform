export const IDLE_MS=15*60*1000;
export const ACTIVITY_KEY='boundary-last-activity-v1';
export const LOCK_KEY='boundary-locked-v1';
// Set by the lock screen (Forgot password, or I have a sign-in code), read once by the code screen (this tab only).
export const RESET_KEY='boundary-lock-handoff-v2';
export function saveLockHandoff(store,email,sent){try{store?.setItem(RESET_KEY,JSON.stringify({email:String(email||''),sent:!!sent}));}catch{}}
export function readLockHandoff(store){try{const v=JSON.parse(store?.getItem(RESET_KEY)||'null');return v&&typeof v==='object'?{email:typeof v.email==='string'?v.email:'',sent:v.sent===true}:null;}catch{return null;}}
export function clearLockHandoff(store){try{store?.removeItem(RESET_KEY);}catch{}}
export function idleExpired(last,now=Date.now()){
 return Number.isFinite(last)&&last>0&&(now<last||now-last>=IDLE_MS);
}
export function retentionDate(end,days){
 if(![30,60,90].includes(Number(days))||!/^\d{4}-\d{2}-\d{2}$/.test(end||''))return null;
 const d=new Date(end+'T00:00:00Z');
 if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==end)return null;
 d.setUTCDate(d.getUTCDate()+Number(days));return d.toISOString().slice(0,10);
}
export function localDate(now=new Date()){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-AU',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}
export function reviewDue(date,today=localDate()){return !!date&&date<=today;}
