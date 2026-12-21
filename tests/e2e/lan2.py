import asyncio, json, urllib.request
from playwright.async_api import async_playwright
API='http://localhost:3031/api'
def api(d):
    req=urllib.request.Request(API,data=json.dumps(d).encode(),headers={'Content-Type':'application/json'})
    try: return json.loads(urllib.request.urlopen(req).read())
    except urllib.error.HTTPError as e: return json.loads(e.read())
t=api({'action':'create','groups':2}); code=t['code']; tk=t['key']
st=[api({'action':'join','code':code,'seat':s}) for s in [0,1,2,3]]
api({'action':'next','code':code,'key':tk,'force':True})
api({'action':'progress','code':code,'key':st[0]['key'],'nb':{'laws':{'const34':True},'tags':{'stairs':True,'lane':True},'cases':{'sns':True},'story':'missed'}})
api({'action':'proposal','code':code,'key':st[0]['key'],'proposal':{'solution':'막차 늦추기'},'answer':{'s1':'막차가 먼저 떠나기'}})
api({'action':'next','code':code,'key':tk,'force':True})
for s in st[:3]: api({'action':'vote','code':code,'key':s['key'],'choices':['late','hall']})
api({'action':'plan','code':code,'key':st[0]['key'],'choices':['late','hall'],'reason':'소라와 할머니 먼저'})
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        errs=[]
        stu = await b.new_page(viewport={'width':1024,'height':768}); stu.on('pageerror', lambda e: errs.append('S:'+str(e)))
        await stu.goto('http://localhost:3031/'); await stu.wait_for_timeout(800)
        await stu.evaluate(f"localStorage.setItem('makcha3d-session', JSON.stringify({{code:'{code}',key:'{st[1]['key']}',seat:1,group:0,role:1}}));localStorage.setItem('makcha_tut','never');localStorage.setItem('makcha_open_seen','1')")
        await stu.goto('http://localhost:3031/'); await stu.wait_for_timeout(4000)
        t2 = await b.new_page(viewport={'width':1280,'height':1000}); t2.on('pageerror', lambda e: errs.append('T:'+str(e)))
        await t2.goto('http://localhost:3031/'); await t2.wait_for_timeout(600)
        await t2.evaluate(f"localStorage.setItem('makcha3d-session', JSON.stringify({{code:'{code}',key:'{tk}',teacher:true}}))")
        await t2.goto('http://localhost:3031/'); await t2.wait_for_timeout(4000)
        await t2.evaluate("document.getElementById('annIn').value='3분 남았어요! 증거를 모둠에 공유해요';document.getElementById('annGo').click()"); await t2.wait_for_timeout(500)
        await t2.evaluate("document.getElementById('pauseGo').click()"); await t2.wait_for_timeout(500)
        await t2.screenshot(path='tc1.png', full_page=True)
        await stu.wait_for_timeout(3500); await stu.screenshot(path='sc1.png')
        await t2.evaluate("document.getElementById('pauseGo').click()"); await t2.wait_for_timeout(300)
        await t2.evaluate("document.getElementById('resetGo').click()"); await t2.wait_for_timeout(300); await t2.fill('#rsIn', code); await t2.screenshot(path='tc2.png')
        await t2.evaluate("document.getElementById('rsGo').click()"); await t2.wait_for_timeout(1500)
        v=api({'action':'sync','code':code,'key':tk}); print('after reset members', v.get('count'), 'phase', v.get('phase'), 'proposals', v.get('proposals'))
        await stu.wait_for_timeout(3000); await stu.screenshot(path='sc2.png')
        print(errs)
        await b.close()
asyncio.run(main())
