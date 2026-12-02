"""Capture actual browser evidence and measured checks for both visual studies."""
import json
import hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'evidence'
OUT.mkdir(exist_ok=True)
results=[]
with sync_playwright() as p:
    browser=p.chromium.launch(headless=True,executable_path=r'C:\Program Files\Google\Chrome\Application\chrome.exe')
    for study in ('intaglio','raking-light'):
        for label,w,h in (('desktop',1440,900),('mobile',390,844)):
            page=browser.new_page(viewport={'width':w,'height':h},device_scale_factor=1)
            errors=[]
            page.on('pageerror',lambda exc:errors.append(str(exc)))
            page.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
            url=f'http://127.0.0.1:8765/{study}.html'
            for frame in ('initial','climax','settled'):
                page.goto(f'{url}?frame={frame}',wait_until='networkidle')
                page.screenshot(path=str(OUT/f'{study}-{label}-{frame}.png'))
                state=page.locator('#opening').get_attribute('data-phase')
                assert state==frame,(study,label,frame,state)
            for view,selector in (('hero','#landing'),('workspace','#workspace')):
                page.goto(f'{url}?frame=settled',wait_until='networkidle')
                page.locator(selector).screenshot(path=str(OUT/f'{study}-{label}-{view}-full.png'))
                page.evaluate('(s)=>window.scrollTo(0,document.querySelector(s).offsetTop)',selector)
                page.screenshot(path=str(OUT/f'{study}-{label}-{view}.png'))
            page.get_by_role('button',name='View source provenance').click()
            drawer_visible=page.locator('.drawer').is_visible()
            page.get_by_role('button',name='Request human approval').click()
            review_text=page.locator('.review-state').inner_text()
            page.get_by_role('button',name='Replay').click()
            replay_initial=page.locator('#opening').get_attribute('data-phase')=='initial'
            page.get_by_role('button',name='Skip opening').click()
            skip_settled=page.locator('#opening').get_attribute('data-phase')=='settled'
            overflow=page.evaluate('document.documentElement.scrollWidth > innerWidth')
            h1=page.locator('h1').evaluate('(e)=>({font:getComputedStyle(e).fontSize,rect:e.getBoundingClientRect().toJSON()})')
            page.emulate_media(reduced_motion='reduce')
            page.goto(url,wait_until='networkidle')
            reduced_phase=page.locator('#opening').get_attribute('data-phase')
            page.screenshot(path=str(OUT/f'{study}-{label}-reduced.png'))
            results.append({'study':study,'viewport':label,'width':w,'height':h,'captured':['initial','climax','settled','hero','workspace','hero-full','workspace-full','reduced'],'phase_frames':True,'console_errors':errors,'horizontal_overflow':overflow,'h1':h1,'h1_fits_width':h1['rect']['right']<=w,'provenance_opens':drawer_visible,'review_interaction':review_text,'replay_resets':replay_initial,'skip_settles':skip_settled,'reduced_motion_phase':reduced_phase})
            page.close()
    # Timed motion check, independent of fixed-frame capture.
    page=browser.new_page(viewport={'width':1440,'height':900})
    for study in ('intaglio','raking-light'):
        page.goto(f'http://127.0.0.1:8765/{study}.html',wait_until='domcontentloaded')
        samples=[]
        for pause in (0,900,1400,2800):
            if pause: page.wait_for_timeout(pause)
            samples.append(float(page.evaluate('document.documentElement.dataset.progress')))
        assert all(a<=b for a,b in zip(samples,samples[1:])),samples
        assert samples[-1]>=.95,samples
        for row in results:
            if row['study']==study: row['timed_progress_samples']=samples
    browser.close()
assets=[]
for path in sorted((ROOT/'assets').glob('document-*.png')):
    assets.append({'path':str(path.relative_to(ROOT)).replace('\\','/'),'size':list(Image.open(path).size),'sha256':hashlib.sha256(path.read_bytes()).hexdigest()})
report={'schema':'mortgage-visual-acceptance/v1','source':'Executed installed Chrome via Playwright','synthetic_scenario':{'box_a_breach_usd':495,'ten_percent_bucket_excess_usd':120,'lender_cure_usd':615,'separate_finance_charge_understatement_usd':495,'release':'HELD for human approval','separate_regression_title_fee_usd':[1261,800]},'blender':{'version':'5.2.5 LTS','device':'NVIDIA GeForce RTX 5090 Laptop GPU / OptiX','render_assets':assets},'results':results,'all_passed':all(not r['console_errors'] and not r['horizontal_overflow'] and r['h1_fits_width'] and r['provenance_opens'] and r['replay_resets'] and r['skip_settles'] and r['reduced_motion_phase']=='settled' and r['phase_frames'] for r in results)}
(OUT/'acceptance.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps({'all_passed':report['all_passed'],'results':[{k:v for k,v in r.items() if k in ('study','viewport','console_errors','horizontal_overflow','reduced_motion_phase','timed_progress_samples')} for r in results]},indent=2))
