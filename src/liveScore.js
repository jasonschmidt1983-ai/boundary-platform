// Read-only PlayHQ scores. The Cloudflare proxy (blind-cricket-scorecard/listen/proxy) holds the key.
import {useEffect,useState} from 'react';
const FEED='https://playhq-scores.jasonschmidt-1983.workers.dev';
export const CLUB_SITE='https://blindcricket.com.au/';
export const scoresLink=id=>CLUB_SITE+'scores/'+(id?'?game='+encodeURIComponent(id):'');
const STATES=[[/\bACT\b|Australian Capital/i,'ACT'],[/\bNSW\b|New South Wales/i,'NSW'],[/\bVIC\b|Victoria/i,'Victoria'],[/\bQLD\b|Queensland/i,'Queensland'],[/\bSA\b|South Australia/i,'South Australia'],[/\bWA\b|Western Australia/i,'Western Australia'],[/\bTAS\b|Tasmania/i,'Tasmania'],[/\bNT\b|Northern Territory/i,'Northern Territory']];
export const teamName=n=>STATES.find(([re])=>re.test(n||''))?.[1]||n||'Team to be decided';
export const matchToday=(now=new Date())=>now.toLocaleDateString('en-CA',{timeZone:'Australia/Melbourne'});
// Show nothing rather than the wrong game: exactly one PlayHQ game must fit.
export function findGame(fixture,games){
 const day=(games||[]).filter(g=>fixture.fixture_date&&g.schedule?.date===fixture.fixture_date);
 const teams=g=>(g.teams||[]).map(t=>teamName(t.name));
 const opponent=STATES.find(([re])=>re.test(fixture.opponent||''))?.[1];
 const hits=/\bACT\b/.test(fixture.match_label||'')&&opponent
  ?day.filter(g=>teams(g).includes('ACT')&&teams(g).includes(opponent))
  // Finals and other states' games: same day, start time and ground.
  :day.filter(g=>fixture.venue&&fixture.start_time&&g.schedule.time?.slice(0,5)===fixture.start_time.slice(0,5)&&(g.ground||'').toLowerCase().includes(fixture.venue.trim().toLowerCase()));
 return hits.length===1?hits[0]:null;
}
const number=(team,type)=>{const n=Number(team.statistics?.find(s=>s.type===type)?.value);return Number.isFinite(n)&&n>0?n:0;};
export function readScore(game){
 const final=['FINAL','ABANDONED'].includes(game.status);
 const batted=[...(game.periods||[])].sort((a,b)=>a.sequenceNo-b.sequenceNo).flatMap(p=>p.teams||[]);
 const sides=[...(game.teams||[])].sort((a,b)=>(b.isHomeTeam?1:0)-(a.isHomeTeam?1:0)).map(t=>{
  const inn=batted.find(b=>b.id===t.id),overs=inn?number(inn,'TOTAL_OVERS'):0;
  const s={id:t.id,name:teamName(t.name),runs:inn?number(inn,'TOTAL_SCORE'):0,wickets:inn?number(inn,'TOTAL_OUTS'):0,balls:Math.floor(overs)*6+Math.round(overs%1*10)}; // PlayHQ writes 13 overs and 5 balls as 13.5
  return {...s,batted:!!(s.runs||s.wickets||s.balls)};
 });
 const won=(game.teams||[]).find(t=>/^WON/.test(t.outcome||''));
 const result=!final?null:game.status==='ABANDONED'?'Match abandoned':won?teamName(won.name)+' won'+(/DLS/.test(won.outcome)?' on the rain-adjusted target':/SUPER_OVER/.test(won.outcome)?' in a super over':/FORFEIT/.test(won.outcome)?' by forfeit':''):(game.teams||[]).some(t=>/^(TIED|DRAW)/.test(t.outcome||''))?'Match tied':'Match finished';
 return {final,sides,result,started:final||sides.some(s=>s.batted)};
}
export const spokenLive=s=>[s.final?'Final score':'Score in progress',...s.sides.map(x=>x.batted?`${x.name}, ${x.runs} runs for ${x.wickets} wickets, ${Math.floor(x.balls/6)} overs and ${x.balls%6} balls`:x.name+(s.final?' did not bat':' yet to bat')),s.result].filter(Boolean).join('. ')+'.';
async function load(path,signal){
 const r=await fetch(FEED+path,{signal:AbortSignal.any?AbortSignal.any([signal,AbortSignal.timeout(15000)]):signal});
 if(!r.ok)throw Error('PlayHQ feed '+r.status);
 return r.json();
}
// {score,gameId,checked,failed}. Checks each minute on match day, once for past games, never for future ones.
export function useLiveScore(fixture){
 const [state,setState]=useState({});
 const {fixture_date,start_time,venue,opponent,match_label,status}=fixture||{};
 useEffect(()=>{
  setState({});
  if(!fixture_date||status==='cancelled')return;
  const stop=new AbortController();let id=null,done=false,busy=false;
  async function check(){
   if(done||busy||document.hidden||fixture_date>matchToday())return;
   busy=true;
   try{
    if(!id)id=findGame({fixture_date,start_time,venue,opponent,match_label},(await load('/games',stop.signal)).games)?.id||null;
    if(id){
     const score=readScore((await load('/games/'+encodeURIComponent(id)+'/summary',stop.signal)).game);
     if(!stop.signal.aborted)setState({score,gameId:id,checked:new Date()});
     done=score.final;
    }else if(!stop.signal.aborted)setState({});
    if(fixture_date<matchToday())done=true;
   }catch{if(!stop.signal.aborted)setState(s=>({...s,failed:true}));}
   finally{busy=false;}
  }
  check();
  const timer=setInterval(check,60000);
  document.addEventListener('visibilitychange',check);
  return()=>{stop.abort();clearInterval(timer);document.removeEventListener('visibilitychange',check);};
 },[fixture_date,start_time,venue,opponent,match_label,status]);
 return state;
}
