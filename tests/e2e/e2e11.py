import asyncio
from playwright.async_api import async_playwright
exec(open('e2e.py').read().split("S='window.__makcha'")[0].split("async def skipvn")[0])
exec("async def skipvn"+open('e2e.py').read().split("async def skipvn")[1].split("S='window.__makcha'")[0])
S='window.__makcha'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        pg, errs = await start(b, role=0)
        await pg.evaluate(f"(()=>{{const S={S};S.snsAt=0;const n=S.npcs.find(n=>n.def.id==='pharm')||S.npcs[0];const s=S.sim;s.x=n.def.x+1.5;s.z=n.def.z;}})()")
        await pg.wait_for_timeout(900)
        await pg.evaluate("(()=>{const b=document.querySelector('[data-act=talk]'); b&&b.click()})()")
        await pg.wait_for_timeout(500)
        talk = await pg.evaluate("!document.querySelector('#vn').classList.contains('hidden')")
        await pg.evaluate(f"{S}.snsAt=performance.now()-10")
        await pg.wait_for_timeout(2500)
        txt = await pg.evaluate("document.querySelector('#vn').textContent")
        rec('11 대화 중 돌발 사건이 끼어들지 않음', talk and '띠링' not in txt, f'대화창 {talk}')
        await skipvn(pg)
        await pg.evaluate(f"(()=>{{const s={S}.sim;s.x=-60;s.z=40;}})()")  # 목표 지점에서 떨어진 곳
        ok=False
        for i in range(14):
            await pg.wait_for_timeout(700)
            t = await pg.evaluate("document.querySelector('#vn').classList.contains('hidden')?'':document.querySelector('#vn').textContent")
            if '띠링' in t: ok=True; break
        rec('11-2 대화가 끝나고 잠시 뒤 알림 표시', ok, f'{(i+1)*0.7:.1f}초 후' if ok else '')
        print(errs); await b.close()
asyncio.run(main())
