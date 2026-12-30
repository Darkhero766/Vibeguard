"""Offline Chromium test against the Vite output. Run from artifacts/vibeguard.

VITE_SUPABASE_URL=https://fixture.supabase.co VITE_SUPABASE_ANON_KEY=fixture VITE_FOXY_BETA_INSTALL_ENABLED=true VITE_FOXY_ACCOUNT_ENABLED=true node_modules/.bin/vite build
python scripts/dashboard-smoke.py
Set TEST_COLD_START=1 to include a 45-second startup delay.
Requires Python Playwright and Chromium. No production credentials, hosts or scans.
"""
import json
import time
import os
from pathlib import Path
from urllib.parse import urlparse, unquote, parse_qs
from playwright.sync_api import sync_playwright

dist = Path(__file__).resolve().parents[1] / "dist"
base = "https://preview.test"
uid = "00000000-0000-4000-8000-000000000001"
user = dict(id=uid, email="fixture@example.test", user_metadata={"full_name":"Alex"},
            app_metadata={"provider":"email"}, identities=[])
auth = dict(access_token="test-only", refresh_token="test-refresh", expires_at=int(time.time())+3600, token_type="bearer", user=user)
name = "AcmeLabs/Storefront"
other = "team/example"
repos = [{"fullName":name}, {"fullName":other}]
fixture_plan = "pro"
projects = {}
history_events = []
invite_requests = []
posts = []
errors = []
audit_error = False
install_error = False
failed_projects = False
hold_reads = False
held_reads = []
repo_queries = []
dropped = set()
deny_github = False

def protect(repo):
    project = dict(repo=repo, repoUrl="https://github.com/"+repo, lastSha="fa921bc"+"1"*33, status="protected",
                   lastScore=86, criticalCount=0, highCount=1, mediumCount=2, lastEvent="baseline",
                   lastEventAt=time.strftime("%Y-%m-%dT%H:%M:%S.000Z",time.gmtime(time.time()-120)))
    projects[repo] = project
    return project

def route(r):
    parsed = urlparse(r.request.url)
    path = unquote(parsed.path)
    if parsed.hostname == "fixture.supabase.co":
        if path == "/rest/v1/affiliate_profiles":
            invite_requests.append(r.request.method)
            return r.fulfill(json=[dict(owner=uid,code="VS-ABCDE")])
        if path == "/rest/v1/usage":
            return r.fulfill(json=[dict(owner=uid,plan=fixture_plan,scans_used=1,scans_limit=10 if fixture_plan=="pro" else 1)])
        return r.fulfill(json=user)
    if parsed.hostname == "github.com" and path == "/apps/vibesane/installations/new":
        # No request leaves the browser. Simulate returning with a signed state.
        return r.fulfill(status=200,content_type="text/html",body="<p>Fixture approval</p>")
    if parsed.hostname != "preview.test":
        return r.abort()
    if not path.startswith("/api/"):
        file = dist/"public"/path.lstrip("/")
        if file.is_file() and file.resolve().is_relative_to((dist/"public").resolve()):
            return r.fulfill(path=file)
        return r.fulfill(path=dist/"public/index.html")
    if r.request.method == "POST":
        posts.append((path,r.request.post_data_json))
    if r.request.method == "GET" and path in ("/api/protection", "/api/github/app/repos"):
        if path == "/api/github/app/repos":
            repo_queries.append(parsed.query)
        if hold_reads:
            held_reads.append(r)
            return
        if path in dropped:
            dropped.remove(path)
            return r.abort("failed")
    if path == "/api/github/token/status":
        return r.fulfill(json={"connected":False})
    if path == "/api/github/app/install-url":
        return r.fulfill(json=dict(installUrl="https://github.com/apps/vibesane/installations/new?state=fixture"))
    if path == "/api/github/app/repos":
        if deny_github:
            return r.fulfill(status=401,json={"error":"private API error"})
        if install_error:
            return r.fulfill(status=404,json={"error":"No installation"})
        return r.fulfill(json=repos)
    if path == "/api/github/app/complete":
        return r.fulfill(json={"repositories":repos})
    if path == "/api/foxy/account":
        return r.fulfill(json=dict(used=1,limit=500,active=False))
    if path == "/api/protection":
        if r.request.method == "GET":
            if failed_projects:
                return r.fulfill(status=503,json={"error":"offline"})
            return r.fulfill(json={"repositories":list(projects.values())})
        p = protect(r.request.post_data_json["repoUrl"].split("github.com/")[1])
        findings = [dict(id=str(i),filePath="src/test.ts",check="test",title="Sample "+str(i),
                    line=i+1,severity=s,description="Example") for i,s in enumerate(["High","Medium","Medium"])]
        return r.fulfill(json=dict(repository=p,baseline=dict(sha=p["lastSha"],filesScanned=32,findings=findings)))
    if path=="/api/workspace/summary":
        selected=parse_qs(parsed.query)['repo'][0]
        assert selected in projects
        return r.fulfill(json=dict(repo=selected, runs=[],more=False,catalog=[],config=dict(
            version=0,policy=dict(memory='default',exceptions=[],block=[]),cadence='off',due=None)))
    if path=="/api/workspace/metrics":
        return r.fulfill(json=dict(daily=[],states=[],median=None,reports=[]))
    if path.endswith("/events"):
        return r.fulfill(json=dict(repository=projects[path[16:-7]],events=history_events))
    if path == "/api/audit":
        if audit_error:
            return r.fulfill(status=429,json={"error":"Audit limit reached."})
        return r.fulfill(json=dict(url="https://app.example.test/",scannedAt="2026-12-21T18:00:00.000Z",score=100,coreChecks=[],
                    checks=[dict(id="privacy",title="Privacy",status="pass",evidence=[],category="Privacy",applicability="applicable",confidence=1,severity="low",recommendation="OK",explanation="Example")],passed=1,missing=0,review=0,notApplicable=0))
    return r.fulfill(status=404,json={})

