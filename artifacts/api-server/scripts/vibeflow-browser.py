"""Browser half of vibeflow-lab. Only the IdP and unrelated product feeds are fixtures."""
import os,json,sys,time,re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
root=(Path(__file__).resolve().parents[2]/'vibeguard/dist/public').resolve()
origin,uid,code=sys.argv[1:4]
assert re.fullmatch('http://127.0.0.1:[0-9]+',origin)
user=dict(id=uid,email='dev@example.invalid',user_metadata={'full_name':'Lab'},app_metadata={'provider':'email'},identities=[])
session=dict(user=user,access_token=uid,refresh_token='fixture',expires_at=int(time.time())+3600,token_type='bearer')
site='https://workspace.test'
errors=[]
def route(r):
    u=urlsplit(r.request.url)
    if u.hostname=='fixture.supabase.co':
        return r.fulfill(json=[dict(owner=uid,plan='free',scans_used=0,scans_limit=1)] if u.path=='/rest/v1/usage' else user)
    if u.hostname!='workspace.test':return r.abort()
    if u.path.startswith('/api/foxy/'):
        assert r.request.headers.get('authorization')=='Bearer '+uid
        return r.fulfill(response=r.fetch(url=origin+u.path[4:],max_redirects=0))
    if u.path=='/api/protection':return r.fulfill(json={'repositories':[]})
    if u.path.startswith('/api/'):return r.fulfill(status=404,json={})
    f=(root/u.path.lstrip('/')).resolve()
    return r.fulfill(path=f if f.is_relative_to(root) and f.is_file() else root/'index.html')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'))
    page=browser.new_page()
    page.set_default_timeout(10000)
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.route('**/*',route)
    page.add_init_script("localStorage.setItem('sb-fixture-auth-token',"+json.dumps(json.dumps(session))+")")
    if code!='dashboard':
        page.goto(site+'/settings#foxy-account')
        page.locator('#foxy-code').fill(code)
        def approve(dialog):
            if all(s in dialog.message for s in (code,'linux',user['email'])):dialog.accept()
            else:dialog.dismiss()
        page.on('dialog',approve)
        page.get_by_role('button',name='Connect terminal').click()
        page.get_by_text('Approved.',exact=False).wait_for()
    else:
        page.goto(site+'/workspace')
        section=page.locator('.vf-panel')
        section.wait_for()
        assert section.locator('[role=progressbar]').count()==2
        assert section.get_by_text('1 local recheck recorded').count()==1
        assert section.get_by_text('47 scans',exact=True).count()==1
        assert section.get_by_text('4 rechecks left',exact=False).count()==1
        for width in [360,768,1440]:
            page.set_viewport_size(dict(width=width,height=900))
            for theme in ['light','dark']:
                page.evaluate("dark=>document.documentElement.classList.toggle('dark',dark)",theme=='dark')
                assert section.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
                if os.getenv('VF_SCREEN'):
                    section.screenshot(path=os.environ['VF_SCREEN']+'/'+theme+str(width)+'.png')
        section.locator('summary').first.click()
        section.get_by_text('Foxy · verification').wait_for()
        section.locator('summary').last.click()
        section.locator('[name=reserve]').fill('3')
        section.get_by_role('button',name='Save preferences').click()
        section.get_by_text('Preferences saved.').wait_for()
        # The real API must reflect the reserve, without a page reload.
        section.get_by_text('46 scans',exact=True).wait_for()
        page.route('**/api/foxy/devices',lambda route:route.fulfill(status=503,json={}))
        section.get_by_role('button',name='Refresh usage').click()
        page.get_by_text('Usage and devices unavailable.',exact=False).wait_for()
        assert page.get_by_role('progressbar').count()==0
        page.unroute('**/api/foxy/devices')
        page.get_by_role('button',name='Retry',exact=True).first.click()
        section.wait_for()
        for destination,selector in [('foxy','.vf-energy'),('pulls','.vf-strip')]:
            page.goto(site+'/workspace/'+destination)
            page.locator(selector).first.wait_for()
    assert not errors,errors
    browser.close()
