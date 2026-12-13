export const NAV_ORDER=['overview','travel','calendar','squad','matches','run-sheet','gameday','updates','access','accessibility'];
export function syncLabel(state){
 return ({checking:'Checking',syncing:'Synchronising',connected:'Connected',offline:'Offline',error:'Sync failed'})[state]||'Checking';
}
export function optionalCompetitionMissing(error){
 return ['42P01','PGRST205'].includes(error?.code);
}
export function venueMapUrl(venue,location=''){
 const v=String(venue||'').trim(), l=String(location||'').trim();
 if(!v||/^(?:tbc|tba|tbd|unknown|venue\s+(?:tbc|tba|tbd|to be confirmed)|to be (?:confirmed|advised|announced)|not yet confirmed|not confirmed|[-–—]+)$/i.test(v))return '';
 const query=[v,l&&!v.toLowerCase().includes(l.toLowerCase())?l:'','Australia'].filter(Boolean).join(', ');
 return 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(query);
}
export function scheduleChanged(old,next){
 if(!old)return false;
 return ['fixture_date','start_time','venue'].some(k=>{
  const norm=v=>k==='start_time'?String(v||'').slice(0,5):String(v||'').trim();
  return norm(old[k])!==norm(next[k]);
 });
}
