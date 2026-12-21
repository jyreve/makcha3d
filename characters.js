// 사람 캐릭터 만들기 (주민 3명 · 마을 사람 NPC) — 로우폴리 3D
import * as THREE from './vendor/three.module.min.js';
import { ROLES } from './gameData.js';

export function makeMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.72,
    metalness: opts.metalness ?? 0.04,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1
  });
}
export function addShadow(obj, cast = true, receive = true) {
  obj.traverse(c => { if (c.isMesh) { c.castShadow = cast && !c.userData.noShadowCast; c.receiveShadow = receive; } });
  return obj;
}

const EYE = makeMat(0x2a2a30, { roughness: 0.3 });
const CHEEK = makeMat(0xff9d96, { roughness: 1, transparent: true, opacity: 0.75 });
const SHINE = makeMat(0xffffff, { roughness: 0.2, emissive: 0xffffff, emissiveIntensity: 0.6 });
const MOUTH = makeMat(0xb8504a, { roughness: 0.6 });

// 사람 한 명 (발바닥이 y=0, 키 약 1.5, 얼굴은 +z 방향)
export function buildPerson(o = {}) {
  const g = new THREE.Group();
  const skin = makeMat(o.skin ?? 0xf5d2b5, { emissive: 0xff9070, emissiveIntensity: 0.06 });
  const top = makeMat(o.top ?? 0x6b8fd6);
  const bottom = makeMat(o.bottom ?? 0x44506a);
  const shoe = makeMat(o.shoe ?? 0x3a3a3a);
  const hairM = makeMat(o.hair ?? 0x2b2222, { roughness: 0.9 });
  const limbs = {};

  // 다리 (엉덩이에서 회전)
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.09, 0.6, 0);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.42, 4, 8), o.skirt ? makeMat(o.sock ?? 0xffffff) : bottom);
    leg.position.y = -0.28;
    hip.add(leg);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), shoe);
    foot.scale.set(0.85, 0.6, 1.3);
    foot.position.set(0, -0.55, 0.035);
    hip.add(foot);
    g.add(hip);
    limbs[side < 0 ? 'legL' : 'legR'] = hip;
  }
  if (o.skirt) {
    const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.25, 0.26, 12), bottom);
    sk.position.y = 0.6;
    g.add(sk);
  }
  // 몸통
  const body = new THREE.Group();
  body.position.y = 0.66;
  g.add(body);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.26, 6, 12), top);
  torso.scale.z = 0.78;
  torso.position.y = 0.2;
  body.add(torso);
  if (o.coat) {
    const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.5, 12, 1, true), makeMat(0xffffff));
    coat.material.side = THREE.DoubleSide;
    coat.position.y = 0.12;
    body.add(coat);
  }
  if (o.vest) {
    const v = new THREE.Mesh(new THREE.CapsuleGeometry(0.178, 0.2, 6, 12), makeMat(o.vest));
    v.scale.z = 0.8; v.position.y = 0.22;
    body.add(v);
  }
  // 팔
  for (const side of [-1, 1]) {
    const sh = new THREE.Group();
    sh.position.set(side * 0.22, 0.36, 0);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.3, 4, 8), o.coat ? makeMat(0xffffff) : top);
    arm.position.y = -0.18;
    sh.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), skin);
    hand.position.y = -0.38;
    sh.add(hand);
    body.add(sh);
    limbs[side < 0 ? 'armL' : 'armR'] = sh;
  }
  // 머리 (귀여운 비율: 머리를 크게)
  const head = new THREE.Group();
  head.position.y = 0.64;
  body.add(head);
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.235, 20, 16), skin);
  face.scale.set(1, 0.96, 0.94);
  head.add(face);
  for (const ex of [-1, 1]) {
    // 귀
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), skin);
    ear.position.set(ex * 0.228, 0.0, 0); ear.scale.set(0.6, 1, 0.8); head.add(ear);
    // 눈(세로로 긴 동그라미 + 반짝)
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), EYE);
    e.position.set(ex * 0.082, 0.01, 0.2); e.scale.set(0.9, 1.35, 0.5); head.add(e);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), SHINE);
    hl.position.set(ex * 0.082 + 0.012, 0.035, 0.217); head.add(hl);
    // 눈썹
    const br = new THREE.Mesh(new THREE.CapsuleGeometry(0.008, 0.04, 3, 6), hairM);
    br.rotation.z = Math.PI / 2 + ex * 0.12; br.position.set(ex * 0.085, 0.085, 0.205); head.add(br);
    // 볼터치
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), CHEEK);
    c.position.set(ex * 0.135, -0.055, 0.17); c.scale.set(1, 0.6, 0.35); head.add(c);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.008, 6, 12, Math.PI), MOUTH);
  mouth.position.set(0, -0.06, 0.212); mouth.rotation.z = Math.PI; head.add(mouth);
  head.userData.mouth = mouth;
  // 머리카락: 뒤통수 + 앞머리 + 옆머리
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.25, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hairM);
  cap.rotation.x = -0.32; cap.position.y = 0.02; cap.scale.set(1.02, 1, 1);
  head.add(cap);
  const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.245, 16, 12), hairM);
  backHair.position.set(0, 0.01, -0.05); backHair.scale.set(1.03, 0.98, 0.9);
  head.add(backHair);
  const fringeN = o.elder ? 3 : 5;
  for (let i = 0; i < fringeN; i++) {
    const t = (i / (fringeN - 1) - 0.5);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), hairM);
    f.position.set(t * 0.3, 0.13 - Math.abs(t) * 0.05, 0.17 - Math.abs(t) * 0.06);
    f.scale.set(1, 0.75, 0.55); f.rotation.z = t * 0.6;
    head.add(f);
  }
  for (const ex of [-1, 1]) {
    const side = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, o.hairStyle === 'long' ? 0.24 : 0.08, 4, 8), hairM);
    side.position.set(ex * 0.2, o.hairStyle === 'long' ? -0.08 : 0.0, 0.07); head.add(side);
  }
  if (o.hairStyle === 'pony') {
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.014, 6, 12), makeMat(o.bag ?? 0xff6b60));
    tie.position.set(0, 0.06, -0.25); head.add(tie);
    const p = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.22, 6, 10), hairM);
    p.position.set(0, -0.08, -0.29); p.rotation.x = 0.35;
    head.add(p);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), hairM);
    tip.position.set(0, -0.22, -0.33); head.add(tip);
  } else if (o.hairStyle === 'bun') {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), hairM);
    b.position.set(0, 0.12, -0.23);
    head.add(b);
  } else if (o.hairStyle === 'long') {
    const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.2, 6, 12), hairM);
    back.position.set(0, -0.12, -0.1); back.scale.z = 0.7;
    head.add(back);
  } else {
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.1, 6), hairM);
    tuft.position.set(0.05, 0.26, 0.02); tuft.rotation.z = -0.5; head.add(tuft);
  }
  // 옷 디테일: 깃·넥타이·단추
  if (o.collar) {
    for (const ex of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 0.09), makeMat(0xffffff));
      col.position.set(ex * 0.06, 0.4, 0.09); col.rotation.set(-0.5, 0, ex * -0.5); body.add(col);
    }
  }
  if (o.tie) {
    const tie = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.16, 4), makeMat(o.tie));
    tie.position.set(0, 0.3, 0.145); tie.rotation.x = Math.PI; body.add(tie);
  }
  if (o.buttons) {
    for (let i = 0; i < 3; i++) {
      const bt = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), makeMat(o.buttons));
      bt.position.set(0, 0.32 - i * 0.09, 0.14); body.add(bt);
    }
  }
  if (o.glasses) {
    for (const ex of [-0.065, 0.065]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.008, 6, 14), makeMat(0x333333));
      ring.position.set(ex * 1.25, 0.015, 0.215);
      head.add(ring);
    }
  }
  // 모자
  if (o.hat === 'sun') {
    const hm = makeMat(o.hatColor ?? 0x8ad3f5);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.03, 20), hm);
    brim.position.y = 0.16; brim.scale.setScalar(1.15); head.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.14, 16), hm);
    crown.position.y = 0.24; crown.scale.setScalar(1.15); head.add(crown);
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.04, 16), makeMat(0xfff5db));
    rib.position.y = 0.2; rib.scale.setScalar(1.15); head.add(rib);
  } else if (o.hat === 'cap') {
    const hm = makeMat(o.hatColor ?? 0x2f4a7a);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.262, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hm);
    crown.position.y = 0.06; head.add(crown);
    const bill = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.18), hm);
    bill.position.set(0, 0.08, 0.25); head.add(bill);
  } else if (o.hat === 'helmet') {
    const hm = makeMat(o.hatColor ?? 0xf0b429);
    const crown = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hm);
    crown.position.y = 0.05; head.add(crown);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.03, 18), hm);
    rim.position.y = 0.05; head.add(rim);
  } else if (o.hat === 'nurse') {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.12), makeMat(0xffffff));
    c.position.set(0, 0.25, 0.04); head.add(c);
  }
  // 가방·지팡이
  if (o.bag) {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.34, 0.14), makeMat(o.bag));
    pack.position.set(0, 0.22, -0.2);
    body.add(pack);
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.05), makeMat(0xff9288));
    pocket.position.set(0, 0.14, -0.29);
    body.add(pocket);
  }
  if (o.cane) {
    const cane = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6), makeMat(0x6e472d));
    cane.position.set(0, -0.62, 0.06);
    limbs.armR.add(cane);
  }
  if (o.hunch) { body.rotation.x = 0.2; head.rotation.x = -0.15; }
  g.userData.limbs = limbs;
  g.userData.body = body;
  return g;
}

