import asyncio, sys
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        for role in [0,1,2]:
            pg = await b.new_page(viewport={'width':900,'height':700})
            errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text[:200]) if m.type=='error' and 'Failed to load' not in m.text else None)
            await pg.goto('http://localhost:8765/index.html?w=1'); await pg.wait_for_timeout(300)
            await pg.evaluate("localStorage.clear();localStorage.setItem('makcha_tut','never');localStorage.setItem('makcha_open_seen','1');localStorage.setItem('makcha_q','low')")
            await pg.goto('http://localhost:8765/index.html?w=1'); await pg.wait_for_timeout(4000)
            await pg.click('#practiceBtn'); await pg.wait_for_timeout(300)
            await pg.evaluate(f"document.querySelector('[data-role=\"{role}\"]').click()")
            await pg.click('#practiceGo'); await pg.wait_for_timeout(1800)
            for i in range(30):
                if await pg.is_visible('#vn'): await pg.keyboard.press('Space'); await pg.wait_for_timeout(150)
                else: break
            await pg.evaluate("(()=>{const S=window.__makcha;S.cam.zoom=0.45;S.emoState={once:new Proxy({}, {get:()=>true})};S.snsAt=0;S.roadArmed=false;S.nb.cases.road=true;S.sim.x=-22;S.sim.z=-30;document.querySelectorAll('#hud > *').forEach(e=>e.style.visibility='hidden');})()")
            await pg.wait_for_timeout(1500)
            for key,tag in [('KeyS','front'),('KeyD','side'),('KeyW','back')]:
                await pg.keyboard.down(key)
                for f in range(6):
                    await pg.wait_for_timeout(150)
                    await pg.screenshot(path=f'wk{role}_{tag}_{f}.png', clip={'x':300,'y':170,'width':300,'height':360})
                await pg.keyboard.up(key)
                await pg.evaluate("(()=>{const S=window.__makcha;S.sim.x=-22;S.sim.z=-30;})()"); await pg.wait_for_timeout(700)
            print(role, errs[:3])
            await pg.close()
        await b.close()
asyncio.run(main())
