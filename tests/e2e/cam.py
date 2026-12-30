import asyncio, json
from playwright.async_api import async_playwright
S='window.__makcha'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        pg = await b.new_page(viewport={'width':1100,'height':700})
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text[:200]) if m.type=='error' and 'Failed to load' not in m.text else None)
        await pg.goto('http://localhost:8765/index.html?c=1'); await pg.wait_for_timeout(300)
        await pg.evaluate("localStorage.clear();localStorage.setItem('makcha_tut','never');localStorage.setItem('makcha_open_seen','1');localStorage.setItem('makcha_q','low')")
        await pg.goto('http://localhost:8765/index.html?c=1'); await pg.wait_for_timeout(4000)
        await pg.click('#practiceBtn'); await pg.wait_for_timeout(300); await pg.click('#practiceGo'); await pg.wait_for_timeout(1800)
        for i in range(30):
            if await pg.is_visible('#vn'): await pg.keyboard.press('Space'); await pg.wait_for_timeout(150)
            else: break
        await pg.evaluate(f"(()=>{{const S={S};S.emoState={{once:new Proxy({{}},{{get:()=>true}})}};S.snsAt=0;S.nb.cases.road=true;S.sim.x=-22;S.sim.z=-30;}})()")
        await pg.wait_for_timeout(1500)
        info = lambda: pg.evaluate(f"(()=>{{const S={S};return {{px:S.sim.x.toFixed(2),pz:S.sim.z.toFixed(2),cx:S.cam.x.toFixed(2),cz:S.cam.z.toFixed(2),la:[S.camLA.x.toFixed(2),S.camLA.z.toFixed(2)],clock:S.sim.clock.toFixed(2),shot:!!S.camShot}}}})()")
        a = await info(); print('정지', json.dumps(a))
        # 1) 아주 짧게 움직이면 카메라 중심 유지(가운데 칸)
        await pg.keyboard.down('KeyD'); await pg.wait_for_timeout(120); await pg.keyboard.up('KeyD'); await pg.wait_for_timeout(1200)
        b1 = await info(); print('짧게 이동', json.dumps(b1))
        # 2) 오래 걸으면 앞쪽 보기
        await pg.keyboard.down('KeyD'); await pg.wait_for_timeout(1600)
        b2 = await info(); print('걷는 중', json.dumps(b2)); await pg.screenshot(path='cam_walk.png')
        await pg.keyboard.up('KeyD'); await pg.wait_for_timeout(1500)
        b3 = await info(); print('멈춤 후', json.dumps(b3))
        # 3) 건물 안 카메라 → 투명
        await pg.evaluate(f"(()=>{{const S={S};S.cam.zoomT=0.45;S.cam.zoom=0.45;}})()")
        await pg.keyboard.down('KeyD'); await pg.wait_for_timeout(1800); await pg.keyboard.up('KeyD'); await pg.wait_for_timeout(800)
        await pg.screenshot(path='cam_inside.png')
        await pg.evaluate(f"(()=>{{const S={S};S.cam.zoomT=1;}})()")
        # 4) 주민 가까이: 끌리기
        await pg.evaluate(f"(()=>{{const S={S};const n=S.npcs[0];S.sim.x=n.def.x+5;S.sim.z=n.def.z+1;}})()"); await pg.wait_for_timeout(2500)
        c = await pg.evaluate(f"(()=>{{const S={S};return {{cue:[S.camCue.x.toFixed(2),S.camCue.z.toFixed(2)],cueZoom:S.cam.cueZoom.toFixed(3)}}}})()"); print('주민 근처', json.dumps(c))
        await pg.screenshot(path='cam_cue.png')
        # 5) 버스 도착 비추기: 정류장에서 멀리, 버스 도착 직전
        await pg.evaluate(f"(()=>{{const S={S};S.sim.x=-60;S.sim.z=30;S.sim.clock=S.sim.busMin-0.4;}})()")
        shot=False
        for i in range(20):
            await pg.wait_for_timeout(300)
            st = await pg.evaluate(f"(()=>{{const S={S};return [!!S.camShot,S.sim.clock]}})()")
            if st[0]: shot=True; break
        cl1 = await pg.evaluate(f"{S}.sim.clock"); await pg.wait_for_timeout(1000); cl2 = await pg.evaluate(f"{S}.sim.clock")
        await pg.screenshot(path='cam_shot.png')
        print('버스 비추기', shot, '비추는 동안 시간 멈춤', abs(cl2-cl1)<1e-6, cl1, cl2)
        await pg.wait_for_timeout(2500)
        print('돌아옴', not await pg.evaluate(f"!!{S}.camShot"))
        # 6) 움직임 줄이기
        await pg.evaluate("localStorage.setItem('makcha_motion','reduce')")
        await pg.keyboard.down('KeyW'); await pg.wait_for_timeout(1500)
        r = await pg.evaluate(f"(()=>{{const S={S};return {{la:[S.camLA.x.toFixed(2),S.camLA.z.toFixed(2)]}}}})()"); print('줄이기 켬, 걷는 중', json.dumps(r))
        await pg.keyboard.up('KeyW')
        print('errors', errs[:5])
        await b.close()
asyncio.run(main())
