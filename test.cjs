const {chromium} = require('playwright');
const {gzipSync} = require('node:zlib');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');

(async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({viewport:{width:375,height:810}});
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(process.argv[2] || pathToFileURL('docs/index.html').href);
    page.on('request', r => errors.push(r.url()));
    await page.click('#sample');
    const xml = await page.inputValue('textarea');
    const report = page.locator('article');
    assert.match(await report.innerText(), /90 messages · 84 DMARC pass · 6 DMARC fail/);
    assert.match(await page.locator('tr').nth(1).innerText(), /fail\s+pass\s+pass · example.net/);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const legacy = xml.replace(/ xmlns="[^"]+"/,'').replace('2001:db8::1','192.0.2.8')
      .replace('>pass</disposition>', '>none</disposition>').replace('Sample receiver','&lt;img src=x&gt;');
    const read = async text => {
      await page.fill('textarea',text);
      await page.click('#read');
    };
    await read(legacy);
    assert.equal(await page.locator('td:first-child').count(),2);
    assert.equal(await page.locator('img').count(),0);
    assert.match(await report.innerText(), /<img src=x>/);
    for (const bad of ['<!DOCTYPE feedback>'+xml,xml.slice(0,-3),xml.replace('84','-1'),
      xml.replace('84','9007199254740991'),xml.replace('<count>', '<count>1</count><count>'),
      xml.replace('>fail</spf>', '>unknown</spf>'), 'x'.repeat(10485761)]) {
      await read(bad);
      assert(await report.isHidden(),bad.slice(-50));
      assert(await page.innerText('[role=status]'));
    }
    async function file(name,buffer,ok) {
      await page.setInputFiles('input',{name,mimeType:'application/octet-stream',buffer});
      await page.click('#read');
      await page.waitForSelector(ok ? 'article' : '[role=status]:not(:empty)');
      assert.equal(await report.isVisible(),ok);
    }
    await file('report.xml',Buffer.from(legacy),true);
    await file('report.xml.gz',gzipSync(xml),true);
    await file('bad.gz',Buffer.from(xml),false);
    await file('large.xml',Buffer.alloc(5242881),false);
    await file('large.gz',gzipSync(Buffer.alloc(10485761)),false);
    assert.deepEqual(errors,[]);
    console.log('PASS: sample, alignment, legacy rows, mobile width, inert text, invalid reports, XML, gzip, limits, no network during analysis');
  } finally { await browser.close(); }
})().catch(e => {console.error(e);process.exitCode=1});

