import asyncio, random, json, sys
from playwright.async_api import async_playwright
random.seed(7)
async def skipvn(pg):
    for i in range(40):
        st = await pg.evaluate("(()=>{const v=document.querySelector('#vn');if(v.classList.contains('hidden'))return 'none';const c=v.querySelector('.vn-choice');if(c){const cs=v.querySelectorAll('.vn-choice');cs[Math.floor(Math.random()*cs.length)].click();return 'c'}return 't'})()")
        if st=='t': await pg.keyboard.press('Space')
        if st=='none': break
        await pg.wait_for_timeout(180)
async def closeModals(pg):
    for i in range(6):
        vis = await pg.evaluate("!document.getElementById('modal').classList.contains('hidden')")
        if not vis: return
        await pg.evaluate("(()=>{const bs=[...document.querySelectorAll('#modalCard button')];const b=bs.find(x=>/닫기|나중에|확인|계속|좋아요|취소/.test(x.textContent))||bs[0]; b&&b.click()})()")
        await pg.wait_for_timeout(250)
async def run(b, role, tag):
    pg = await b.new_page(viewport={'width':1280,'height':800})
    errs=[]
    pg.on('pageerror', lambda e: errs.append('PAGE:'+str(e)[:300]))
    pg.on('console', lambda m: errs.append('CONSOLE:'+m.text[:300]) if m.type=='error' and 'net::' not in m.text and 'Failed to load resource' not in m.text else None)
    await pg.goto('http://localhost:8765/index.html?sw=1'); await pg.wait_for_timeout(300)
    await pg.evaluate("localStorage.clear();localStorage.setItem('makcha_tut','never');localStorage.setItem('makcha_open_seen','1')")
    await pg.goto('http://localhost:8765/index.html?sw=1'); await pg.wait_for_timeout(4000)
    await pg.click('#practiceBtn'); await pg.wait_for_timeout(300)
    await pg.evaluate(f"document.querySelector('[data-role=\"{role}\"]').click()")
    if role==1: await pg.evaluate("document.querySelector('#policyToggles [data-pol=hall]').click()")
    await pg.click('#practiceGo'); await pg.wait_for_timeout(1500)
    await pg.evaluate("document.getElementById('tourSkip')&&document.getElementById('tourSkip').click()")
    await pg.wait_for_timeout(1000); await skipvn(pg)
    keys=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','Space','KeyE','KeyG','KeyM','KeyN','Escape']
    for i in range(70):
        k=random.choice(keys)
        if k in ('KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft'):
            await pg.keyboard.down(k); await pg.wait_for_timeout(random.randint(150,700)); await pg.keyboard.up(k)
        else:
            await pg.keyboard.press(k); await pg.wait_for_timeout(120)
        if i%9==0:
            # 순간이동으로 여러 곳 방문
            await pg.evaluate("(()=>{const S=window.__makcha;const pts=[...S.npcs.map(n=>[n.def.x,n.def.z]),...S.spots.map(s=>[s.def.x,s.def.z]),...S.scrolls.map(s=>[s.law.x,s.law.z])];const p=pts[Math.floor(Math.random()*pts.length)];if(p){S.sim.x=p[0]+1.2;S.sim.z=p[1]+0.5;}})()")
            await pg.wait_for_timeout(600)
            await pg.evaluate("(()=>{const bs=[...document.querySelectorAll('#actions button')];if(bs.length)bs[Math.floor(Math.random()*bs.length)].click()})()")
            await pg.wait_for_timeout(400)
        await skipvn(pg)
        if random.random()<0.4:
            await pg.evaluate("(()=>{const bs=[...document.querySelectorAll('#modalCard button, #modalCard [data-o], #modalCard .chip, #modalCard [data-tab]')];if(bs.length)bs[Math.floor(Math.random()*bs.length)].click()})()")
            await pg.wait_for_timeout(200)
        await closeModals(pg)
    # 노트 모든 탭, 지도, 제안서, 리포트
    await pg.keyboard.press('KeyN'); await pg.wait_for_timeout(300)
    for t in ['laws','res','photos','cases','zq','story']:
        await pg.evaluate(f"(()=>{{const b=document.querySelector('[data-tab=\"{t}\"]');b&&b.click()}})()"); await pg.wait_for_timeout(150)
    await pg.evaluate("(()=>{const b=document.getElementById('nbRep');b&&b.click()})()"); await pg.wait_for_timeout(300)
    await closeModals(pg)
    await pg.keyboard.press('KeyM'); await pg.wait_for_timeout(500); await closeModals(pg)
    # 끝내기 → 결과 → 엔딩
    mode = await pg.evaluate("window.__makcha.mode + '/' + !!window.__makcha.sim")
    print('  mode before finish', mode)
    if not mode.endswith('true'):
        await pg.evaluate("(()=>{const b=document.getElementById('practiceGo');if(b&&b.offsetParent)b.click();})()"); await pg.wait_for_timeout(2500); await skipvn(pg)
    await pg.evaluate("window.__makcha.sim && window.__makcha.sim.giveUp && window.__makcha.sim.giveUp()"); await pg.wait_for_timeout(2500)
    await pg.evaluate("(()=>{const b=document.getElementById('endingBtn');b&&b.click()})()"); await pg.wait_for_timeout(800)
    for id in ['e1n','e3n','e4s','e5x']:
        await pg.wait_for_timeout(2200 if id=='e3n' else 600)
        await pg.evaluate(f"(()=>{{const b=document.getElementById('{id}');b&&b.click()}})()")
    await pg.wait_for_timeout(500)
    await closeModals(pg)
    await pg.evaluate("(()=>{const b=document.getElementById('explore');b&&b.click()})()"); await pg.wait_for_timeout(500)
    for i in range(10):
        await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(300); await pg.keyboard.up('KeyW')
    # 다시 시작
    await closeModals(pg)
    await pg.evaluate("document.getElementById('menuBtn').click()"); await pg.wait_for_timeout(300)
    await pg.evaluate("(()=>{const b=document.getElementById('mRe');b&&b.click()})()"); await pg.wait_for_timeout(2500)
    await skipvn(pg)
    st = await pg.evaluate("({mode:window.__makcha.mode, clock:window.__makcha.sim&&window.__makcha.sim.clock})")
    print(tag, json.dumps(st), 'errors:', len(errs))
    for e in sorted(set(errs))[:15]: print('   ', e)
    await pg.close()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        for r,t in [(0,'소라'),(1,'옥순'),(2,'준호')]:
            await run(b, r, t)
        await b.close()
asyncio.run(main())
