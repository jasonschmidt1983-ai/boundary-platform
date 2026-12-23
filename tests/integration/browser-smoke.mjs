import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright';
const app='http://127.0.0.1:4173/';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
export async function runBrowserSmoke({api,anon,accounts,password,expectedNumbers,otherNumber}){
 const endpoint=new URL(api);
 assert.equal(endpoint.protocol,'http:');assert.equal(endpoint.hostname,'127.0.0.1');assert.equal(endpoint.port,'54321');
 const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','4173','--strictPort'],{env:{...process.env,VITE_SUPABASE_URL:api,VITE_SUPABASE_ANON_KEY:anon,VITE_REQUIRE_ADMIN_MFA:'true'},stdio:'ignore'});
 let browser;
 try{
  let started=false;
  for(let i=0;i<80;i++){try{if((await fetch(app)).ok){started=true;break;}}catch{}await wait(250);}
  assert.ok(started,'Local browser test server did not start');
  browser=await chromium.launch({headless:true});
  for(const [role,width] of [['assigned',390],['unassigned',390],['coach',1200],['manager',1200]]){
   const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
   try{
    // Never allow the browser to contact production or a third-party host.
    await ctx.route('**/*',route=>{
     const u=new URL(route.request().url());
     return u.origin===new URL(app).origin||u.origin===endpoint.origin?route.continue():route.abort();
    });
    await ctx.addInitScript(uid=>{localStorage.setItem('boundary-welcomed-'+uid,'1');},accounts[role].id);
    const page=await ctx.newPage();const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(app);
    const logo=page.locator('.club-lockup-logo');await logo.waitFor();await logo.evaluate(img=>img.decode());
    const loginBox=await logo.boundingBox(),lockupBox=await page.locator('.club-lockup').boundingBox();assert.ok(Math.abs(loginBox.x+loginBox.width/2-lockupBox.x-lockupBox.width/2)<2,'Login logo not centred');assert.ok(Math.abs(loginBox.width-loginBox.height)<2,'Login logo frame not square');
    await page.getByLabel('Email address',{exact:true}).fill(accounts[role].email);
    await page.getByLabel('Password',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Sign in',exact:true}).click();
    const update=page.getByRole('dialog',{name:"What's new in Boundary",exact:true});await update.waitFor({timeout:30000});
    assert.equal(await update.getByText('Administration',{exact:true}).count(),0);
    assert.equal(await update.getByText('Team selection',{exact:true}).count(),role==='coach'?1:0);
    await update.getByRole('button',{name:'Got it',exact:true}).click();
    await update.waitFor({state:'hidden'});
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('boundary-release-seen-v1:')).length),1);
    // At mobile widths the collapsed sidebar is not in the accessibility tree.
    // Wait for the signed-in navigation button, then open the sidebar.
    if(width<600){const menu=page.getByRole('button',{name:'Open navigation'});await menu.waitFor({state:'visible',timeout:30000});await menu.click();}
    await page.getByRole('navigation',{name:'Main navigation'}).waitFor({state:'visible',timeout:30000});
    const mark=page.locator('.sidebar .club-mark'),brandCopy=page.locator('.sidebar .brand>div');await mark.evaluate(img=>img.decode());const mb=await mark.boundingBox(),cb=await brandCopy.boundingBox();assert.ok(Math.abs(mb.width-mb.height)<2,'Sidebar logo frame not square');assert.ok(Math.abs(mb.y+mb.height/2-cb.y-cb.height/2)<2,'Sidebar logo not aligned with title');
    if(width<600){const mobileMark=page.locator('.topbar-mark');await mobileMark.evaluate(img=>img.decode());const tb=await mobileMark.boundingBox();assert.ok(tb&&Math.abs(tb.width-tb.height)<2,'Mobile logo not square');}
    await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Logistics',exact:true}).click();
    const travelPanel=page.getByRole('region',{name:'Your travel',exact:true});
    await travelPanel.waitFor({state:'visible',timeout:30000});
    if(role==='assigned'){
      const itin=travelPanel.getByRole('article',{name:'Synthetic itinerary',exact:true});
      await itin.waitFor({state:'visible',timeout:20000});
      await itin.getByText('Sat, 9 Jan 2027',{exact:true}).waitFor();
    }else assert.equal(await travelPanel.getByRole('article',{name:'Synthetic itinerary',exact:true}).count(),0,'Private itinerary/date exposed');
    const panel=page.locator('.room-panel');
    await panel.waitFor({state:'visible',timeout:30000});
    if(role==='unassigned'){
     await panel.getByText('No published room allocation is available for you.',{exact:true}).waitFor({timeout:20000});
     assert.equal(await panel.locator('.room-card').count(),0);
    }else{
     await panel.getByText(expectedNumbers[role],{exact:false}).first().waitFor({timeout:20000});
     const body=await panel.innerText();
     if(role==='assigned'){assert.equal(await panel.locator('.room-card').count(),1);assert.ok(!body.split(/\s+/).includes(otherNumber),'Previous room leaked in player interface');}
     if(role==='coach'){assert.equal(await panel.locator('.room-card').count(),2);assert.ok(!body.split(/\s+/).includes(otherNumber),'Coach sees another room number');}
     if(role==='manager'){assert.equal(await panel.locator('.room-card').count(),2);assert.ok(body.split(/\s+/).includes(otherNumber),'Manager cannot view all room numbers');}
    }
    // Named scope must show the same authorised records; unassigned scope must hide linked stays.
    const scope=page.getByLabel('View tournament',{exact:true});
    if(await scope.count()){
      await scope.selectOption({label:'Synthetic NCIC'});
      const scoped=page.locator('.room-panel');
      if(role==='unassigned')await scoped.getByText('No published room allocation is available for you.',{exact:true}).waitFor({timeout:20000});
      else await scoped.getByText(expectedNumbers[role],{exact:false}).first().waitFor({timeout:20000});
      await scope.selectOption('unassigned');
      await scoped.getByText(role==='coach'||role==='manager'?'No accommodation stays yet.':'No published room allocation is available for you.',{exact:true}).waitFor({timeout:20000});
      assert.equal(await scoped.locator('.room-card').count(),0);
      await scope.selectOption('all');
      if(role!=='unassigned')await scoped.getByText(expectedNumbers[role],{exact:false}).first().waitFor({timeout:20000});
    }
    assert.equal(await panel.getByRole('button',{name:'Add accommodation'}).count(),0);
    assert.equal(await panel.getByRole('button',{name:/Edit allocation/}).count(),0);
    assert.equal(await page.getByRole('navigation',{name:'Main navigation'}).getByRole('button',{name:'Manage access'}).count(),0);
    assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('boundary-cache-')).some(k=>/hotel_room_number|812-A|Synthetic stay/.test(localStorage.getItem(k)||''))),false,'Room data persisted in fixture cache');
    if(width<600)await page.getByRole('button',{name:'Open navigation'}).click();
    const nav=page.getByRole('navigation',{name:'Main navigation'});
    const names=await nav.getByRole('button').allTextContents();
    assert.deepEqual(names.map(x=>x.trim()),['Overview','Matches','Squad','Training & events','Game day','Logistics','Announcements','Accessibility',"What's new"]);
    await nav.getByRole('button',{name:"What's new",exact:true}).click();
    await page.getByRole('heading',{name:'Release history',exact:true}).waitFor();
    assert.equal(await page.getByText('Administration',{exact:true}).count(),0);
    if(width<600)await page.getByRole('button',{name:'Open navigation'}).click();
    await nav.getByRole('button',{name:'Game day',exact:true}).click();
    await page.getByRole('heading',{name:'Game day',exact:true}).waitFor({timeout:10000});
    const gameViews=page.getByRole('group',{name:'Game day view'});
    await gameViews.getByRole('button',{name:'Full run sheet',exact:true}).click();
    await page.getByRole('heading',{name:'Standard run sheet',exact:true}).waitFor({timeout:10000});
    assert.equal(await page.getByRole('button',{name:'Add step',exact:true}).count(),0);
    await gameViews.getByRole('button',{name:'Today',exact:true}).click();
    assert.equal(await gameViews.getByRole('button',{name:'Today',exact:true}).getAttribute('aria-pressed'),'true');
    if(role==='assigned'){
     const {ACTIVITY_KEY}=await import('../../src/sessionPrivacy.js');
     await page.evaluate(k=>localStorage.setItem(k,String(Date.now()-16*60*1000)),ACTIVITY_KEY);
     await page.reload();
     await page.getByRole('heading',{name:'Boundary is locked'}).waitFor({timeout:20000});
     assert.equal(await page.locator('.room-panel').count(),0);
    }
    assert.deepEqual(errors,[],'Uncaught browser exception for '+role);
    console.log('PASS browser role: '+role);
   }finally{await ctx.close();}
  }
 }finally{await browser?.close();server.kill('SIGTERM');}
}
