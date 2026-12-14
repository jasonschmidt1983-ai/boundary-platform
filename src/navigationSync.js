export const NAV_GROUPS=[
 {label:'',ids:['overview']},
 {label:'On the field',ids:['matches','squad','calendar','gameday']},
 {label:'Off the field',ids:['travel','updates']},
 {label:'Settings & support',ids:['accessibility','whats-new','access']}
];
export const NAV_ORDER=NAV_GROUPS.flatMap(g=>g.ids);
export function visibleNavigation(admin){return NAV_GROUPS.map(g=>({...g,ids:g.ids.filter(id=>id!=='access'||admin)}));}
export function effectiveGameFixture(fixtures,selected,today){
 const eligible=fixtures.filter(f=>f.status!=='cancelled');
 if(selected==='standard')return null;
 return eligible.find(f=>f.id===selected)||eligible.find(f=>f.fixture_date===today&&f.status!=='completed')||eligible.find(f=>f.status!=='completed'&&(!f.fixture_date||f.fixture_date>=today))||null;
}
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
