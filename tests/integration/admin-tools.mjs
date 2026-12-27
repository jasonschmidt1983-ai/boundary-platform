// Admin tools against a real, disposable local Supabase: Auth, authenticator codes, REST, edge functions and the app.
// Run after local-supabase.mjs on the same stack. Refuses anything that is not on this machine.
// SCREENSHOTS=folder saves pictures. FUNCTIONS_ORIGIN=http://127.0.0.1:port serves edge functions from elsewhere.
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync} from 'node:fs';
import {execFileSync,spawn} from 'node:child_process';
import {createHmac,randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {chromium} from 'playwright';
const env=Object.fromEntries(readFileSync(process.argv[2],'utf8').split(/\r?\n/).flatMap(l=>{const m=l.match(/^([A-Z_]+)="?(.*?)"?$/);return m?[[m[1],m[2]]]:[];}));
const local=v=>{assert.ok(['127.0.0.1','localhost'].includes(new URL(v).hostname),'Refusing a non-local address');return v;};
const api=local(env.API_URL),db=local(env.DB_URL),fnOrigin=local(process.env.FUNCTIONS_ORIGIN||api),anon=env.ANON_KEY,service=env.SERVICE_ROLE_KEY,app='http://127.0.0.1:4174/';
const psql=(...a)=>execFileSync('psql',[db,'-XqAt','-v','ON_ERROR_STOP=1',...a],{encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
const ws='a0402700-0000-4000-8000-000000000001',password='Synthetic-only-'+randomBytes(12).toString('hex')+'!9a',run=randomBytes(3).toString('hex');
if(psql('-c',"select to_regclass('public.first_sign_in_notifications') is null")==='t')psql('-f','supabase/migrations/20261130143000_first_sign_in_notifications.sql');
if(psql('-c',"select to_regclass('public.admin_audit_log') is null")==='t')psql('-f','supabase/migrations/20261225120000_admin_tools.sql');
// The hosted project already has these base grants. No grants are added for the new tables.
psql('-c',"grant select on public.announcements,public.events,public.accessibility_feedback,public.push_subscriptions to authenticated;grant select,insert,update,delete on public.announcements,public.events,public.memberships,public.member_contacts,public.push_subscriptions,public.push_config,public.first_sign_in_notifications,public.tournament_fixtures,public.workspaces to service_role;delete from public.feature_switches;notify pgrst,'reload schema'");
// Start clean if an earlier run on this disposable stack stopped part way.
psql('-c',"delete from public.squad_members where display_name='Alex Example';delete from public.events where title='Synthetic training';delete from public.announcements where title='Synthetic notice';delete from public.travel_itineraries where title='Synthetic player trip';delete from auth.users where email like '%-%@boundary-test.invalid'");
await new Promise(r=>setTimeout(r,1500));
const pass=t=>console.log('PASS: '+t),must=(r,l)=>{assert.ok(!r.error,l+': '+(r.error?.message||''));return r.data;};
const mustCall=async(...a)=>{const r=await call(...a);assert.ok(!r.error,a[2]?.action+': '+(await r.error?.context?.text?.().catch(()=>''))+' '+r.error?.message);return r.data;};
const opts={auth:{persistSession:false,autoRefreshToken:false}};
const functionsFetch=(u,i)=>fetch(String(u).replace(api+'/functions/v1',fnOrigin+'/functions/v1'),i);
const root=createClient(api,service,opts),people={};
for(const [key,role,name] of [['admin','admin','Robin Admin'],['player','player','Alex Example'],['coach','coach','Casey Coach'],['manager','manager','Morgan Manager'],['leaver','player','Lee Leaver']]){
 const email=key+'-'+run+'@boundary-test.invalid',id=must(await root.auth.admin.createUser({email,password,email_confirm:true}),'create').user.id;
 psql('-c',`insert into public.memberships(user_id,workspace_id,role,display_name) values('${id}','${ws}','${role}','${name}')`);
 const client=createClient(api,anon,{...opts,global:{fetch:functionsFetch}});must(await client.auth.signInWithPassword({email,password}),'sign in');
 people[key]={id,email,client,name};
}
const totp=(secret,now)=>{let bits='';for(const c of secret.replace(/=+$/,''))bits+='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5,'0');const k=Buffer.from(bits.match(/.{8}/g).map(b=>parseInt(b,2))),n=Buffer.alloc(8);n.writeBigUInt64BE(BigInt(Math.floor(now/30000)));const h=createHmac('sha1',k).update(n).digest(),o=h.at(-1)&15;return String((h.readUInt32BE(o)&0x7fffffff)%1e6).padStart(6,'0');};
let usedWindow=0;
async function code(secret){while(Math.floor(Date.now()/30000)===usedWindow||Date.now()%30000>26000)await new Promise(r=>setTimeout(r,500));usedWindow=Math.floor(Date.now()/30000);return totp(secret,Date.now());}
const {admin,player,coach,manager,leaver}=people;
const call=(who,fn,body)=>who.client.functions.invoke(fn,{body:{workspace_id:ws,...body}});
const audit=async()=>must(await admin.client.from('admin_audit_log').select('*').order('id',{ascending:false}),'audit');
const view=(who,target)=>who.client.rpc('boundary_view_as_start',{p_workspace:ws,p_member:target.id});
const flip=(who,f,on)=>who.client.rpc('boundary_set_switch',{p_workspace:ws,p_feature:f,p_enabled:on});

// Real tokens over REST.
must(await player.client.rpc('boundary_log_error',{p_workspace:ws,p_message:'Synthetic fault "Flight 7 am" for a@b.test',p_page:'travel',p_version:'test'}),'report');
for(const who of [player,coach,manager,admin]){// admin has only used a password so far
 for(const t of ['client_errors','admin_audit_log'])assert.equal(((await who.client.from(t).select('*')).data||[]).length,0,who.name+' '+t);
 assert.ok((await flip(who,'travel',false)).error);assert.ok((await view(who,coach)).error);assert.ok((await who.client.rpc('boundary_resolve_error',{p_error:1,p_resolved:true})).error);
 assert.ok((await who.client.from('feature_switches').insert({workspace_id:ws,feature:'travel',enabled:false})).error);
}
const signedOut=createClient(api,anon,opts);for(const t of ['client_errors','admin_audit_log','feature_switches'])assert.ok((await signedOut.from(t).select('*')).error,'signed out '+t);
pass('player, coach, manager, password-only admin and signed-out cannot read logs, view-as or flip switches');
assert.ok((await call(admin,'boundary-invite',{action:'members'})).error);pass('edge function refuses an admin without an authenticator');
const factor=must(await admin.client.auth.mfa.enroll({factorType:'totp',friendlyName:'t'+run}),'enrol'),challenge=must(await admin.client.auth.mfa.challenge({factorId:factor.id}),'challenge');
must(await admin.client.auth.mfa.verify({factorId:factor.id,challengeId:challenge.id,code:await code(factor.totp.secret)}),'verify');
const logged=must(await admin.client.from('client_errors').select('*').order('id',{ascending:false}).limit(1),'errors')[0];
assert.equal(logged.member_name,player.name);assert.ok(!/Flight|a@b/.test(logged.message));pass('verified admin reads the scrubbed error');

// Edge functions: each action leaves one finished history row.
const invited=`new-${run}@boundary-test.invalid`;
await mustCall(admin,'boundary-invite',{action:'invite',email:invited,mobile:'0400000000',display_name:'Nic New',role:'player'});
await mustCall(admin,'boundary-invite',{action:'set-role',user_id:leaver.id,role:'support'});
const signin=await mustCall(admin,'boundary-invite',{action:'signin-code',user_id:leaver.id});
await mustCall(admin,'boundary-invite',{action:'remove',user_id:leaver.id});
const rows=(await audit()).slice(0,4);
assert.deepEqual(rows.map(r=>[r.action,r.target_name,r.detail,r.outcome]).reverse(),[['member_invited','Nic New','as player','done'],['role_changed',leaver.name,'player to support','done'],['signin_code_created',leaver.name,null,'done'],['member_removed',leaver.name,'was support','done']]);
const text=JSON.stringify(await audit());assert.ok(rows.every(r=>r.actor_name===admin.name&&r.target_id));
for(const secret of [invited,leaver.email,'0400000000',String(signin.code||'no-code-returned')])assert.ok(!text.includes(secret),'history holds a private value');
pass('invite, role change, sign-in code and removal are in the history without email, mobile or code');
const list=(await mustCall(admin,'boundary-invite',{action:'members'})).members,nic=list.find(m=>m.email===invited);
assert.ok(nic.invite_sent&&nic.invited_at&&!nic.last_sign_in_at);assert.ok('first_signed_in_at' in nic&&'first_sign_in_estimated' in nic);
assert.ok((await call(player,'boundary-invite',{action:'members'})).error);pass('member list carries invited and first sign-in dates, admin only');
psql('-c',"alter table public.admin_audit_log rename to audit_off;notify pgrst,'reload schema'");await new Promise(r=>setTimeout(r,1500));
try{assert.ok((await call(admin,'boundary-invite',{action:'set-role',user_id:player.id,role:'support'})).error);assert.equal(psql('-c',`select role from public.memberships where user_id='${player.id}'`),'player');}
finally{psql('-c',"alter table public.audit_off rename to admin_audit_log;notify pgrst,'reload schema'");await new Promise(r=>setTimeout(r,1500));}
pass('if the history cannot be written, nothing is changed');
psql('-c',`insert into public.squad_members(workspace_id,display_name,user_id) values('${ws}','Alex Example','${player.id}')`);
const event=psql('-c',`insert into public.events(workspace_id,event_date,title,type,location) values('${ws}',current_date+20,'Synthetic training','Training','Test oval') returning id`);
const news=psql('-c',`insert into public.announcements(workspace_id,title,body) values('${ws}','Synthetic notice','Bring a hat') returning id`);
const trip=psql('-c',`insert into public.travel_itineraries(workspace_id,title,whole_team) values('${ws}','Synthetic player trip',false) returning id`);
psql('-c',`insert into public.travel_itinerary_members(itinerary_id,user_id,workspace_id) values('${trip}','${player.id}','${ws}');insert into public.push_subscriptions(user_id,workspace_id,endpoint,p256dh,auth) values('${player.id}','${ws}','https://127.0.0.1:1/${run}','x','y') on conflict do nothing`);
for(const [f,kind,extra] of [['travel','travel',{itinerary_id:trip}],['announcements','announcement',{announcement_id:news}],['push','announcement',{announcement_id:news}]]){
 must(await flip(admin,f,false),'off '+f);assert.equal((await mustCall(admin,'boundary-push',{action:'notify',kind,...extra})).switched_off,f);must(await flip(admin,f,true),'on '+f);
}
assert.ok(!(await mustCall(admin,'boundary-push',{action:'notify',kind:'announcement',announcement_id:news})).switched_off);
must(await flip(admin,'availability',false),'off');assert.equal((await mustCall(player,'availability-alerts',{action:'answer',item_type:'event',item_id:event,status:'no'})).sent,0);must(await flip(admin,'availability',true),'on');
pass('alerts stop on the server for push, travel, announcements and availability');

// The app itself.
const shots=process.env.SCREENSHOTS;if(shots)mkdirSync(shots,{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4174','--strictPort'],{env:{...process.env,VITE_SUPABASE_URL:api,VITE_SUPABASE_ANON_KEY:anon,VITE_REQUIRE_ADMIN_MFA:'true'},stdio:'ignore'});
let browser;
try{
 for(let i=0;i<80;i++){try{if((await fetch(app)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch();
 async function open(who,width){
  const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',deviceScaleFactor:shots?2:1}),seen=[],faults=[];
  await ctx.route('**/*',async r=>{
   const q=r.request(),u=new URL(q.url());
   if(u.origin===new URL(app).origin)return r.continue();
   if(u.origin!==new URL(api).origin)return r.abort();
   if(q.method()!=='OPTIONS')seen.push(q.method()+' '+u.pathname);
   if(fnOrigin===api||!u.pathname.startsWith('/functions/'))return r.continue();
   const cors={'access-control-allow-origin':'*','access-control-allow-headers':'authorization, x-client-info, apikey, content-type'},h=await q.allHeaders();
   if(q.method()==='OPTIONS')return r.fulfill({status:200,headers:cors});
   const res=await fetch(fnOrigin+u.pathname,{method:q.method(),headers:{authorization:h.authorization,apikey:h.apikey,'content-type':'application/json'},body:q.postData()||undefined});
   return r.fulfill({status:res.status,headers:{...cors,'content-type':'application/json'},body:await res.text()});
  });
  await ctx.addInitScript(id=>localStorage.setItem('boundary-welcomed-'+id,'1'),who.id);
  const page=await ctx.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>faults.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(app);await page.getByLabel('Email address',{exact:true}).fill(who.email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();
  return {ctx,page,seen,faults,shot:async n=>shots&&page.screenshot({path:`${shots}/${n}.png`})};
 }
 // Unread announcements and release notes open one after another.
 const dismiss=async p=>{const d=p.getByRole('dialog');for(let i=0;i<6;i++){try{await d.first().waitFor({timeout:i?1200:15000});}catch{return;}await d.getByRole('button').last().click();await p.waitForTimeout(400);}};
 const go=async(p,name)=>{const m=p.getByRole('button',{name:'Open navigation'});if(await m.isVisible())await m.click();await p.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name,exact:true}).click();await p.getByRole('heading',{level:1}).first().waitFor();await p.waitForTimeout(400);};
 const fits=async(p,l)=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&(!document.querySelector('.view-as-scroll')||document.querySelector('.view-as-scroll').scrollWidth<=innerWidth+1)),'sideways scroll: '+l);
 const a=await open(admin,1200),p=a.page;
 await p.getByLabel(/code/i).first().fill(await code(factor.totp.secret));await p.getByRole('button',{name:/verify/i}).first().click();
 await dismiss(p);await go(p,'Manage access');
 const members=p.getByRole('region',{name:'People with access'}).or(p.locator('.members-panel')).first();
 const search=p.getByRole('searchbox',{name:'Search by name, email or role'});await search.waitFor({timeout:20000});await a.shot('1-members');
 await search.focus();await p.keyboard.type('head coach');await members.getByText(coach.name).first().waitFor();assert.equal(await members.getByText(player.name,{exact:true}).count(),0);
 await p.waitForFunction(()=>/of \d+ people match/.test(document.querySelector('.member-search [role=status]').textContent));await a.shot('2-search');
 await search.fill('zzzz');await members.getByText('No one matches your search.').waitFor();await p.keyboard.press('Tab');await p.getByRole('button',{name:'Clear search'}).click();
 assert.ok(await search.evaluate(e=>e===document.activeElement));
 const nicRow=p.locator('.member-list li',{hasText:'Nic New'}).last();assert.match(await nicRow.innerText(),/Invited \d+ \w+ \d{4}[\s\S]*Has not signed in yet/);pass('search by keyboard, announced count, empty state, dates');
 await p.getByRole('button',{name:'Open error log'}).click();await p.getByText('Synthetic fault [text] for [email]').first().waitFor();
 const before=await p.getByRole('button',{name:/^Mark resolved/}).count();await p.getByRole('button',{name:/^Mark resolved ?: Synthetic fault/}).first().click();await p.getByRole('button',{name:/^Reopen ?: Synthetic fault/}).first().waitFor();assert.equal(await p.getByRole('button',{name:/^Mark resolved/}).count(),before-1);
 await p.getByRole('button',{name:'Open admin history'}).click();await p.getByText('Changed the role of Lee Leaver, Player to Liaison / Support').first().waitFor();await p.locator('#errors-h').scrollIntoViewIfNeeded();await a.shot('3-logs');pass('admin reads both logs and resolves an error');
 // View-as.
 await p.getByRole('button',{name:'View as '+player.name+', read-only'}).first().click();
 const banner=p.getByText('Viewing as '+player.name+', read-only',{exact:true});await banner.waitFor();
 assert.match(await p.evaluate(()=>document.activeElement.textContent),/Viewing as Alex Example, read-only/);assert.match(await p.title(),/^Viewing as Alex Example, read-only/);
 await p.getByRole('heading',{level:1}).first().waitFor();await a.shot('4-view-as');
 const mark=a.seen.length;
 assert.equal(await p.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Manage access'}).count(),0);
 await p.getByRole('button',{name:/^Yes|I'm in|Available/i}).first().click();await p.getByText('View only. Nothing was saved or sent.').first().waitFor();
 await go(p,'Announcements');await p.getByText('Synthetic notice').first().waitFor();const ack=p.getByRole('button',{name:/acknowledge|got it|I have read/i}).first();if(await ack.count())await ack.click();
 assert.ok(await banner.isVisible());await go(p,'Logistics');await p.getByRole('button',{name:/^Your travel/}).click();await p.getByText('Synthetic player trip').first().waitFor();
 const sent=a.seen.slice(mark).filter(x=>!x.startsWith('GET ')&&!x.endsWith('/rpc/boundary_view_as_data')&&!x.includes('/auth/'));assert.deepEqual(sent,[],'view-as sent something');
 assert.ok(!(await p.locator('body').innerText()).includes('0400000000'));
 assert.equal(psql('-c',`select count(*) from public.availability a join public.squad_members s on s.id=a.squad_member_id where s.user_id='${player.id}'`),'0');
 for(const w of [390,320]){await p.setViewportSize({width:w,height:w===320?568:844});await p.waitForTimeout(400);assert.ok(await banner.isVisible());await fits(p,'view-as '+w);if(w===390){await a.shot('5-view-as-phone');await p.getByRole('button',{name:'Open navigation'}).click();await p.waitForTimeout(400);assert.ok(await p.getByRole('button',{name:'Exit view-as'}).isVisible());await p.getByRole('button',{name:'Exit view-as'}).click({trial:true});await p.keyboard.press('Escape');await p.waitForTimeout(400);}}
 const exit=p.getByRole('button',{name:'Exit view-as'});await exit.focus();await p.keyboard.press('Enter');
 await p.waitForFunction(()=>[...document.querySelectorAll('[role=status]')].some(e=>/You have stopped viewing as Alex Example\. You are back in your own account\./.test(e.textContent)));
 await p.setViewportSize({width:1200,height:844});
 await p.waitForFunction(()=>document.activeElement?.tagName==='H1'&&/access/i.test(document.activeElement.textContent),null,{timeout:20000});
 await p.waitForTimeout(500);assert.deepEqual((await audit()).slice(0,2).map(r=>[r.action,r.target_name,r.detail]),[['view_as_ended',player.name,'Exited'],['view_as_started',player.name,'Read-only, 30 minutes at most']]);
 pass('view-as shows the member view, sends nothing, keeps the banner, announces in and out, returns focus and is audited');
 // Switches.
 for(const n of ['Travel and logistics','Announcements','Availability','Phone alerts','Live scores']){await p.getByRole('switch',{name:'On '+n}).focus();await p.keyboard.press('Space');await p.getByRole('switch',{name:'Off '+n}).waitFor();}
 assert.equal(await p.getByRole('switch',{name:'Off Travel and logistics'}).getAttribute('aria-checked'),'false');await p.locator('#switches-h').scrollIntoViewIfNeeded();await a.shot('6-switches');
 await p.setViewportSize({width:320,height:568});await p.waitForTimeout(300);await fits(p,'manage access 320');await a.shot('8-switches-320');await p.setViewportSize({width:1200,height:844});
 const boxes=await p.locator('.feature-switch').evaluateAll(e=>e.map(x=>x.getBoundingClientRect()).map(r=>[r.width,r.height]));assert.ok(boxes.every(([w,h])=>w>=44&&h>=44));
 const b=await open(player,390),q=b.page;await dismiss(q);
 await go(q,'Overview');await q.getByRole('heading',{name:'Availability is switched off for now'}).waitFor();await fits(q,'overview off');
 await go(q,'Logistics');await q.getByRole('heading',{name:'Travel and logistics is switched off for now'}).waitFor();assert.ok(!(await q.locator('body').innerText()).includes('Synthetic player trip'));await b.shot('7-travel-off');
 await go(q,'Announcements');await q.getByRole('heading',{name:'Announcements are switched off for now'}).waitFor();await q.getByRole('heading',{name:'Phone alerts are switched off for now'}).waitFor();assert.equal(await q.getByText('Synthetic notice').count(),0);await fits(q,'announcements off');
 assert.equal(must(await player.client.from('travel_itineraries').select('id'),'direct').length,0);
 // A real crash and a refused request in the member's app reach the log by themselves.
 await q.evaluate(()=>{setTimeout(()=>{throw new Error('Synthetic crash "private words"');});});await q.waitForTimeout(1500);
 const auto=must(await admin.client.from('client_errors').select('*').eq('user_id',player.id).order('id',{ascending:false}).limit(1),'auto')[0];assert.equal(auto.message,'Error: Synthetic crash [text]');assert.equal(auto.page,'updates');assert.match(auto.app_version,/^0\.2\.0/);
 pass('switched-off notices on a phone, server returns no travel, crash captured with page and version');
 for(const f of ['travel','announcements','availability','push','scores'])must(await flip(admin,f,true),'on');
 await q.evaluate(()=>window.dispatchEvent(new Event('online')));await q.locator('.toast',{hasText:'Travel and logistics: back on.'}).waitFor();
 await q.reload();await dismiss(q);await go(q,'Logistics');await q.getByRole('button',{name:/^Your travel/}).click();await q.getByText('Synthetic player trip').first().waitFor({timeout:20000});pass('switching back on restores the content');
 // Shared device: signing out in another tab closes view-as, and the next person starts on Overview.
 await p.getByRole('button',{name:'View as '+player.name+', read-only'}).first().click();await banner.waitFor();
 const tab=await a.ctx.newPage();await tab.goto(app);await dismiss(tab);await tab.getByRole('button',{name:'Sign out'}).click();
 await banner.waitFor({state:'detached'});await tab.close();
 await p.getByLabel('Email address',{exact:true}).fill(player.email);await p.getByLabel('Password',{exact:true}).fill(password);await p.getByRole('button',{name:'Sign in',exact:true}).click();
 await dismiss(p);await p.getByRole('heading',{level:1}).first().waitFor();assert.equal(await p.getByRole('heading',{name:'Manage team access'}).count(),0);
 pass('signing out elsewhere closes view-as, and the next person does not land on a blank page');
 assert.deepEqual(a.faults,[]);assert.deepEqual(b.faults.filter(x=>!x.includes('Synthetic crash')),[]);
}catch(e){if(shots)for(const [i,x] of (browser?.contexts()||[]).flatMap(c=>c.pages()).entries())await x.screenshot({path:`${shots}/failed-${i}.png`}).catch(()=>{});throw e;}finally{await browser?.close();server.kill('SIGTERM');}
console.log('PASS: admin tools on real local Auth, REST, edge functions and browser.');
