"""Run after the fixture Vite build specified in dashboard-smoke.py. No external requests."""
import json
import os
import time
from pathlib import Path
from urllib.parse import urlparse,parse_qs
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]/'dist'
site='https://workspace.test'
uid='00000000-0000-4000-8000-000000000001'
user=dict(id=uid,email='faiz@example.test',user_metadata={'full_name':'Faiz'},app_metadata={'provider':'email'},identities=[])
session=dict(user=user,access_token='test-only',refresh_token='test',expires_at=int(time.time())+3600,token_type='bearer')
repos=['Example/Shop-Site','Example/'+'long-name-'*8+'backend-api']
sha='a'*40
now=time.strftime('%Y-%m-%dT%H:%M:%S.000Z',time.gmtime())
run=dict(id='abcd0000-0000-4000-8000-000000000001',sha=sha,kind='pull_request',pr=124,total=2,recorded=2,outcome='failure',created=now)
runs=[run,dict(run,id='abcd0000-0000-4000-8000-000000000002',kind='baseline',pr=None,outcome='unconfirmed')]
items=[dict(n=i,path=path,rule=rule,severity=sev,line=42,state='open',version=0,updated=now) for i,(path,rule,sev) in enumerate([
 ('src/api/orders.ts','unauthenticated_write','High'),('src/session.ts','cookie_insecure','Medium')])]
catalog=[dict(id=x['rule'],name=t) for x,t in zip(items,['Unauthenticated database writes','Cookie Secure disabled'])]
config=dict(policy=dict(block=[],memory='default',exceptions=[]),version=0,cadence='off',due=None)
activity=[dict(items[0],action='recheck',created=now,run=run['id'],pr=124,sha=sha)]
errors=[]
broken=False
missing_history=False
score_case=None
# Both the initial project list and activity polling supply the current score.
def project_fixture(repo):
    score=score_case[0] if score_case else dict(lastScore=86,highCount=1,mediumCount=1,lastEvent='pull_request')
    return dict(repo=repo,repoUrl='https://github.com/'+repo,status='protected',
                lastSha=sha,lastEventAt=now,criticalCount=0,**score)
def route(r):
    global config
    u=urlparse(r.request.url)
    if u.hostname=='fixture.supabase.co':
        return r.fulfill(json=[dict(owner=uid,plan='free',scans_used=1,scans_limit=1)] if u.path=='/rest/v1/usage' else user)
    if u.hostname!='workspace.test': return r.abort()
    if not u.path.startswith('/api/'):
        f=root/'public'/u.path.lstrip('/')
        return r.fulfill(path=f if f.is_file() and f.resolve().is_relative_to((root/'public').resolve()) else root/'public/index.html')
    assert r.request.headers.get('authorization')=='Bearer test-only'
    if u.path=='/api/protection':
        return r.fulfill(json=dict(repositories=[project_fixture(p) for p in repos]))
    if u.path=='/api/github/token/status':return r.fulfill(json=dict(connected=False))
    if u.path=='/api/github/app/repos':return r.fulfill(json=[dict(fullName=p) for p in repos])
    if u.path=='/api/foxy/account':return r.fulfill(json=dict(active=True,used=18,limit=50))
    if u.path=='/api/foxy/devices':return r.fulfill(json=dict(devices=[],meter=None))
    if u.path.endswith('/events'):
        return r.fulfill(json=dict(repository=project_fixture(repos[0]),events=[]))
    q=parse_qs(u.query)
    view=u.path.split('/')[-1]
    repo=q['repo'][0]
    assert repo in repos
    if view=='summary' and score_case:
        return r.fulfill(json=dict(repo=repo,config=config,catalog=catalog,runs=[score_case[1]],more=False))
    if view=='summary':return r.fulfill(json=dict(repo=repo,config=config,catalog=catalog,runs=runs if repo==repos[0] and not missing_history else [],more=False))
    if view=='items':return r.fulfill(json=dict(run=q['run'][0],items=[] if broken else items))
    if view=='pulls':return r.fulfill(json=dict(pulls=[dict(number=124,title='Update checkout',branch='feature/checkout',sha=sha,state='open',run=run)],more=False))
    if view=='activity':return r.fulfill(json=dict(activity=activity))
    if view=='metrics':
        daily=[dict(day=time.strftime('%Y-%m-%d',time.gmtime(time.time()-i*86400)),checks=i+1,resolved=i,observations=(i*3)%7,incomplete=0) for i in range(6,-1,-1)]
        return r.fulfill(json=dict(daily=daily,median=None,states=[dict(state='open',severity='High',amount=2,seconds=0)],reports=[]))
    if view=='settings':
        payload=r.request.post_data_json
        assert payload['version']==config['version']
        config=dict(payload,due=None);config['version']+=1
        return r.fulfill(json=dict(ok=True))
    if view=='triage':
        payload=r.request.post_data_json
        item=items[payload['n']]
        assert payload['version']==item['version']
        item['state']=payload['state'];item['version']+=1
        return r.fulfill(json=dict(ok=True))
    return r.fulfill(status=404,json={})

