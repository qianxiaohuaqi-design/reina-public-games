// Run only against the local preview, which owns a temporary accounts database.
import { chromium } from 'playwright-core';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';

const base = new URL(process.argv[2] || 'http://127.0.0.1:18427/');
assert(base.protocol === 'http:' && base.hostname === '127.0.0.1' && !base.username && !base.password);
const browser = await chromium.launch({
  channel: process.env.CHROME_PATH ? undefined : 'chrome',
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--enable-unsafe-swiftshader','--mute-audio']
});
try {
  const page = await browser.newPage({ viewport:{width: 1080, height: 760} });
  await page.route('**/*', route => new URL(route.request().url()).origin === base.origin ? route.continue() : route.abort());
  const user = 'play' + randomBytes(7).toString('hex');
  const pass = randomBytes(16).toString('hex');
  const open = () => page.click('#playerAccount');
  const check = () => page.locator('#playerLogout').waitFor({state:'visible'});
  await page.goto(base.href, { waitUntil: 'domcontentloaded' });
  await open();
  await page.click('#accountRegister');
  await page.fill('#playerName', user);
  await page.fill('#playerPass', pass);
  await page.fill('#playerConfirm', pass + '!');
  await page.click('#playerSubmit');
  assert.match(await page.innerText('#playerError'),/不一致/);
  await page.fill('#playerConfirm', pass);
  await page.click('#playerSubmit');
  await check();
  assert.equal(await page.innerText('#playerIdentity'), user);
  const verified = page.waitForResponse(r=>new URL(r.url()).pathname === '/api/auth/me');
  await page.reload({waitUntil:'domcontentloaded'});
  assert.equal((await verified).status(),200);
  await open();
  await check();
  await page.click('#playerLogout');
  await page.fill('#playerName', user);
  await page.fill('#playerPass', pass);
  await page.click('#playerSubmit');
  await check();
  const linked = page.waitForResponse(r=>new URL(r.url()).pathname === '/draw/auth/hub');
  await page.goto(new URL('/draw/', base).href);
  const profile = await (await linked).json();
  assert.equal((profile.data || profile).user.uid, 'hub_' + user);
  await page.goto(base.href,{waitUntil:'domcontentloaded'});
  await open();
  await check();
  await page.click('#playerLogout');
  await page.locator('#accountRegister').waitFor({state:'visible'});
  console.log('PASS registration, reload, sign out, sign in and linked draw profile');
} finally {
  await browser.close();
}