# 9단계 브라우저 점검 (연습 모드 · 시험용 교실 서버만 사용)
import asyncio, json, urllib.request
from playwright.async_api import async_playwright
R={}
def rec(k,ok,msg=''): R[k]=(ok,msg); print(('✅' if ok else '❌'), k, msg)
API='http://localhost:3031/api'
def api(d):
    req=urllib.request.Request(API,data=json.dumps(d).encode(),headers={'Content-Type':'application/json'})
    try: return json.loads(urllib.request.urlopen(req).read())
    except urllib.error.HTTPError as e: return json.loads(e.read())
async def skipvn(pg):
    for i in range(40):
        st = await pg.evaluate("(()=>{const v=document.querySelector('#vn');if(v.classList.contains('hidden'))return 'none';const c=v.querySelector('.vn-choice');if(c){c.click();return 'c'}return 't'})()")
        if st=='t': await pg.keyboard.press('Space')
        if st=='none': break
        await pg.wait_for_timeout(200)
async def start(b, role=0, picks=[], vp=(1280,800), base='http://localhost:8765/index.html?v=9'):
    pg = await b.new_page(viewport={'width':vp[0],'height':vp[1]})
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(base); await pg.wait_for_timeout(300)
    await pg.evaluate("localStorage.clear();localStorage.setItem('makcha_tut','never');localStorage.setItem('makcha_open_seen','1')")
    await pg.goto(base); await pg.wait_for_timeout(4200)
    await pg.click('#practiceBtn'); await pg.wait_for_timeout(300)
    await pg.evaluate(f"document.querySelector('[data-role=\"{role}\"]').click()")
    for p in picks: await pg.evaluate(f"document.querySelector('#policyToggles [data-pol={p}]').click()")
    await pg.click('#practiceGo'); await pg.wait_for_timeout(1500)
    await pg.evaluate("document.getElementById('tourSkip').click()")
    await pg.wait_for_timeout(1200); await skipvn(pg)
    return pg, errs