function wheelchair() {
  const g = new THREE.Group();
  const frame = makeMat(0x5b6670, { metalness: 0.4, roughness: 0.4 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.42), makeMat(0x2d3a4a));
  seat.position.y = 0.44; g.add(seat);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.42, 0.05), makeMat(0x2d3a4a));
  back.position.set(0, 0.68, -0.2); g.add(back);
  for (const sx of [-0.27, 0.27]) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.035, 8, 22), makeMat(0x2b2b2b));
    w.rotation.y = Math.PI / 2; w.position.set(sx, 0.3, -0.05); g.add(w);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10), frame);
    hub.rotation.z = Math.PI / 2; hub.position.set(sx, 0.3, -0.05); g.add(hub);
    const caster = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10), makeMat(0x2b2b2b));
    caster.rotation.z = Math.PI / 2; caster.position.set(sx * 0.8, 0.06, 0.24); g.add(caster);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.16, 6), frame);
    handle.rotation.x = Math.PI / 2; handle.position.set(sx * 0.7, 0.9, -0.28); g.add(handle);
    const rest = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.36), frame);
    rest.position.set(sx * 0.85, 0.6, 0); g.add(rest);
  }
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.14), frame);
  foot.position.set(0, 0.12, 0.3); g.add(foot);
  return g;
}