with sync_playwright() as runtime:
    engine=os.getenv('WORKSPACE_BROWSER','chromium')
    print('Testing',engine,flush=True)
    browser=getattr(runtime,engine).launch(executable_path=os.getenv('CHROMIUM_PATH') if engine=='chromium' else None)
    page=browser.new_page(viewport=dict(width=1440,height=1040))
    page.set_default_timeout(12000)
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.route('**/*',route)
    page.goto(site+'/workspace')
    page.get_by_text('Sign in to continue',exact=False).wait_for()
    page.add_init_script("localStorage.setItem('sb-fixture-auth-token',"+json.dumps(json.dumps(session))+")")
    page.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__copied=text}}})")
    def visit(slug):
        page.goto(site+'/workspace'+('/'+slug if slug else ''))
        page.locator('.ws-card').first.wait_for()
        page.wait_for_load_state('networkidle')
    def click(text):page.get_by_role('button',name=text,exact=True).click()
    menu=page.get_by_role('button',name='Menu',exact=True)
    def check_menu(opened):
        assert menu.get_attribute('aria-expanded')==str(opened).lower()
        assert page.locator('aside').is_visible()==opened
    def check_header(label):
        layout=page.evaluate("""() => {
            const box = selector => document.querySelector(selector).getBoundingClientRect()
            const header = box('.ws-header')
            const logo = box('.ws-brand > span:last-child')
            const mark = box('.ws-brand > span:first-child')
            const scan = box('.ws-header > .ws-btn')
            const links = box('.ws-products')
            const toggle = box('.ws-switch')
            const picker = box('.ws-picker')
            return {
                markGap: logo.left - mark.right,
                brandGap: Math.min(scan.left, links.top >= logo.bottom ? Infinity : links.left) - logo.right,
                toolbarGap: Math.min(toggle.top, picker.top) - header.bottom,
                controlGap: picker.left - toggle.right,
                target: Math.min(toggle.height, toggle.width),
                selectWidth: box('.ws-picker select').width,
                overflow: picker.right > innerWidth
            }
        }""")
        assert layout['markGap'] >= 8 and layout['brandGap'] >= 8, (label,layout)
        assert layout['toolbarGap'] >= 14 and layout['controlGap'] >= 10, (label,layout)
        assert layout['target'] >= 44 and layout['selectWidth'] >= 90 and not layout['overflow'], (label,layout)
    # The 980px layout is common when a phone requests a desktop site.
    page.set_viewport_size(dict(width=980,height=1080))
    # A saved preference from the old sidebar must not open it on load.
    page.add_init_script("localStorage.setItem('vibesane.workspace.sidebar','open')")
    page.goto(site+'/')
    page.locator('.ws-overview').wait_for()
    page.get_by_role('heading',name='Connected tools').wait_for()
    assert page.locator('main h1').count()==1
    check_header('home')
    check_menu(False)
    menu.click()
    check_menu(True)
    page.reload()
    page.locator('.ws-overview').wait_for()
    check_menu(False)
    click('Review check')
    page.get_by_text('Suggested fix',exact=True).first.wait_for()
    missing_history=True
    visit('')
    page.get_by_text('No matching archived report',exact=False).wait_for()
    assert not page.locator('aside').is_visible()
    assert page.locator('.ws-tiles a').count()==6
    click('Run a new scan')
    page.get_by_role('dialog').wait_for()
    page.keyboard.press('Escape')
    page.get_by_role('dialog').wait_for(state='hidden')
    menu.click()
    check_menu(True)
    page.get_by_role('navigation',name='Workspace',exact=True).wait_for()
    page.locator('aside nav a[href="/workspace/reports"]').click()
    page.get_by_role('button',name='Download PDF').wait_for()
    check_menu(False)
    menu.click()
    check_menu(True)
    page.locator('aside nav a[href="/workspace/reports"]').press('Escape')
    check_menu(False)
    assert menu.evaluate('el=>el===document.activeElement')
    page.set_viewport_size(dict(width=1440,height=1040))
    missing_history=False
    visit('')
    assert not page.locator('aside').is_visible()
    page.locator('.ws-week-bars').wait_for()
    assert page.locator('.ws-week-bars li').count()==7
    page.locator('main a[href="/workspace/analytics"]').click()
    page.get_by_role('heading',name='Findings over time').wait_for()
    assert not page.locator('aside').is_visible()
    page.locator('.ws-return').click()
    page.locator('.ws-tiles').first.wait_for()
    for slug in ['', 'repositories','inbox','pulls','foxy','analytics','rules','reports']:
        visit(slug)
        check_menu(False)
        page.set_viewport_size(dict(width=1440,height=1040))
        menu.click()
        check_menu(True)
        page.emulate_media(reduced_motion='no-preference')
        assert page.locator('main h1').evaluate("el=>getComputedStyle(el).animationName")=='vg-rise'
        page.emulate_media(reduced_motion='reduce')
        assert page.locator('.ws-card,main h1').evaluate_all("els=>els.every(el=>getComputedStyle(el).animationName==='none')")
        page.get_by_role('navigation',name='Dashboard footer').wait_for()
        for width in [1920,1440,1100,1024,980,870,851,850,768,721,720,591,590,390,371,320]:
            if width==850:
                menu.click()
            page.set_viewport_size(dict(width=width,height=1040))
            check_menu(width>=851)
            page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))')
            check_header((slug,width))
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(slug,width,page.evaluate('document.documentElement.scrollWidth'),page.evaluate("""[...document.querySelectorAll('body *')].filter(el=>el.getBoundingClientRect().right+scrollX>innerWidth || el.scrollWidth>el.clientWidth+1).map(el=>[el.tagName,el.className,el.clientWidth,el.scrollWidth,el.getBoundingClientRect().right]).slice(0,12)"""))
            if width in [1440,390]:page.screenshot(path=root/('workspace-'+slug+str(width)+'.png'),animations='disabled',full_page=True)
        page.set_viewport_size(dict(width=980,height=900))
        check_menu(False)
        check_header((slug,'folded'))
        assert not page.locator('aside').is_visible()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(slug,'folded')
        menu.click()
        check_menu(True)
        menu.click()
        check_menu(False)
        page.set_viewport_size(dict(width=320,height=1040))
        if slug=='inbox':
            picker=page.get_by_label('Check to review')
            picker.select_option(runs[1]['id'])
            page.get_by_text('Coverage unconfirmed',exact=False).first.wait_for()
            assert picker.input_value()==runs[1]['id']
            picker.select_option(run['id'])
            page.get_by_text('New observations in changed files only',exact=False).first.wait_for()
        print('Layout OK',slug,flush=True)
    page.set_viewport_size(dict(width=812,height=375))
    page.locator('.ws-switch').click()
    page.get_by_role('navigation',name='Workspace').wait_for()
    page.keyboard.press('Escape')
    assert page.locator('.ws-switch').get_attribute('aria-expanded')=='false'
    click('New scan')
    page.get_by_role('dialog').wait_for()
    assert page.get_by_role('dialog').evaluate("el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().height<=innerHeight")
    page.keyboard.press('Escape')
    page.get_by_role('dialog').wait_for(state='hidden')
    page.set_viewport_size(dict(width=1280,height=900))
    page.emulate_media(reduced_motion='no-preference')
    if engine in ('webkit','chromium'):
        phone=browser.new_page(viewport=dict(width=360,height=780),has_touch=True,is_mobile=True)
        phone.set_default_timeout(12000)
        phone.on('pageerror',lambda e: errors.append(str(e)))
        phone.route('**/*',route)
        phone.add_init_script("localStorage.setItem('sb-fixture-auth-token',"+json.dumps(json.dumps(session))+")")
        phone.goto(site+'/workspace')
        phone.locator('.ws-card').first.wait_for()
        phone.locator('.ws-switch').tap()
        phone.locator('nav a[href="/workspace/reports"]').tap()
        phone.get_by_role('button',name='Download PDF').wait_for()
        assert phone.locator('.ws-switch').get_attribute('aria-expanded')=='false'
        assert phone.evaluate('document.documentElement.scrollWidth<=innerWidth')
        phone.close()
    for fmt in ['pdf','csv']:
        with page.expect_download() as d:click('Download PDF' if fmt=='pdf' else 'Export CSV')
        d.value.save_as(root/('report.'+fmt))
    page.locator('summary').filter(has_text='Schedule report').click()
    page.get_by_label('Schedule frequency').select_option('weekly')
    click('Save schedule')
    page.get_by_text('Schedule report · weekly').wait_for()
    visit('rules')
    page.get_by_role('switch').first.click()
    click('Save changes')
    page.get_by_text('Fail check',exact=True).wait_for()
    assert config['cadence']=='weekly' and config['policy']['block']==['unauthenticated_write']
    click('Exceptions')
    page.get_by_label('Exact file path').fill('src/test.ts')
    page.get_by_label('Reason').fill('Synthetic fixture')
    click('Add exception')
    click('Save changes')
    page.get_by_role('switch').first.wait_for()
    assert len(config['policy']['exceptions'])==1
    visit('pulls')
    click('View check')
    click('Copy Foxy prompt')
    assert 'src/api/orders.ts' in page.evaluate('window.__copied')
    click('Queue recheck')
    page.get_by_text('Marked recheck for this check.').wait_for()
    click('Mark resolved manually')
    page.get_by_text('Marked resolved for this check.').wait_for()
    click('Reopen')
    page.get_by_text('Marked open for this check.').wait_for()
    page.get_by_label('Selected repository').select_option(repos[1])
    page.get_by_text('No archived checks yet.',exact=False).wait_for()
    assert not page.get_by_text('src/api/orders.ts',exact=False).count()
    page.set_viewport_size(dict(width=320,height=780))
    check_header('long repository')
    assert page.get_by_label('Selected repository').input_value()==repos[1]
    page.set_viewport_size(dict(width=1280,height=900))
    broken=True
    page.get_by_label('Selected repository').select_option(repos[0])
    page.get_by_role('alert').filter(has_text='Cannot confirm').wait_for()
    assert not errors,errors
    print('Workflow OK')
    broken=False
    for width,kind,outcome,green in [(375,'push','success',True),(1280,'baseline','scanned',True),
                                     (375,'push','incomplete',False),(1280,'baseline','unconfirmed',False)]:
        page.set_viewport_size(dict(width=width,height=900))
        score_case=(dict(lastEvent=kind,lastScore=100,highCount=0,mediumCount=0),
                    dict(run,kind=kind,pr=None,outcome=outcome,total=0,recorded=0))
        visit('')
        assert page.locator('.vd-score').inner_text().startswith('100'),(kind,outcome,page.locator('.vd-health').inner_text())
        assert (page.locator('.vd-health').evaluate('el=>getComputedStyle(el).backgroundColor')=='rgb(24, 32, 21)')==green
        if green:
            assert page.locator('.vd-score').evaluate('el=>getComputedStyle(el).color')=='rgb(183, 202, 131)'
            assert ('changed files' if kind=='push' else 'supported files') in page.locator('.vd-health p').inner_text()
        else:
            assert 'Check coverage' in page.locator('.vd-health p').inner_text()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    score_case=(dict(lastEvent='push',lastScore=66,highCount=1,mediumCount=6),
                dict(run,kind='push',pr=None,total=7,recorded=7))
    visit('')
    assert page.locator('.vd-score').inner_text().startswith('66')
    assert page.locator('.vd-deductions').inner_text()=='1 high −10 · 6 medium −24'
    assert not page.locator('.vd-clear').count()
    score_case=None
    print('Score cards OK')
    # All admin requests are isolated, including the account-control test.
    page.goto(site+'/admin')
    page.get_by_role('heading',name='Admin access required').wait_for()
    assert not page.locator('a[href="/admin"]').count()
    from datetime import date, timedelta
    daily=[dict(day=str(date.fromisoformat(now[:10])-timedelta(days=i)),signups=0,checks=0,active=0) for i in range(89,-1,-1)]
    daily[-1].update(signups=1,checks=3,active=1)
    new=dict(id=run['id'],email='customer-'+'long'*10+'@example.test',plan='free',
             signed_in=None,verified=True,joined=now,scans=1,resets=None,expires=None,
             repositories=1,last_check=now,history={now[:10]:3})
    summary=dict(updated=now,total=1,pro=0,verified=1,scans=1,repositories=1,events=3,
                 proLimit=10,freeLimit=1,repoLimit=5,daily=daily,latest=[new],unseen=0)
    requests=[]
    controls=[]
    denied=False
    def admin_route(r):
        u=urlparse(r.request.url)
        if u.hostname!='workspace.test' or not u.path.startswith('/api/admin/'):
            return route(r)
        assert r.request.headers.get('authorization')=='Bearer test-only'
        if u.path=='/api/admin/traction':
            if denied:return r.fulfill(status=403,json={'error':'admin only'})
            seen=parse_qs(u.query).get('since',[''])[0]
            return r.fulfill(json=dict(summary,unseen=1 if seen and seen<now else 0))
        if u.path=='/api/admin/customers':
            payload=r.request.post_data_json
            requests.append(payload)
            assert not u.query
            return r.fulfill(json=dict(users=[] if payload.get('search')=='unknown' else [new],more=False))
        controls.append(u.path)
        return r.fulfill(json=dict(user=dict(plan='pro')))
    admin=browser.new_page(viewport=dict(width=1280,height=940))
    admin.set_default_timeout(10000)
    admin.on('pageerror',lambda e: errors.append(str(e)))
    admin.route('**/*',admin_route)
    user['email']='nightowlclub72@gmail.com'
    admin.add_init_script("localStorage.setItem('sb-fixture-auth-token',"+json.dumps(json.dumps(session))+")")
    admin.add_init_script("if(!localStorage.getItem('vs.admin.lastSeen."+uid+"'))localStorage.setItem('vs.admin.lastSeen."+uid+"','2020-01-01T00:00:00.000Z')")
    admin.goto(site+'/admin')
    def cmd(name):admin.get_by_role('button',name=name,exact=True).click()
    admin.locator('.ad-person').wait_for()
    admin.locator('.ad-notice').wait_for()
    assert admin.locator('a[href="/admin"]').count()==1
    assert admin.locator('.ad-plot i').count()==30
    cmd('90D')
    assert admin.locator('.ad-plot i').count()==90
    cmd('Checks')
    admin.get_by_role('heading',name='3 checks',exact=True).wait_for()
    cmd('7D')
    cmd('Active accounts')
    assert admin.locator('.ad-plot i').count()==7
    for width in [1440,980,768,390,320]:
        admin.set_viewport_size(dict(width=width,height=880))
        assert admin.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,admin.evaluate('document.documentElement.scrollWidth'))
    cmd('View new accounts')
    admin.locator('.ad-person').wait_for()
    assert requests[-1]['since'].startswith('2020')
    cmd('Mark seen')
    admin.locator('.ad-notice').wait_for(state='hidden')
    cmd('Refresh')
    admin.get_by_role('button',name='Refresh',exact=True).wait_for()
    assert not admin.locator('.ad-notice').count()
    admin.get_by_label('Inspect day').press('End')
    cmd('1 joined')
    admin.locator('.ad-person').wait_for()
    assert requests[-1]['day']==now[:10]
    admin.get_by_label('Search by email').fill('unknown')
    cmd('Search')
    admin.get_by_text('No matching accounts.').wait_for()
    cmd('Reset')
    admin.locator('.ad-person').click()
    dialog=admin.get_by_role('dialog')
    dialog.locator('summary').click()
    assert dialog.locator('.ad-history').count()==30
    assert dialog.evaluate('el=>el.scrollWidth<=el.clientWidth')
    cmd('Grant 30 days of Pro')
    cmd('Cancel')
    assert not controls
    cmd('Grant 30 days of Pro')
    cmd('Confirm change')
    admin.get_by_text('Pro access granted for 30 days.').wait_for()
    assert controls==['/api/admin/users/'+new['id']+'/pro']
    denied=True
    cmd('Refresh')
    admin.get_by_role('alert').wait_for()
    assert new['email'] not in admin.locator('body').inner_text()
    assert not errors,errors
    print('Admin browser checks passed.',flush=True)
    browser.close()
