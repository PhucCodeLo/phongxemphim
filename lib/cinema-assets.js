import * as THREE from './three.module.js';

/**
 * Bộ assets 3D procedural PBR cho rạp phim "Chuyến Xe Đêm"
 * - Không cần tải file .glb nặng, tối ưu tốc độ trên Vercel & điện thoại tầm trung.
 * - Bao gồm texture albedo + bumpMap + roughness cho nhung đỏ, da chần bông, vải dệt hoodie, thảm rạp.
 */

function roundedShape(w, h, r) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2); s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return s;
}

export function createVelvetMaps(baseHex = '#941928', quilted = true) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8000; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,210,210,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  const b = document.createElement('canvas'); b.width = 512; b.height = 512;
  const bctx = b.getContext('2d'); bctx.fillStyle = '#999'; bctx.fillRect(0, 0, 512, 512);
  if (quilted) {
    for (let x = 0; x < 512; x += 128) {
      const g = ctx.createLinearGradient(x, 0, x + 128, 0);
      g.addColorStop(0, 'rgba(0,0,0,0.38)'); g.addColorStop(0.2, 'rgba(255,255,255,0.07)');
      g.addColorStop(0.8, 'rgba(255,255,255,0.07)'); g.addColorStop(1, 'rgba(0,0,0,0.38)');
      ctx.fillStyle = g; ctx.fillRect(x, 0, 128, 512);
      bctx.fillStyle = '#2a2a2a'; bctx.fillRect(x, 0, 6, 512);
      bctx.fillStyle = '#d0d0d0'; bctx.fillRect(x + 28, 0, 72, 512);
    }
  }
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bump = new THREE.CanvasTexture(b); bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  return { map, bump };
}

export function createDiamondQuiltMaps(baseHex = '#6e0f1f') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d'); ctx.fillStyle = baseHex; ctx.fillRect(0, 0, 512, 512);
  const b = document.createElement('canvas'); b.width = 512; b.height = 512;
  const bctx = b.getContext('2d'); bctx.fillStyle = '#d8d8d8'; bctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(0,0,0,0.42)'; ctx.lineWidth = 4;
  bctx.strokeStyle = '#1f1f1f'; bctx.lineWidth = 8;
  for (let i = -512; i < 1024; i += 96) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 512, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i + 512, 0); ctx.lineTo(i, 512); ctx.stroke();
    bctx.beginPath(); bctx.moveTo(i, 0); bctx.lineTo(i + 512, 512); bctx.stroke();
    bctx.beginPath(); bctx.moveTo(i + 512, 0); bctx.lineTo(i, 512); bctx.stroke();
  }
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bump = new THREE.CanvasTexture(b); bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  return { map, bump };
}