export const ROLE_LOOKS = [
  { skin: 0xffe0c7, hair: 0x2b2222, hairStyle: 'pony', top: 0x34466e, bottom: 0x2a3550, skirt: true, sock: 0xffffff, bag: 0xff6b60, shoe: 0x3b2c2c, collar: true, tie: 0xe0505a },
  { skin: 0xf2cfb0, hair: 0xdedede, hairStyle: 'bun', top: 0xb9a3d6, bottom: 0x7a6f86, hat: 'sun', hatColor: 0x8ad3f5, cane: true, hunch: true, shoe: 0x6b5a48, elder: true, buttons: 0xf6efe0 },
  { skin: 0xf5d2b5, hair: 0x3a2a1e, hairStyle: 'short', top: 0xffffff, vest: 0x48a162, bottom: 0x4a5468, shoe: 0x2e7d4f, buttons: 0x2e7d4f }
];

export function buildCharacter(roleIndex) {
  const root = new THREE.Group();
  const accent = ROLES[roleIndex].accentColor;
  const baseRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 28), makeMat(accent, { emissive: accent, emissiveIntensity: 0.45 }));
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.04;
  root.add(baseRing);
  const actor = new THREE.Group();
  root.add(actor);
  const p = buildPerson(ROLE_LOOKS[roleIndex]);
  if (roleIndex === 2) {
    // 준호: 휠체어 + 뒤에서 미는 보호자
    const wc = wheelchair();
    actor.add(wc);
    p.position.set(0, -0.12, 0.02);
    p.userData.limbs.legL.rotation.x = -1.45;
    p.userData.limbs.legR.rotation.x = -1.45;
    p.userData.limbs.armL.rotation.x = -0.5;
    p.userData.limbs.armR.rotation.x = -0.5;
    actor.add(p);
    const guardian = buildPerson({ skin: 0xf0c8a8, hair: 0x3b2a20, hairStyle: 'long', top: 0x52828c, bottom: 0x444c55, shoe: 0x333333 });
    guardian.scale.setScalar(1.12);
    guardian.position.set(0, 0, -0.62);
    guardian.userData.limbs.armL.rotation.x = -1.0;
    guardian.userData.limbs.armR.rotation.x = -1.0;
    actor.add(guardian);
    root.userData.wheels = wc;
    root.userData.limbs = { legL: guardian.userData.limbs.legL, legR: guardian.userData.limbs.legR };
  } else {
    actor.add(p);
    root.userData.limbs = p.userData.limbs;
  }
  root.userData.actor = actor;
  root.userData.baseRing = baseRing;
  return addShadow(root);
}