with sync_playwright() as runtime:
    browser = runtime.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
    visitor = browser.new_page(viewport=dict(width=1360,height=960))
    visitor.route("**/*",route)
    visitor.on("pageerror",lambda error:errors.append(str(error)))
    visitor.set_default_timeout(5000)
    visitor.add_init_script("""Object.defineProperty(navigator, 'clipboard', {value: {writeText: async text => {
        if (window.__denyCopy) throw new Error('Clipboard access denied')
        window.__testCopy = text
    }}})""")
    visitor.goto(base)
    visitor.locator("#report-example").wait_for()
    assert visitor.locator('header [href="/audit"]').count() >= 1
    assert visitor.locator('section[aria-labelledby="product-guide"] a').count()==3
    assert visitor.locator('section[aria-labelledby="home-questions"] details').count()==5
    steps = visitor.locator("#how-it-works li")
    products = visitor.locator('section[aria-labelledby="product-guide"] a')
    assert steps.count()==3
    assert products.evaluate_all("els=>els.map(el=>el.pathname)")==["/scan-public","/audit","/foxy"]
    surfaces = visitor.locator('#how-it-works li, section[aria-labelledby="product-guide"] a')
    colors = surfaces.evaluate_all("els=>els.map(el=>getComputedStyle(el).backgroundColor)")
    assert len(set(colors))==6 and "rgba(0, 0, 0, 0)" not in colors
    visitor.screenshot(path=dist/"VibeSane_Home.png",full_page=True,animations="disabled")
    cards = visitor.get_by_role("region", name="Before you merge")
    cards.screenshot(path=dist/"VibeSane_Cards.png",animations="disabled")
    for width in [320,390,768,899,900,980,1024,1380]:
        visitor.set_viewport_size(dict(width=width,height=920))
        for group in (steps,products):
            rows = group.evaluate_all("els=>new Set(els.map(el=>el.offsetTop)).size")
            assert rows==(1 if width>=900 else 3),(width,rows)
            assert group.evaluate_all("""els=>els.every(el=>el.scrollWidth<=el.clientWidth+1 &&
                el.getBoundingClientRect().right+5<=innerWidth && getComputedStyle(el).boxShadow!=='none')"""),width
        assert cards.locator("article").evaluate_all("els=>els.length===2 && els.every(el=>el.scrollWidth<=el.clientWidth+1)"),width
        assert cards.evaluate("el=>new Set([...el.children].map(child=>child.offsetTop)).size") == (1 if width>=1024 else 2),width
        if width==390:
            cards.screenshot(path=dist/"VibeSane_Cards_Mobile.png",animations="disabled")
        for heading in ["report-example","product-guide","home-questions"]:
            assert visitor.locator(f'section[aria-labelledby="{heading}"]').evaluate("el=>el.scrollWidth<=el.clientWidth+1"),(heading,width)
        assert visitor.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
        assert visitor.locator(".vg-block-input").first.evaluate("el=>el.scrollWidth<=el.clientWidth+1"),width
        assert visitor.locator("h1").first.evaluate("el=>el.clientHeight<=3*parseFloat(getComputedStyle(el).lineHeight)+2"),width
        if width==390:
            visitor.screenshot(path=dist/"VibeSane_Home_Mobile.png",full_page=True,animations="disabled")
    checks = cards.get_by_role("checkbox")
    for index in range(3):
        checks.nth(index).check()
    assert cards.get_by_role("status").inner_text()=="3 of 3 checked"
    checks.first.uncheck()
    assert cards.get_by_role("status").inner_text()=="2 of 3 checked"
    for task in ["Review changes", "Recheck a fix"]:
        cards.get_by_role("button",name=task).click()
        assert cards.get_by_role("button",name=task).get_attribute("aria-pressed")=="true"
        cards.get_by_role("button",name="Copy prompt").click()
        cards.get_by_role("button",name="Copied").wait_for()
        assert visitor.evaluate("window.__testCopy")==cards.get_by_text("Use Foxy to").inner_text()
    visitor.evaluate("window.__denyCopy=true")
    cards.get_by_role("button",name="Review changes").click()
    cards.get_by_role("button",name="Copy prompt").click()
    cards.get_by_text("copy it manually",exact=False).wait_for()
    visitor.locator("summary").first.click()
    assert visitor.locator("details[open]").count()==1 and not posts and not errors
    cards.get_by_role("link",name="Set up Foxy").click()
    visitor.wait_for_url(base+"/foxy#install")
    visitor.locator("#install").wait_for()
    visitor.wait_for_function("document.getElementById('install').getBoundingClientRect().top < innerHeight")
    visitor.locator("#foxy-agent-target").get_by_role("button",name="Cursor").click()
    assert "--agent cursor" in visitor.locator(".foxy-home-command").inner_text()
    visitor.goto(base+"/settings#foxy-account")
    visitor.locator('main a[href="/auth?mode=signin&destination=foxy"]').wait_for()
    assert not visitor.locator("#foxy-code").count()
    visitor.goto(base+"/pricing")
    visitor.locator('main a[href="/checkout"]').wait_for()
    assert visitor.locator('main a[href="/auth?mode=signup"]').count()==1
    assert visitor.locator("main .home-sheet").count()==3
    assert visitor.locator("main .home-sheet").last.get_by_text("Planned",exact=True).count()==1
    for path in ["/","/pricing","/settings","/auth?mode=signin","/audit","/scan-public","/foxy","/refer",
                 "/privacy","/terms","/accessibility","/contact","/security-disclosure"]:
        visitor.goto(base+path)
        visitor.locator("h1").first.wait_for()
        visitor.evaluate("document.fonts.ready")
        for width in [320,390,768,1024,1360]:
            visitor.set_viewport_size(dict(width=width,height=950))
            assert visitor.evaluate("document.documentElement.scrollWidth<=innerWidth"),(path,width)
            crowded = visitor.locator("h1,h2,h3").evaluate_all("""headings => headings.filter(el => {
                const css = getComputedStyle(el)
                return el.clientWidth > 0 && (parseFloat(css.letterSpacing) < 0 ||
                    parseFloat(css.lineHeight) < parseFloat(css.fontSize) ||
                    (el.scrollWidth > el.clientWidth + 1 && !el.classList.contains('truncate')))
            }).map(el => el.textContent.slice(0, 45))""")
            assert not crowded,(path,width,crowded)
    assert not posts and not errors,(posts,errors)
    visitor.close()
    invite_requests.clear()
    page = browser.new_page(viewport=dict(width=1380,height=1060))
    page.route("**/*",route)
    page.on("pageerror",lambda error:errors.append(str(error)))
    page.add_init_script("localStorage.setItem('sb-fixture-auth-token',"+json.dumps(json.dumps(auth))+")")
    page.add_init_script("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__testCopy=text}}})")
    page.set_default_timeout(5000)
    def button(label):
        return page.get_by_role("button",name=label,exact=True)
    def capture(which):
        page.screenshot(path=dist/(which+".png"), animations="disabled")
    for path in ["/audit","/audit/report","/contact","/security-disclosure","/accessibility","/terms",
                 "/privacy","/scan-public","/github-protection","/missing-page","/foxy","/pricing","/settings#foxy-account"]:
        page.goto(base+path)
        page.locator(".ws-site .ws-header").wait_for()
        page.locator("main h1").first.wait_for()
        page.get_by_role("navigation",name="Dashboard footer").wait_for()
        page.locator(".ws-switch").click()
        page.locator("#product-menu").wait_for()
        assert page.locator('#product-menu a').count()==9,path
        for width in [320,390,980,1360]:
            page.set_viewport_size(dict(width=width,height=920))
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),(path,width,page.evaluate('document.documentElement.scrollWidth'))
        page.keyboard.press("Escape")
        assert not page.locator("#product-menu").is_visible()
        if path=="/audit":
            assert page.locator(".sue-categories article").count()==6
            assert page.locator(".sue-topline").evaluate("e=>getComputedStyle(e).color!==getComputedStyle(e).backgroundColor")
    page.locator(".ws-header .ws-btn").click()
    page.get_by_role("dialog",name="New scan").wait_for()
    page.get_by_role("dialog").locator('a[href="/#connect-repo"]').click()
    page.locator("dialog").wait_for()
    button("Close").click()
    assert not posts
    for path in ["/foxy", "/pricing", "/settings#foxy-account"]:
        page.goto(base+path)
        page.locator("main.home-layout h1").first.wait_for()
        page.locator('footer nav[aria-label="Dashboard footer"]').wait_for()
        assert page.locator('footer a[href="/github-protection"]').count()==1
        for width in [320,390,768,900,1360]:
            page.set_viewport_size(dict(width=width,height=960))
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),(path,width)
            assert page.locator("main .home-sheet").evaluate_all("""cards=>cards.every(
                c=>c.scrollWidth<=c.clientWidth+1 && getComputedStyle(c).boxShadow!=='none'
            )"""),(path,width)
        if path=="/pricing":
            page.get_by_text("Pro active",exact=True).wait_for()
            assert not page.locator('a[href="/checkout"]').count()
            assert page.get_by_role("link",name="Open security dashboard").get_attribute("href")=="/"
    page.locator("#foxy-code").wait_for()
    assert page.locator("#foxy-code").evaluate("e=>e.getBoundingClientRect().top<innerHeight")
    assert button("Connect terminal").is_disabled()
    page.locator("#foxy-code").fill("abcdef123456")
    assert button("Connect terminal").is_enabled()
    button("Dark").click()
    assert page.evaluate("document.documentElement.classList.contains('dark')")
    button("Light").click()
    assert not page.evaluate("document.documentElement.classList.contains('dark')")
    fixture_plan="free"
    page.goto(base+"/pricing")
    page.get_by_text("Current plan",exact=True).wait_for()
    assert page.locator('main a[href="/checkout"]').count()==1
    fixture_plan="pro"
    page.set_viewport_size(dict(width=1380,height=1060))
    # A new tab has no saved project. Keep tools usable without inventing access.
    hold_reads=True
    install_error=True
    page.goto(base)
    page.get_by_role("heading",name="Connected tools").wait_for()
    page.locator('.vd-quick a[href="/foxy#install"]').wait_for()
    page.locator('.vd-health a[href="/scan-public"]').wait_for()
    assert not button("Connect GitHub").count() and not page.locator(".vd-score").count()
    button("Retry now").wait_for()
    assert len(held_reads)==2
    assert repo_queries[-1]=="", "Initial load must reuse the GitHub installation cache"
    hold_reads=False
    button("Retry now").click()
    button("Connect GitHub").wait_for()
    assert repo_queries[-1]=="refresh=true", "Explicit retries must request fresh GitHub access"
    for request in held_reads:
        request.abort("aborted")
    held_reads.clear()
    assert not page.locator("#foxy-prompts, #merge-checklist").count()
    assert not posts
    install_error=False
    button("Connect GitHub").click()
    page.get_by_text("Fixture approval",exact=True).wait_for()
    assert page.url=="https://github.com/apps/vibesane/installations/new?state=fixture"
    page.goto(base+"/?installation_id=5&state=fixture&setup_action=install&keep=1")
    page.locator("dialog").wait_for()
    assert posts==[("/api/github/app/complete",{"installationId":5,"state":"fixture"})] and page.url.endswith("?keep=1")
    if os.environ.get("TEST_LOCKED")=="1":
        assert not page.locator("dialog input[type=checkbox]").count()
        button("Close").click()
        button("Connect Foxy").click()
        page.get_by_text("Installation is disabled",exact=False).wait_for()
        assert not button("Copy command").count() and not errors
        print("Installer lock check passed.")
        browser.close()
        raise SystemExit(0)
    page.locator("dialog select").select_option(label=name)
    page.locator("dialog input[type=url]").fill("https://app.example.test")
    page.locator("dialog input[type=checkbox]").check()
    capture("VibeSane_Setup")
    audit_error = True
    button("Connect tools").click()
    page.get_by_text("Connect Foxy MCP",exact=True).wait_for()
    assert "install.sh" in page.locator("dialog code").first.inner_text()
    assert "curl " in page.evaluate("window.__testCopy")
    page.locator("dialog [role=alert]").wait_for()
    assert "Audit limit reached" in page.locator("dialog [role=alert]").inner_text()
    button("Close").click()
    assert posts[1:]==[("/api/protection",{"repoUrl":"https://github.com/"+name}),("/api/audit",{"url":"https://app.example.test/"})]
    page.reload()
    button("Review findings").wait_for()
    assert not page.locator("header[data-dashboard]").count()
    page.locator(".ws-overview").wait_for()
    assert page.locator("main h1").count()==1
    assert page.locator(".ws-tiles a").count()==6
    assert page.locator("#ws-navigation").count()==1
    assert page.locator(".ws-section").evaluate_all("els=>els.length>=4 && els.every(el=>parseFloat(getComputedStyle(el).marginTop)>=64)")
    assert page.locator('header [href="/audit"]').count() >= 1
    assert not page.locator("#report-example").count()
    recent = page.get_by_role("heading",name="Recent checks").locator("xpath=ancestor::section[1]")
    frame = """el=>{const s=getComputedStyle(el);return [s.border,s.boxShadow]}"""
    expected = recent.evaluate(frame)
    assert expected[0].startswith("2px solid") and "4px 4px 0px 0px" in expected[1]
    assert page.locator(".vd-repo").evaluate(frame)==page.locator(".vd-tools").evaluate(frame)==expected
    assert page.locator(".vd-top h1 bdi").inner_text()=="Alex"
    capture("VibeSane_Dashboard")
    page.set_viewport_size(dict(width=390,height=1540))
    capture("VibeSane_Mobile")
    assert not errors,errors
    assert not page.locator(".vd-progress polyline").count()
    page.locator(".vd-next").get_by_text("Sample 0",exact=True).wait_for()
    button("Copy Foxy prompt").click()
    prompt = page.evaluate("window.__testCopy")
    assert "high severity" in prompt and "Sample 0" not in prompt
    button("Recheck a fix").click()
    button("Copy prompt").click()
    assert "recheck the earlier finding" in page.evaluate("window.__testCopy")
    assert not invite_requests
    button("Copy invite link").click()
    button("Link copied").wait_for()
    assert page.evaluate("window.__testCopy")==base+"/auth?mode=signup&ref=VS-ABCDE"
    assert invite_requests==["GET"] and len(posts)==3
    page.locator('footer a[href="#connected-tools"]').click()
    assert page.url.endswith("#connected-tools")
    greeting = page.locator(".vd-top h1")
    greeting.locator("bdi").evaluate("el=>el.textContent='longaccountname0123456789'.repeat(2)")
    for width in [320,360,390,768,821,980,1024,1380]:
        page.set_viewport_size(dict(width=width,height=1024))
        assert greeting.evaluate("el=>el.scrollWidth<=el.clientWidth+1"),width
        assert page.locator(".vd-tools").evaluate("el=>el.scrollWidth<=el.clientWidth+1"),width
        assert page.locator(".vd-repo").evaluate("el=>el.scrollWidth<=el.clientWidth+1"),width
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
        assert page.locator(".vd-space").evaluate_all("""els=>els.length===4 && els.every(
            el=>parseFloat(getComputedStyle(el).marginTop)>=56 && el.scrollWidth<=el.clientWidth+1
        )"""),width
        if width<=390:
            assert page.locator(".vd-pair").evaluate_all("""rows=>rows.every(row=>
                row.lastElementChild.getBoundingClientRect().top -
                row.firstElementChild.getBoundingClientRect().bottom >= 36)"""),width
    button("Review findings").click()
    page.get_by_text("Repository security",exact=True).wait_for()
    page.reload()
    button("Add website").click()
    page.locator("dialog input[type=url]").fill("https://app.example.test/?secret=data")
    button("Run audit").click()
    page.locator("dialog [role=alert]").wait_for()
    assert len(posts)==3
    audit_error=False
    page.locator("dialog input[type=url]").fill("https://app.example.test/")
    button("Run audit").click()
    button("View audit").wait_for()
    assert [path for path,_ in posts].count("/api/protection")==1
    button("Connect Foxy").click()
    page.locator("dialog input[type=checkbox]").check()
    button("Close").click()
    page.get_by_text("4 of 4 set up",exact=True).wait_for()
    button("Protect a repository").click()
    page.locator("dialog select").select_option(label=other)
    button("Connect tools").click()
    page.get_by_text("2 of 4 set up",exact=True).wait_for()
    assert button("View audit").count()==0
    page.locator(".vd-directory").filter(has_text=name).click()
    page.get_by_text("4 of 4 set up",exact=True).wait_for()
    assert page.locator(".vd-picker select").input_value()==name
    page.locator(".vd-directory").filter(has_text=other).click()
    page.get_by_text("2 of 4 set up",exact=True).wait_for()
    page.locator(".vd-picker select").select_option(value=name)
    page.get_by_text("4 of 4 set up",exact=True).wait_for()
    button("View audit").click()
    page.wait_for_url("**/audit/report")
    page.locator("h1").first.wait_for()
    assert "No SUE report found" not in page.locator("body").inner_text()
    before=len(posts)
    if os.environ.get("TEST_COLD_START")=="1":
        hold_reads=True
        page.goto(base)
        page.get_by_text("Still connecting…",exact=True).wait_for()
        page.get_by_text("Saved check · this tab",exact=True).wait_for()
        page.get_by_text("Live protection unconfirmed.",exact=False).wait_for()
        page.get_by_role("heading",name="Connected tools").wait_for()
        assert not page.get_by_text("Active",exact=True).count()
        assert not button("Scan again").count() and len(posts)==before
        page.wait_for_timeout(45000)
        assert len(held_reads)==2 and not page.locator("[role=alert], .vd-score").count()
        assert not button("Reconnect GitHub").count() and not button("Connect GitHub").count()
        hold_reads=False
        # A fresh read-only report is usable even if GitHub is still pending.
        by_path={urlparse(request.request.url).path:request for request in held_reads}
        route(by_path["/api/protection"])
        page.locator(".vd-score").wait_for()
        assert not page.get_by_text("Saved check · this tab",exact=True).count()
        assert not page.get_by_text("Active",exact=True).count()
        assert button("Review findings").is_enabled()
        route(by_path["/api/github/app/repos"])
        page.get_by_text("Active",exact=True).wait_for()
        assert page.locator(".vd-score").count()==1
    # Emulate reopening the site without the old tab, with the API asleep.
    page.evaluate("sessionStorage.clear()")
    held_reads.clear()
    hold_reads=True
    page.goto(base)
    page.get_by_text("Saved check · this device", exact=True).wait_for()
    assert not page.locator(".vd-score").count()
    assert not page.get_by_text("Active",exact=True).count()
    assert name not in page.locator(".vd-health").inner_text()
    page.wait_for_timeout(200)
    hold_reads=False
    assert len(held_reads)==2
    for request in held_reads:
        route(request)
    page.get_by_text("Active",exact=True).wait_for()
    assert not page.get_by_text("Saved check · this device", exact=True).count()
    # Simulate browsers dropping the first preflight. No setup or scan is replayed.
    dropped.update(["/api/protection","/api/github/app/repos"])
    page.goto(base)
    page.get_by_text("Active",exact=True).wait_for()
    assert not dropped and not page.locator(".vd-connection").count()
    # An ordinary reload after a manual retry should use the server cache again.
    assert repo_queries[-1]==""
    deny_github=True
    page.reload()
    page.get_by_text("Your session needs refreshing.",exact=False).wait_for()
    assert not button("Reconnect GitHub").count() and "private API error" not in page.locator("body").inner_text()
    assert not page.get_by_text("Active",exact=True).count()
    assert page.get_by_text("Last known score",exact=True).count()
    deny_github=False
    button("Retry").click()
    page.get_by_text("Active",exact=True).wait_for()
    assert len(posts)==before
    projects[name]["lastEvent"]="pull_request"
    page.goto(base)
    page.get_by_text("Latest change score",exact=True).wait_for()
    assert not button("Review findings").count()
    install_error=True
    page.reload()
    page.get_by_text("Access needed",exact=True).first.wait_for()
    assert not page.get_by_text("Configured",exact=True).count()
    projects.clear()
    page.reload()
    page.get_by_text("Start with your code.",exact=True).wait_for()
    page.get_by_text("0 of 4 set up",exact=True).wait_for()
    assert not button("View audit").count()
    capture("VibeSane_First_Login")
    failed_projects=True
    page.reload()
    page.get_by_text("Projects unavailable",exact=True).wait_for()
    assert not page.locator(".vd-score").count()
    assert not button("Reconnect GitHub").count() and not button("Connect GitHub").count()
    assert not page.get_by_text("Start with your code.",exact=True).count()
    page.locator('.vd-quick a[href="/foxy#install"]').wait_for()
    page.locator('.vd-health a[href="/scan-public"]').wait_for()
    failed_projects=False
    button("Retry").click()
    page.get_by_text("Start with your code.",exact=True).wait_for()
    page.goto(base+"/?setup_action=install")
    button("Reconnect GitHub").wait_for()
    install_error=False
    page.goto(base+"/?setup_action=request")
    page.get_by_text("GitHub approval is pending",exact=False).wait_for()
    button("Retry").click()
    button("Protect a repository").wait_for()
    assert "setup_action" not in page.url
    button("Protect a repository").click()
    page.locator("dialog select").select_option(label=other)
    page.locator("dialog input[type=url]").fill("https://app.example.test/")
    page.locator("dialog input[type=checkbox]").check()
    before=len(posts)
    page.locator("dialog form").evaluate("(form)=>{form.requestSubmit();form.requestSubmit()}")
    page.locator("dialog").get_by_text("Connect Foxy MCP",exact=True).wait_for()
    button("Close").click()
    button("View audit").wait_for()
    assert [path for path,_ in posts[before:]]==["/api/protection","/api/audit"]
    assert not errors,errors
    for i,(age,status,count) in enumerate([(1,"failure",0),(2,"failure",2),(4,"success",0),(10,"neutral",1)]):
        history_events.append(dict(id=str(i),sha=str(i)*40,event="push",status=status,findingsCount=count,
            criticalCount=0,highCount=count if status=="failure" else 0,mediumCount=int(status=="neutral"),
            createdAt=time.strftime("%Y-%m-%dT%H:%M:%S.000Z",time.gmtime(time.time()-age*86400))))
    page.reload()
    chart=page.locator(".vd-progress")
    chart.locator("polyline").wait_for()
    assert chart.locator("circle").count()==2 and "1 unavailable" in chart.inner_text()
    button("30D").click()
    assert chart.locator("circle").count()==3
    history_events.pop()
    with page.expect_response("**/events"):
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_function("document.querySelectorAll('.vd-progress circle').length===2")
    page.get_by_text("No result · failure",exact=False).wait_for()
    assert page.locator(".vd-next").count()==page.locator(".vd-progress").count()==1
    assert not errors,errors
    print("Dashboard browser checks passed.")