export function createCinemaCarpetMaterial(repeatX = 8, repeatY = 8) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#10152b'; ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6500; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(90,120,210,0.06)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }
  ctx.strokeStyle = 'rgba(72, 114, 212, 0.24)'; ctx.lineWidth = 2;
  for (let y = 0; y < 512; y += 64) for (let x = 0; x < 512; x += 64) {
    ctx.beginPath(); ctx.moveTo(x + 32, y + 10); ctx.lineTo(x + 54, y + 32);
    ctx.lineTo(x + 32, y + 54); ctx.lineTo(x + 10, y + 32); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = 'rgba(138, 92, 224, 0.22)';
    ctx.beginPath(); ctx.arc(x + 32, y + 32, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(repeatX, repeatY);
  return new THREE.MeshStandardMaterial({ map, roughness: 0.9 });
}

export function createCinemaSeat(label = 'C9', sharedMaterials = null) {
  const g = new THREE.Group();
  const mats = sharedMaterials || {
    velvet: new THREE.MeshStandardMaterial({ ...(() => { const m = createVelvetMaps('#941928', true); return { map: m.map, bumpMap: m.bump }; })(), bumpScale: 0.03, roughness: 0.86, metalness: 0.04 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xdba94f, metalness: 0.82, roughness: 0.28 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x1d2029, metalness: 0.65, roughness: 0.36 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x16181f, roughness: 0.52, metalness: 0.12 }),
  };

  const base = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.44), mats.metal);
  base.position.set(0, 0.025, 0.08); g.add(base);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.38, 16), mats.metal);
  ped.position.set(0, 0.21, 0.08); g.add(ped);

  const cushGeo = new THREE.ExtrudeGeometry(roundedShape(0.84, 0.68, 0.14), { depth: 0.16, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.045, bevelSegments: 5 });
  cushGeo.rotateX(Math.PI / 2);
  const cush = new THREE.Mesh(cushGeo, mats.velvet); cush.position.set(0, 0.56, 0.02); cush.castShadow = true; cush.receiveShadow = true; g.add(cush);

  const backGroup = new THREE.Group(); backGroup.position.set(0, 0.52, 0.34); backGroup.rotation.x = 0.14;
  const backGeo = new THREE.ExtrudeGeometry(roundedShape(0.84, 0.94, 0.16), { depth: 0.14, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.045, bevelSegments: 5 });
  const back = new THREE.Mesh(backGeo, mats.velvet); back.position.set(0, 0.48, -0.07); back.castShadow = true; backGroup.add(back);
  const headPillow = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.62, 18), mats.velvet);
  headPillow.rotation.z = Math.PI / 2; headPillow.scale.set(0.85, 1, 1.3); headPillow.position.set(0, 0.86, -0.14); backGroup.add(headPillow);
  const shell = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.92, 0.06), mats.plastic); shell.position.set(0, 0.48, 0.12); backGroup.add(shell);

  const bc = document.createElement('canvas'); bc.width = 128; bc.height = 64;
  const bctx = bc.getContext('2d'); bctx.fillStyle = '#1b1d24'; bctx.fillRect(0, 0, 128, 64);
  bctx.strokeStyle = '#d9a84e'; bctx.lineWidth = 5; bctx.strokeRect(4, 4, 120, 56);
  bctx.fillStyle = '#ffe9bd'; bctx.font = 'bold 30px system-ui, sans-serif'; bctx.textAlign = 'center'; bctx.textBaseline = 'middle'; bctx.fillText(label, 64, 34);
  const badge = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.12), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(bc) }));
  badge.position.set(0, 0.8, 0.155); backGroup.add(badge);
  g.add(backGroup);

  [-0.51, 0.51].forEach((ax, idx) => {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.42), mats.metal); pillar.position.set(ax, 0.4, 0.16); g.add(pillar);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.58), mats.plastic); pad.position.set(ax, 0.65, 0.08); g.add(pad);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 0.04), mats.gold); trim.position.set(ax, 0.65, -0.21); g.add(trim);
    if (idx === 1) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 10, 20), mats.gold); ring.rotation.x = Math.PI / 2; ring.position.set(ax, 0.688, -0.11); g.add(ring);
      const well = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.02, 16), new THREE.MeshBasicMaterial({ color: 0x050608 })); well.position.set(ax, 0.682, -0.11); g.add(well);
    }
  });
  const underLed = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.018, 0.02), new THREE.MeshBasicMaterial({ color: 0xffc975 }));
  underLed.position.set(0, 0.06, -0.28); g.add(underLed);
  return g;
}

export function createVipCoupleSeat() {
  const g = new THREE.Group();
  const q = createDiamondQuiltMaps('#6e0f1f');
  const vipMat = new THREE.MeshStandardMaterial({ map: q.map, bumpMap: q.bump, bumpScale: 0.045, roughness: 0.42, metalness: 0.14 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xdba94f, metalness: 0.82, roughness: 0.28 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x1d2029, metalness: 0.65, roughness: 0.36 });

  const plat = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.12, 1.05), metal); plat.position.set(0, 0.06, 0.05); g.add(plat);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.04, 1.09), gold); trim.position.set(0, 0.03, 0.05); g.add(trim);
  [-0.5, 0.5].forEach(cx => {
    const sGeo = new THREE.ExtrudeGeometry(roundedShape(0.88, 0.72, 0.14), { depth: 0.2, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: 5 });
    sGeo.rotateX(Math.PI / 2);
    const cush = new THREE.Mesh(sGeo, vipMat); cush.position.set(cx, 0.58, 0); cush.castShadow = true; g.add(cush);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.22, 0.12), vipMat); foot.position.set(cx, 0.3, -0.44); foot.rotation.x = -0.35; g.add(foot);
    const bGeo = new THREE.ExtrudeGeometry(roundedShape(0.88, 1.02, 0.16), { depth: 0.18, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: 5 });
    const back = new THREE.Mesh(bGeo, vipMat); back.position.set(cx, 1.0, 0.28); back.rotation.x = 0.2; g.add(back);
    const bolster = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.7, 18), vipMat); bolster.rotation.z = Math.PI / 2; bolster.position.set(cx, 1.44, 0.3); g.add(bolster);
  });
  const con = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.52, 0.66), metal); con.position.set(0, 0.42, 0.04); g.add(con);
  [-0.22, 0.02].forEach(cz => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.014, 10, 20), gold); r.rotation.x = Math.PI / 2; r.position.set(0, 0.69, cz); g.add(r); });
  [-1.02, 1.02].forEach(ax => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.78), vipMat); arm.position.set(ax, 0.46, 0.04); g.add(arm);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 0.74), gold); cap.position.set(ax, 0.76, 0.04); g.add(cap);
  });
  return g;
}

