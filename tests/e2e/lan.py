import asyncio, json, urllib.request
from playwright.async_api import async_playwright
API='http://localhost:3031/api'
def api(d):
    req=urllib.request.Request(API,data=json.dumps(d).encode(),headers={'Content-Type':'application/json'})
    try: return json.loads(urllib.request.urlopen(req).read())
    except urllib.error.HTTPError as e: return json.loads(e.read())
t=api({'action':'create','groups':2}); code=t['code']; tk=t['key']
st=[api({'action':'join','code':code,'seat':s}) for s in [0,1,2]]
print(api({'action':'next','code':code,'key':tk,'force':True}).get('phase'))
print(api({'action':'next','code':code,'key':tk,'force':True}).get('phase'))
for s in st: api({'action':'vote','code':code,'key':s['key'],'choices':['stop','hall']})
print('timer', api({'action':'timer','code':code,'key':tk,'minutes':5,'label':'모둠 토의'}).get('timer'))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width':1280,'height':800})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:3031/'); await pg.wait_for_timeout(1500)
        s=st[0]
        await pg.evaluate(f"localStorage.setItem('makcha3d-session', JSON.stringify({{code:'{code}',key:'{s['key']}',seat:0,group:0,role:0}}));localStorage.setItem('makcha_tut','never');localStorage.setItem('makcha_open_seen','1')")
        await pg.goto('http://localhost:3031/'); await pg.wait_for_timeout(6000)
        await pg.screenshot(path='h1.png')
        await pg.evaluate("document.getElementById('planBtn')&&document.getElementById('planBtn').click()")
        await pg.wait_for_timeout(600); await pg.screenshot(path='h2.png')
        await pg.fill('#pcReason','가장 어려운 준호와 할머니를 먼저 돕기 위해'); await pg.click('#pcGo'); await pg.wait_for_timeout(400)
        await pg.screenshot(path='h3.png'); await pg.click('#ok2'); await pg.wait_for_timeout(1200)
        print('plan', json.dumps(api({'action':'sync','code':code,'key':tk}).get('plans'),ensure_ascii=False))
        # 교사 화면
        t2 = await b.new_page(viewport={'width':1280,'height':900})
        t2.on('pageerror', lambda e: errs.append('T:'+str(e)))
        await t2.goto('http://localhost:3031/'); await t2.wait_for_timeout(800)
        await t2.evaluate(f"localStorage.setItem('makcha3d-session', JSON.stringify({{code:'{code}',key:'{tk}',teacher:true}}))")
        await t2.goto('http://localhost:3031/'); await t2.wait_for_timeout(5000)
        await t2.screenshot(path='h4.png', full_page=True)
        print(errs)
        await b.close()
asyncio.run(main())
