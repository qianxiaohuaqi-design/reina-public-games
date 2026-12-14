// Local integration only. Run with tools/preview.py PORT, temporary DB.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
const base = new URL(process.argv[2] || 'http://127.0.0.1:18427/');
assert(base.protocol === 'http:' && base.hostname==='127.0.0.1' && !base.username && !base.password);
const mod = process.env.PLAYWRIGHT_MODULE || 'playwright-core';
const { chromium } = await import(isAbsolute(mod) ? pathToFileURL(mod).href : mod);
const browser=await chromium.launch({channel:process.env.CHROME_PATH ? undefined : 'chrome', executablePath:process.env.CHROME_PATH || undefined,
  args:['--enable-unsafe-swiftshader','--disable-background-networking','--disable-sync']});
try {
  for(const scenario of ['expired','clean','valid','unavailable']) {
    const context=await browser.newContext({serviceWorkers:'block'});
    const requests=[];
    const page=await context.newPage();
    await page.route('**/*', async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==base.origin)return route.abort();
      if(url.pathname.includes('/auth/'))requests.push(url.pathname);
      if(scenario==='unavailable' && url.pathname==='/draw/auth/hub'){
        return route.fulfill({status:503,json:{msg:'unavailable'}});
      }
      return route.continue();
    });
    let legacy={username:'expiredguest',role:'player',token:'invalid'};
    if(scenario==='valid'||scenario==='unavailable'){
      const username='local'+randomBytes(5).toString('hex');
      const res=await context.request.post(base.origin+'/api/auth/register',{maxRedirects:0,
        data:{username,nickname:'测试陶匠',password:randomBytes(14).toString('hex')}});
      assert(res.ok(),'Temporary registration failed');
      const info=await res.json();
      assert(info.ok && info.token);
      legacy={username,role:'player',token:info.token,nickname:'测试陶匠'};
    }
    if(scenario!=='clean')await page.addInitScript(auth=>{
      if(location.pathname==='/')localStorage.setItem('reina_public_hub_v1',JSON.stringify({auth}));
    },legacy);
    const verification = scenario === 'clean' ? null : page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auth/me');
    await page.goto(base.href);
    if (verification) assert.equal((await verification).status(),scenario==='expired'?401:200);
    if (scenario==='expired') await page.waitForFunction(()=>!localStorage.getItem('reina_public_hub_v1'));
    await page.locator('#stageLoading.is-hidden').waitFor({state:'attached'});
    assert.deepEqual(requests,scenario==='clean'?[]:['/api/auth/me']);
    await page.click('#launchGame');
    await page.waitForURL(base.origin+'/draw/');
    if(scenario==='unavailable'){
      await page.getByText('连接失败',{exact:false}).first().waitFor({timeout:6500});
      assert(!requests.includes('/draw/auth/guest'));
    }else {
      await page.waitForFunction(()=>document.body.innerText.includes('实时联机') &&
        !!sessionStorage.getItem('auth_bound_uid'),null,{timeout:7000});
      const expected= scenario==='valid' ? 'hub_'+legacy.username : 'guest';
      assert(await page.evaluate(scope=>JSON.parse(sessionStorage.getItem('auth_bound_uid')).endsWith('|'+scope),expected));
      assert.equal(requests.includes('/draw/auth/guest'),scenario!=='valid');
    }
    if(scenario==='valid'||scenario==='unavailable')assert(await page.evaluate(auth=>JSON.stringify({auth})===localStorage.getItem('reina_public_hub_v1'),legacy));
    assert.equal(requests.includes('/draw/auth/hub'),scenario==='valid'||scenario==='unavailable');
    assert.deepEqual(requests.filter(p=>p.startsWith('/api/auth/')),scenario==='clean'?[]:['/api/auth/me']);
    console.log('OK entry',scenario);
    await context.close();
  }
} finally { await browser.close(); }

