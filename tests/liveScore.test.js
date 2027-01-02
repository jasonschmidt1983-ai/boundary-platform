import test from 'node:test';
import assert from 'node:assert/strict';
import {findGame,readScore,spokenLive,scoresLink} from '../src/liveScore.js';
const T=(...names)=>names.map((name,i)=>({id:'t'+i,name,isHomeTeam:i===0}));
const games=[
 {id:'vic',schedule:{date:'2027-01-10',time:'09:30:00'},ground:'Mount Clear Recreation Reserve',teams:T('Australian Capital Territory BLV','Victoria BLV Mixed')},
 {id:'wa',schedule:{date:'2027-01-11',time:'09:30:00'},ground:'Mount Clear Recreation Reserve',teams:T('Australian Capital Territory BLV','WA Blind Team (Mixed)')},
 {id:'nsw',schedule:{date:'2027-01-11',time:'15:00:00'},ground:'Mount Clear Recreation Reserve',teams:T('Australian Capital Territory BLV','New South Wales BLV Mixed')},
 {id:'semi1',schedule:{date:'2027-01-14',time:'09:30:00'},ground:'Northern Oval (Ballarat)',teams:[]},
 {id:'semi2',schedule:{date:'2027-01-14',time:'09:30:00'},ground:'Marty Busch Recreation Reserve',teams:[]}];
const fix=(match_label,opponent,fixture_date,start_time,venue)=>({match_label,opponent,fixture_date,start_time,venue});
test('each fixture finds its own PlayHQ game',()=>{
 assert.equal(findGame(fix('NCIC Game 1: ACT v VIC','Victoria','2027-01-10','09:30:00','Mount Clear'),games).id,'vic');
 assert.equal(findGame(fix('NCIC Game 2: WA v ACT','WA','2027-01-11','09:30:00','Mount Clear'),games).id,'wa');
 assert.equal(findGame(fix('NCIC Game 3: ACT v NSW','NSW','2027-01-11','16:00:00','Moved'),games).id,'nsw');
 assert.equal(findGame(fix('BLV Semi Final 1: 1st v 4th','TBA','2027-01-14','09:30:00','Northern Oval'),games).id,'semi1');
});
test('no game is better than the wrong game',()=>{
 assert.equal(findGame(fix('ACT v QLD','QLD','2027-01-11','09:30:00','Mount Clear'),games),null);
 assert.equal(findGame(fix('Semi','TBA','2027-01-14','09:30:00',null),games),null);
 assert.equal(findGame(fix('ACT v VIC','VIC',null,null,null),games),null);
 assert.equal(findGame(fix('ACT v VIC','VIC','2027-01-10','09:30:00','Mount Clear'),[games[0],{...games[0],id:'copy'}]),null);
});
const stats=(r,w,o)=>[{type:'TOTAL_SCORE',value:r},{type:'TOTAL_OUTS',value:w},{type:'TOTAL_OVERS',value:o}];
const game=(status,periods,outcome)=>({status,teams:T('Australian Capital Territory BLV','Victoria BLV Mixed').map((t,i)=>({...t,outcome:i?undefined:outcome})),periods});
test('in play, final, abandoned and not started',()=>{
 const live=readScore(game('IN_PROGRESS',[{sequenceNo:1,teams:[{id:'t0',statistics:stats('142','3','13.5')}]}]));
 assert.deepEqual([live.final,live.started,live.sides[0].runs,live.sides[0].balls,live.sides[1].batted],[false,true,142,83,false]);
 assert.equal(spokenLive(live),'Score in progress. ACT, 142 runs for 3 wickets, 13 overs and 5 balls. Victoria yet to bat.');
 const final=readScore(game('FINAL',[{sequenceNo:2,teams:[{id:'t1',statistics:stats(120,9,20)}]},{sequenceNo:1,teams:[{id:'t0',statistics:stats(150,4,20)}]}],'WON_DLS'));
 assert.equal(final.result,'ACT won on the rain-adjusted target');assert.equal(final.sides[1].runs,120);
 assert.equal(readScore(game('ABANDONED',[])).result,'Match abandoned');
 assert.equal(readScore(game('UPCOMING',[])).started,false);
 assert.equal(readScore(game('UPCOMING',[{sequenceNo:1,teams:[{id:'t0',statistics:stats(null,null,null)}]}])).started,false);
});
test('links go to the club website',()=>{assert.equal(scoresLink(),'https://blindcricket.com.au/scores/');assert.equal(scoresLink('a b'),'https://blindcricket.com.au/scores/?game=a%20b');});
