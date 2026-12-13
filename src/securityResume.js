// Store only the intent to return to setup, never an authenticator key, code or session.
const key=(workspace,uid)=>'boundary-security-resume:'+workspace+':'+uid;
export function rememberSetup(workspace,uid){try{sessionStorage.setItem(key(workspace,uid),String(Date.now()+15*60*1000));}catch{}}
export function resumeSetup(workspace,uid){try{return Number(sessionStorage.getItem(key(workspace,uid)))>Date.now();}catch{return false;}}
export function forgetSetup(workspace,uid){try{sessionStorage.removeItem(key(workspace,uid));}catch{}}
export function pendingTotp(data){return (data?.all||[]).filter(f=>f.factor_type==='totp'&&f.status==='unverified').sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));}