S='window.__makcha'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        # 13 캐릭터 변경
        pg, errs = await start(b, role=2)
        rec('13 캐릭터 변경', await pg.evaluate(f"{S}.sim.roleKey")=='junho')
        # 10 수집 아이템 중복
        law = await pg.evaluate(f"(()=>{{const sc={S}.scrolls[0];const s={S}.sim;s.x=sc.law.x+1;s.z=sc.law.z;return sc.law.id}})()")
        await pg.wait_for_timeout(1500); await skipvn(pg)
        btn = await pg.query_selector('#modalCard [data-o]')
        if btn: await btn.click(); await pg.wait_for_timeout(500)
        await pg.evaluate("(()=>{const b=[...document.querySelectorAll('#modalCard button')].find(x=>/닫기|확인|좋아요|계속/.test(x.textContent)); b&&b.click()})()")
        await pg.wait_for_timeout(500)
        n1 = await pg.evaluate(f"Object.keys({S}.nb.laws).length"); left = await pg.evaluate(f"{S}.scrolls.some(s=>s.law.id==='{law}')")
        await pg.evaluate(f"(()=>{{const s={S}.sim;s.x+=0.5;}})()"); await pg.wait_for_timeout(1500)
        n2 = await pg.evaluate(f"Object.keys({S}.nb.laws).length")
        rec('10 수집 아이템 중복 없음', n1==1 and n2==1 and not left, f'법전 {n1}→{n2}, 남은 두루마리 {left}')
        # 11 대화 중 돌발 사건 충돌
        await pg.evaluate(f"(()=>{{const S={S};S.snsAt=performance.now()-10;}})()")
        await pg.evaluate(f"(()=>{{const n={S}.npcs[0];const s={S}.sim;s.x=n.def.x+1.5;s.z=n.def.z;}})()")
        await pg.wait_for_timeout(800)
        await pg.evaluate("(()=>{const b=document.querySelector('[data-act=talk]'); b&&b.click()})()")
        await pg.wait_for_timeout(600)
        vnOpen = await pg.evaluate("!document.querySelector('#vn').classList.contains('hidden')")
        await pg.wait_for_timeout(1500)
        pinged = await pg.evaluate("document.querySelector('#vn .vn-text, #vn')?.textContent.includes('띠링')")
        rec('11 대화 중 돌발 사건이 끼어들지 않음', vnOpen and not pinged, f'대화창 {vnOpen}, 대화 중 알림 {pinged}')
        await skipvn(pg); await pg.wait_for_timeout(5500)
        later = await pg.evaluate("document.querySelector('#vn')?.textContent.includes('띠링') || !!document.querySelector('#vn:not(.hidden)')")
        rec('11-2 대화가 끝난 뒤 알림 표시', later, '')
        await skipvn(pg)
        # 14 다시 시작
        rid = await pg.evaluate(f"{S}.runId")
        await pg.click('#menuBtn'); await pg.wait_for_timeout(300)
        await pg.evaluate("document.getElementById('mRe').click()"); await pg.wait_for_timeout(2000)
        rid2 = await pg.evaluate(f"{S}.runId"); clock = await pg.evaluate(f"{S}.sim.clock")
        rec('14 다시 시작(상태 초기화)', rid2==rid+1 and clock < 16*60+1, f'runId {rid}→{rid2}, 시각 {clock:.1f}')
        print('errs', errs); await pg.close()
        # 18 해상도
        for vp in [(1920,1080),(1180,820),(1024,768),(800,1280)]:
            pg, errs = await start(b, role=0, vp=vp)
            ov = await pg.evaluate("""(()=>{const ids=['charCard','clockBox','questBox','mmWrap','actions','zoomBar'];const rs=ids.map(i=>[i,document.getElementById(i)?.getBoundingClientRect()]).filter(x=>x[1]&&x[1].width>0);const bad=[];
              for(let i=0;i<rs.length;i++)for(let j=i+1;j<rs.length;j++){const a=rs[i][1],c=rs[j][1];if(a.left<c.right-4&&c.left<a.right-4&&a.top<c.bottom-4&&c.top<a.bottom-4)bad.push(rs[i][0]+'/'+rs[j][0]);}
              const off=rs.filter(x=>x[1].right>innerWidth+2||x[1].bottom>innerHeight+2).map(x=>x[0]);return {bad,off}})()""")
            await pg.screenshot(path=f'res_{vp[0]}x{vp[1]}.png')
            rec(f'18 화면 {vp[0]}x{vp[1]}', not ov['bad'] and not ov['off'], json.dumps(ov,ensure_ascii=False))
            await pg.close()
        # 23 다른 모둠 마을 체험 + 26 새로고침 재접속 (시험용 교실 서버)
        t=api({'action':'create','groups':2}); code=t['code']; tk=t['key']
        st=[api({'action':'join','code':code,'seat':s}) for s in [0,3]]
        api({'action':'next','code':code,'key':tk,'force':True}); api({'action':'next','code':code,'key':tk,'force':True})
        api({'action':'plan','code':code,'key':st[0]['key'],'choices':['late','hall'],'reason':'a'})
        api({'action':'plan','code':code,'key':st[1]['key'],'choices':['stop','shade'],'reason':'b'})
        nx=api({'action':'next','code':code,'key':tk,'force':True}); print('phase', nx.get('phase'), nx.get('replayMap'))
        pg = await b.new_page(viewport={'width':1280,'height':800}); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://localhost:3031/'); await pg.wait_for_timeout(500)
        await pg.evaluate(f"localStorage.setItem('makcha3d-session', JSON.stringify({{code:'{code}',key:'{st[0]['key']}',seat:0,group:0,role:0}}));localStorage.setItem('makcha_tut','never');localStorage.setItem('makcha_open_seen','1')")
        await pg.goto('http://localhost:3031/'); await pg.wait_for_timeout(6000)
        await pg.evaluate("document.getElementById('tourSkip')&&document.getElementById('tourSkip').click()"); await pg.wait_for_timeout(500)
        picks = await pg.evaluate(f"{S}.sim && {S}.sim.picks")
        rec('23 다른 모둠 마을 체험(2모둠 정책 적용·변경 불가)', sorted(picks or [])==['shade','stop'], f'적용 정책 {picks}')
        await pg.evaluate(f"{S}.nb.laws.const34=true; (function(){{try{{localStorage.setItem(Object.keys(localStorage).find(k=>k.startsWith('makcha3d-nb'))||'x','')}}catch(e){{}}}})")
        await pg.reload(); await pg.wait_for_timeout(6000)
        back = await pg.evaluate(f"!!({S}.net && {S}.net.code==='{code}')")
        rec('26 새로고침 후 같은 자리로 재접속', back, '')
        print('errs', errs)
        await b.close()
    print(json.dumps({k:v[0] for k,v in R.items()}, ensure_ascii=False))
asyncio.run(main())
