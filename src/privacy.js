export const CACHE_VERSION=2;
const text=(v,n=200)=>typeof v==='string'?v.slice(0,n):null;
export function offlineSnapshot({savedAt,fixtures=[]}={}){
 return {version:CACHE_VERSION,savedAt,fixtures:fixtures.map(f=>({
   id:text(f.id,80),fixture_date:text(f.fixture_date,10),start_time:text(f.start_time,8),
   match_label:text(f.match_label),opponent:text(f.opponent),venue:text(f.venue),status:text(f.status,30),
   display_order:Number.isInteger(f.display_order)?f.display_order:0
 }))};
}
export function readOfflineSnapshot(storage,key){
 try{const raw=JSON.parse(storage.getItem(key)||'null');if(!raw||raw.version!==CACHE_VERSION||!Array.isArray(raw.fixtures)||!Number.isFinite(Date.parse(raw.savedAt)))return null;return offlineSnapshot(raw);}catch{return null;}
}
// Clear legacy Boundary snapshots across accounts on this origin. Do not touch
// Supabase auth tokens, accessibility preferences or unrelated app storage.
export function purgeLegacySnapshots(storage){
 try{const keys=Array.from({length:storage.length},(_,i)=>storage.key(i));for(const key of keys){
  if(!key)continue;
  if(key.startsWith('boundary-profile-')){storage.removeItem(key);continue;}
  if(key.startsWith('boundary-cache-')){
   const raw=readOfflineSnapshot(storage,key);
   if(!raw)storage.removeItem(key);else storage.setItem(key,JSON.stringify(raw));
  }
 }}catch{/* storage may be disabled */}
}
export const isAdminMfaRequired=(role,enabled)=>enabled&&role==='admin';