export function buildNPC(n) {
  const job = n.id;
  const look = {
    skin: n.skin ?? [0xf5d2b5, 0xeec4a2, 0xf8dcc4][(n.name.length) % 3],
    hair: n.elder ? 0xd9d9d9 : [0x2b2222, 0x4a3426, 0x1f1a1a][(n.name.length) % 3],
    hairStyle: n.elder ? 'short' : ['short', 'long', 'bun'][(n.name.length) % 3], elder: !!n.elder, collar: !n.elder,
    top: n.cloth, bottom: n.acc, hunch: !!n.elder, glasses: job === 'pharm' || job === 'counselor'
  };
  if (job === 'pharm' || job === 'schoolnurse') look.coat = true;
  if (job === 'fire') { look.hat = 'helmet'; look.hatColor = 0xf0b429; }
  if (job === 'police') { look.hat = 'cap'; look.hatColor = 0x1b2a44; }
  if (job === 'driver') { look.hat = 'cap'; look.hatColor = 0x2d6b5a; }
  if (job === 'visitnurse') look.hat = 'nurse';
  if (job === 'chief') { look.hat = 'cap'; look.hatColor = 0x8a6d4f; }
  if (n.hair) { look.hair = n.hair; }
  if (n.hairStyle) look.hairStyle = n.hairStyle;
  if (n.hat) { look.hat = n.hat; look.hatColor = n.hatColor; }
  const p = buildPerson(look);
  if (n.wheel) {
    // 휠체어에 앉은 사람
    const g = new THREE.Group();
    g.add(wheelchair());
    p.position.set(0, -0.12, 0.02);
    p.userData.limbs.legL.rotation.x = -1.45; p.userData.limbs.legR.rotation.x = -1.45;
    p.userData.limbs.armL.rotation.x = -0.4; p.userData.limbs.armR.rotation.x = -0.4;
    g.add(p);
    g.userData.limbs = {};
    return addShadow(g);
  }
  if (n.child) {
    const g = new THREE.Group(); p.scale.setScalar(0.78); g.add(p);
    g.userData.limbs = p.userData.limbs;
    return addShadow(g);
  }
  return addShadow(p);
}
