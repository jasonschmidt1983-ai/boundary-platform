export const IDLE_MS=15*60*1000;
export const ACTIVITY_KEY='boundary-last-activity-v1';
export const LOCK_KEY='boundary-locked-v1';
// Set by the lock screen's Forgot password, read once by the sign-in screen (this tab only).
export const RESET_KEY='boundary-reset-email-v1';
export function readResetEmail(store){try{return store?.getItem(RESET_KEY)||'';}catch{return '';}}
export function clearResetEmail(store){try{store?.removeItem(RESET_KEY);}catch{}}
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
