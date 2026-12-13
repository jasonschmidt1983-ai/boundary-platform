// Runs only against an ephemeral local Supabase stack. No hosted keys or test data.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHmac,randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

const env=Object.fromEntries(readFileSync(process.argv[2],'utf8').split(/\r?\n/).flatMap(line=>{
 const match=line.match(/^([A-Z_]+)=(.*)$/);
 return match?[[match[1],match[2].replace(/^"(.*)"$/,'$1')]]:[];
}));
function localOnly(value,protocol,port){
 const u=new URL(value);
 assert.equal(u.protocol,protocol);assert.ok(['127.0.0.1','localhost','[::1]'].includes(u.hostname),'Refusing non-local test endpoint');assert.equal(u.port,String(port));
 return u.toString();
}
const api=localOnly(env.API_URL,'http:',54321);
const db=localOnly(env.DB_URL,'postgresql:',54322);
const anon=env.ANON_KEY||env.PUBLISHABLE_KEY, service=env.SERVICE_ROLE_KEY||env.SECRET_KEY;
assert.ok(anon&&service,'Missing local Supabase keys');
const options={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}};
const privileged=createClient(api,service,options);
const workspace='a0402700-0000-4000-8000-000000000001';
const other='a0402700-0000-4000-8000-000000000099';
const password='Synthetic-only-'+randomBytes(16).toString('hex')+'!9a';
function sql(query){execFileSync('psql',[db,'-X','-v','ON_ERROR_STOP=1','-q','-c',query],{stdio:'pipe'});}
function must(result,label){if(result.error)throw Error(label+': '+(result.error.code||result.error.name||'request failed'));return result.data;}
const schema=[
 'supabase/schema.sql',
 'supabase/migrations/20261128114000_security_hardening.sql',
 'supabase/migrations/20261129_push_roles_match_run_sheets.sql',
 'supabase/migrations/20261129b_travel_itineraries.sql',
 'supabase/migrations/20261129c_accessibility_feedback.sql',
 'supabase/migrations/20261130012500_travel_workspace_consistency.sql',
 'supabase/migrations/20261130_link_squad_accounts.sql',
 'supabase/migrations/20261201_availability.sql',
 'supabase/migrations/20261211120000_announcement_reads.sql'
];
for(const path of schema)execFileSync('psql',[db,'-X','-v','ON_ERROR_STOP=1','-q','-f',path],{stdio:'inherit'});
sql("grant select on public.workspaces,public.memberships,public.member_contacts to authenticated; notify pgrst,'reload schema';");
const accounts={};
for(const role of ['admin','player','manager']){
 const email=role+'@boundary-test.invalid';const user=must(await privileged.auth.admin.createUser({email,password,email_confirm:true}),'Create synthetic account').user;
 sql("insert into public.memberships(user_id,workspace_id,role,display_name) values ('"+user.id+"','"+workspace+"','"+role+"','Synthetic "+role+"');");
 accounts[role]={id:user.id,email};
}
function code(secret,now=Date.now()){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,buffer=0;const bytes=[];
 for(const char of secret.toUpperCase().replace(/=+$/,'')){
  const n=alphabet.indexOf(char);assert.ok(n>=0,'Invalid TOTP secret encoding');
  buffer=(buffer<<5)|n;bits+=5;if(bits>=8){bits-=8;bytes.push((buffer>>bits)&255);}
 }
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(now/30000)));
 const digest=createHmac('sha1',Buffer.from(bytes)).update(counter).digest();
 const i=digest.at(-1)&15;return String((digest.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,'0');
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const lastVerifiedWindow=new Map();
async function verify(client,factor,secret){
 // Avoid crossing a TOTP window during the verification request.
 if(lastVerifiedWindow.get(factor)===Math.floor(Date.now()/30000)||Date.now()%30000>26000)await delay(31000-Date.now()%30000);
 const challenge=must(await client.auth.mfa.challenge({factorId:factor}),'MFA challenge');
 const now=Date.now();
 must(await client.auth.mfa.verify({factorId:factor,challengeId:challenge.id,code:code(secret,now)}),'MFA verify');
 lastVerifiedWindow.set(factor,Math.floor(now/30000));
 assert.equal(must(await client.auth.mfa.getAuthenticatorAssuranceLevel(),'Assurance').currentLevel,'aal2');
}

const {spawn}=await import('node:child_process');const {chromium}=await import('playwright');
const origin='http://127.0.0.1:4173';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4173','--strictPort'],{env:{...process.env,VITE_SUPABASE_URL:api,VITE_SUPABASE_ANON_KEY:anon,VITE_REQUIRE_ADMIN_MFA:'false'},stdio:'ignore'});
let browser;
async function clickCode(page,secret){if(Date.now()%30000>25000)await delay(31000-Date.now()%30000);await page.getByLabel('Six-digit authenticator code',{exact:true}).fill(code(secret));await page.getByRole('button',{name:'Verify code',exact:true}).click();await page.getByText('Authenticator verified successfully.',{exact:true}).waitFor({timeout:15000});}
try{
 let started=false;for(let i=0;i<80;i++){try{if((await fetch(origin)).ok){started=true;break;}}catch{}await delay(250);}assert.ok(started,'Local Vite not ready');
 browser=await chromium.launch({headless:true});
 for(const role of ['admin','player','manager']){
  const ctx=await browser.newContext({viewport:{width:1200,height:900},serviceWorkers:'block'});
  try{
   await ctx.route('**/*',r=>[origin,new URL(api).origin].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
   await ctx.addInitScript(uid=>localStorage.setItem('boundary-welcomed-'+uid,'1'),accounts[role].id);
   const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin);await page.getByLabel('Email address',{exact:true}).fill(accounts[role].email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();
   const nav=page.getByRole('navigation',{name:'Main navigation'});await nav.waitFor({timeout:30000});
   if(role==='player'){assert.equal(await nav.getByRole('button',{name:'Manage access'}).count(),0);}
   else{
    await nav.getByRole('button',{name:'Manage access',exact:true}).click();
    if(role==='manager')assert.equal(await page.getByRole('heading',{name:'Account security',exact:true}).count(),0);
    else{
     const panel=page.getByRole('region',{name:'Account security',exact:true});await panel.waitFor({timeout:20000});
     await panel.getByRole('button',{name:'Set up two-step verification'}).click();
     await panel.getByLabel('Confirm your Boundary password').fill(password+'wrong');
     await panel.getByRole('button',{name:'Continue securely'}).click();
     await panel.getByText('Could not complete this step.',{exact:false}).waitFor({timeout:20000});
     assert.equal(await panel.getByLabel('Manual setup key').count(),0);
     await panel.getByLabel('Confirm your Boundary password').fill(password);
     await panel.getByRole('button',{name:'Continue securely'}).click();
     await panel.getByRole('button',{name:'Set up primary authenticator'}).click();
     const primary=await panel.getByLabel('Manual setup key').inputValue();assert.ok(primary.length>10);
     // Simulate mobile browser eviction: the in-memory session and key are gone.
     await page.reload();
     const resumed=page.getByRole('region',{name:'Account security',exact:true});
     await resumed.getByLabel('Confirm your Boundary password').fill(password);
     await resumed.getByRole('button',{name:'Continue securely'}).click();
     await resumed.getByRole('button',{name:/Continue Boundary primary/}).click();
     assert.equal(await resumed.getByLabel('Manual setup key').count(),0,'Seed must not persist');
     await clickCode(resumed,primary);
     await panel.getByRole('heading',{name:'Verified authenticators: 1 of 2'}).waitFor();
     await panel.getByRole('button',{name:'Set up backup authenticator'}).click();
     const backup=await panel.getByLabel('Manual setup key').inputValue();assert.ok(backup!==primary);
     await clickCode(panel,backup);
     await panel.getByRole('heading',{name:'Verified authenticators: 2 of 2'}).waitFor();
     await panel.getByRole('button',{name:'Close security setup'}).click();
     // Separate in-memory client must not sign out the normal app session.
     assert.equal(await nav.getByRole('button',{name:'Manage access',exact:true}).count(),1);
     await panel.getByRole('button',{name:'Set up two-step verification'}).click();await panel.getByLabel('Confirm your Boundary password').fill(password);await panel.getByRole('button',{name:'Continue securely'}).click();
     const choice=panel.getByLabel('Choose authenticator to verify');await choice.waitFor();const backupOption=await choice.locator('option').filter({hasText:'Boundary backup'}).getAttribute('value');await choice.selectOption(backupOption);
     await delay(31000-Date.now()%30000);await clickCode(panel,backup);
     await panel.getByRole('button',{name:'Close security setup'}).click();
     assert.equal(await page.evaluate(({primary,backup})=>[localStorage,sessionStorage].some(s=>Object.keys(s).some(k=>{const v=s.getItem(k)||'';return k.includes('boundary-security-setup-')||v.includes(primary)||v.includes(backup);})),{primary,backup}),false,'Setup secret or session persisted');
     console.log('PASS administrator setup: primary, backup and fresh recovery; normal session retained');
    }
   }
   assert.deepEqual(errors,[],'Browser error '+role);
  }finally{await ctx.close();}
 }
}finally{await browser?.close();server.kill('SIGTERM');}