export function createViewerCharacter({ shirtColor = '#3c7d88', hairColor = '#241917', skinTone = '#f0c7ab' } = {}) {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group(); root.add(bodyPivot);
  const skinMat = new THREE.MeshStandardMaterial({ color: skinTone, roughness: 0.62 });
  const fc = document.createElement('canvas'); fc.width = 256; fc.height = 256;
  const ctx = fc.getContext('2d'); ctx.fillStyle = skinTone; ctx.fillRect(0, 0, 256, 256);
  [93, 163].forEach(ex => {
    ctx.fillStyle = '#fcfaf7'; ctx.beginPath(); ctx.ellipse(ex, 122, 12, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2c1e1a'; ctx.beginPath(); ctx.ellipse(ex, 122, 8, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex + 3, 118, 2.8, 0, Math.PI * 2); ctx.fill();
  });
  ctx.strokeStyle = '#9f574b'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(128, 152, 15, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();

  const headMat = new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(fc), roughness: 0.56 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.72 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.88 });
  const jeansMat = new THREE.MeshStandardMaterial({ color: 0x2c384b, roughness: 0.9 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf2ece1, roughness: 0.48 });

  const makeLeg = (s) => {
    const l = new THREE.Group(); l.position.set(s * 0.12, 0.72, 0);
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.66, 16), jeansMat); t.position.y = -0.33; l.add(t);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 0.27), shoeMat); sole.position.set(0, -0.68, 0.045); l.add(sole);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.085, 0.23), new THREE.MeshStandardMaterial({ color: 0x3b4454, roughness: 0.6 })); upper.position.set(0, -0.625, 0.02); l.add(upper);
    return l;
  };
  const leftLeg = makeLeg(-1), rightLeg = makeLeg(1); bodyPivot.add(leftLeg, rightLeg);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.62, 20), shirtMat); torso.position.y = 1.03; bodyPivot.add(torso);
  const hood = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.055, 12, 22), shirtMat); hood.rotation.x = Math.PI / 2; hood.position.set(0, 1.32, -0.05); bodyPivot.add(hood);

  const makeArm = (s) => {
    const a = new THREE.Group(); a.position.set(s * 0.27, 1.28, 0);
    const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.5, 14), shirtMat); sl.position.y = -0.25; a.add(sl);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 12), skinMat); h.position.y = -0.52; a.add(h);
    return a;
  };
  const leftArm = makeArm(-1), rightArm = makeArm(1); bodyPivot.add(leftArm, rightArm);

  const headGroup = new THREE.Group(); headGroup.position.y = 1.62;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 28, 24), headMat); head.rotation.y = -Math.PI / 2; headGroup.add(head);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.246, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat); cap.position.y = 0.026; headGroup.add(cap);
  bodyPivot.add(headGroup);

  return {
    root, bodyPivot, leftLeg, rightLeg, leftArm, rightArm,
    update(pose, t) {
      if (pose === 'sit') {
        bodyPivot.position.y = -0.14 + Math.sin(t * 2) * 0.008;
        leftLeg.rotation.x = rightLeg.rotation.x = -1.35;
        leftArm.rotation.x = rightArm.rotation.x = -0.35;
      } else if (pose === 'walk') {
        leftLeg.rotation.x = Math.sin(t * 7) * 0.48; rightLeg.rotation.x = -Math.sin(t * 7) * 0.48;
        leftArm.rotation.x = -Math.sin(t * 7) * 0.42; rightArm.rotation.x = Math.sin(t * 7) * 0.42;
        bodyPivot.position.y = Math.abs(Math.sin(t * 7)) * 0.04;
      } else {
        bodyPivot.position.y = 0; leftLeg.rotation.x = rightLeg.rotation.x = 0;
        leftArm.rotation.x = rightArm.rotation.x = 0;
      }
    }
  };
}
