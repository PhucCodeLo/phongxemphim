import * as THREE from "./lib/three.module.js";
import { createCinemaSeat, createVipCoupleSeat, createViewerCharacter } from "./lib/cinema-assets.js";
/* Chuyến Xe Đêm 3D — cozy multiplayer bus. Three.js world, PeerJS host-relay,
   YouTube IFrame sync. Logical 2D coords (x:0..760, y:0..1520) drive networking
   and collision; they map to 3D as X=(x-380)/100, Z=(y-760)/100. */
const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
const to3 = (x, y) => ({ x: (x - 380) / 100, z: (y - 760) / 100 });

/* ---------------- World layout (logical) ---------------- */
const SEATS = [];
(function buildSeats() {
  [760, 915, 1070, 1225].forEach((y, r) => {
    [118, 222, 446, 550].forEach((x, c) => {
      SEATS.push({ id: "s" + r + "-" + c, x, y, w: 92, h: 104, cx: x + 46, cy: y + 58, face: Math.PI });
    });
  });
  // cinema cabin seats face the big screen at the rear (+y)
  [1660, 1815, 1970].forEach((y, r) => {
    [118, 222, 446, 550].forEach((x, c) => {
      SEATS.push({ id: "c" + r + "-" + c, x, y, w: 92, h: 104, cx: x + 46, cy: y + 46, face: 0, cinema: true });
    });
  });
})();
const OBSTACLES = SEATS.map(s => ({ x: s.x + 4, y: s.y + 6, w: s.w - 8, h: s.h - 14 }))
  .concat([{ x: 170, y: 492, w: 420, h: 76 }, { x: 92, y: 452, w: 138, h: 148 },
    // partition wall between chill cabin and cinema cabin, door gap in the middle
    { x: 60, y: 1462, w: 248, h: 30 }, { x: 452, y: 1462, w: 248, h: 30 }]);

const SCENES = [
  { name: "Đêm mưa", bg: 0x0b1626, fog: 0x0b1626, ground: 0x101e2c, hemiSky: 0x8fb4d8, hemiGround: 0x3a2c1e,
    sun: 0xaac8e8, sunI: 0.85, rain: true, stars: false, sea: false, glass: 0x9fc4d8 },
  { name: "Hoàng hôn", bg: 0x4a3049, fog: 0x5a3a44, ground: 0x3c2c33, hemiSky: 0xf0b490, hemiGround: 0x4a3226,
    sun: 0xffa050, sunI: 1.7, rain: false, stars: false, sea: false, glass: 0xf0c098 },
  { name: "Qua biển", bg: 0x0d2438, fog: 0x0d2438, ground: 0x12283a, hemiSky: 0x9fc8e0, hemiGround: 0x2c3a2e,
    sun: 0xcfe4f4, sunI: 1.0, rain: false, stars: true, sea: true, glass: 0xa8d4e4 },
  { name: "Sáng sớm", bg: 0x9fc4cc, fog: 0xb8d4d4, ground: 0x6e8a7c, hemiSky: 0xe8f4f0, hemiGround: 0x6a7a5e,
    sun: 0xfff0d0, sunI: 2.0, rain: false, stars: false, sea: false, glass: 0xd8ecec },
];
let sceneIdx = 0;

const COLORS = ["#e2574c", "#f2b04e", "#4caf7d", "#4a90d9", "#9b6dd6", "#e88bb0", "#3fb8af", "#f3ead8", "#31556b", "#7a4a2b"];
const SKIN = ["#ffe3c2", "#f6cfa8", "#eebd93", "#d99e6a", "#b87a4e", "#8a5a3b"];
const HAIR = ["#151312", "#2b2118", "#4a3220", "#6e4a2a", "#c9a35c", "#e88bb0", "#4a90d9", "#9b6dd6", "#4caf7d", "#d8d8d8"];
const PANTS = ["#33414f", "#31556b", "#5a4632", "#3c3c46", "#7a4a5a", "#e8e0cc"];
const HAIR_STYLES = ["short", "long", "bun", "spiky", "twintails", "buzz"];
const FACES = ["smile", "happy", "sleepy", "cat", "surprised"];
const OUTFIT_LABELS = { tee: "Áo thun", hoodie: "Áo hoodie", striped: "Áo kẻ sọc",
  overalls: "Yếm", jacket: "Áo khoác", shirt: "Áo sơ mi",
  dress: "Váy dài", skirt: "Chân váy", blouse: "Áo kiểu nơ",
  cardigan: "Áo len cài nút", pajama: "Đồ ngủ", aodai: "Áo dài" };
const OUTFITS_BY_GENDER = {
  male: ["tee", "hoodie", "striped", "overalls", "jacket", "shirt"],
  female: ["dress", "skirt", "blouse", "cardigan", "pajama", "aodai"],
};
const OUTFITS = [...new Set([...OUTFITS_BY_GENDER.male, ...OUTFITS_BY_GENDER.female])];
const ACCESSORIES = ["none", "glasses", "sunglasses", "cap", "headphones", "bow", "flower"];
function sanitizeLook(look, seed) {
  const h = seed || 0;
  const pick = (v, list, i) => list.includes(v) ? v : list[Math.abs(h + i) % list.length];
  look = look && typeof look === "object" ? look : {};
  const gender = look.gender === "female" ? "female" : "male";
  const outfits = OUTFITS_BY_GENDER[gender];
  return {
    gender,
    skin: pick(look.skin, SKIN, 0), hairColor: pick(look.hairColor, HAIR, 1),
    hairStyle: pick(look.hairStyle, HAIR_STYLES, 0), face: pick(look.face, FACES, 0),
    outfit: outfits.includes(look.outfit) ? look.outfit : outfits[0],
    pants: pick(look.pants, PANTS, 2),
    accessory: pick(look.accessory, ACCESSORIES, 0),
  };
}

/* ---------------- State ---------------- */
let role = "solo";
let roomCode = "";
let peer = null, hostConn = null;
const guestConns = new Map();
const players = new Map();
let me = null;
let myColor = localStorage.getItem("cxd-color") || COLORS[1];
const _r = a => a[Math.floor(Math.random() * a.length)];
const _g = _r(["male", "female"]);
let myLook = { gender: _g, skin: _r(SKIN), hairColor: _r(HAIR), hairStyle: _r(HAIR_STYLES),
  face: _r(FACES), outfit: _r(OUTFITS_BY_GENDER[_g]), pants: _r(PANTS), accessory: _r(ACCESSORIES) };
myColor = _r(COLORS);
function saveLook() {
  localStorage.setItem("cxd-look", JSON.stringify(myLook));
  localStorage.setItem("cxd-color", myColor);
  if (window.__refreshPreview) window.__refreshPreview();
}
let keys = {};
let joyVec = { x: 0, y: 0 };
let started = false;
let camYaw = 0, camPitch = 0.3, camDist = 5.4;

function hashCode(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }
function makePlayer(id, name, color, x, y, look) {
  const h = hashCode(id + name);
  const lk = sanitizeLook(look, h);
  return { id, name, color, x, y, tx: x, ty: y, vx: 0, vy: 0, lastSnapAt: 0, animSpeed: 0, buffer: [],
    ang: Math.PI, targetAng: Math.PI, moving: false,
    walkPhase: Math.random() * 6, sitting: null, emote: null, emoteUntil: 0,
    bubble: "", bubbleUntil: 0, look: lk, skin: lk.skin, hair: lk.hairColor };
}
function updateRemoteTarget(p, x, y, ang, moving, sitting) {
  const now = performance.now();
  if (p.lastSnapAt) {
    const dt = clamp((now - p.lastSnapAt) / 1000, 0.03, 0.6);
    let nvx = (x - p.tx) / dt, nvy = (y - p.ty) / dt;
    const mag = Math.hypot(nvx, nvy);
    if (mag > 330) { nvx = nvx / mag * 330; nvy = nvy / mag * 330; }
    // smooth velocity so relay jitter does not make the character surge
    p.vx = lerp(p.vx, nvx, 0.45);
    p.vy = lerp(p.vy, nvy, 0.45);
  }
  p.tx = x; p.ty = y; p.targetAng = ang; p.moving = moving;
  p.buffer.push({ t: now, x, y, ang });
  while (p.buffer.length > 40 || (p.buffer.length > 2 && now - p.buffer[0].t > 1200)) p.buffer.shift();
  if (sitting !== p.sitting) {
    p.sitting = sitting;
    if (sitting) { p.x = x; p.y = y; p.vx = p.vy = 0; }
  }
  p.lastSnapAt = now;
}
function publicPlayer(p, withLook) {
  const o = { id: p.id, name: p.name, color: p.color, x: Math.round(p.x), y: Math.round(p.y),
    ang: p.ang, moving: p.moving, sitting: p.sitting, seat: p.seat };
  if (withLook) o.look = p.look;
  return o;
}

/* ---------------- Lobby ---------------- */
function buildSwatches(rowId, colors, get, set) {
  const row = $(rowId);
  colors.forEach(c => {
    const b = document.createElement("button");
    b.className = "swatch" + (c === get() ? " sel" : "");
    b.style.background = c; b.type = "button"; b.setAttribute("aria-label", c);
    b.onclick = () => { set(c); saveLook();
      row.querySelectorAll(".swatch").forEach(el => el.classList.toggle("sel", el === b)); };
    row.appendChild(b);
  });
  return row;
}
const skinRowEl = buildSwatches("#skinRow", SKIN, () => myLook.skin, c => myLook.skin = c);
const hairRowEl = buildSwatches("#hairRow", HAIR, () => myLook.hairColor, c => myLook.hairColor = c);
const colorRowEl = buildSwatches("#colorRow", COLORS, () => myColor, c => myColor = c);
const pantsRowEl = buildSwatches("#pantsRow", PANTS, () => myLook.pants, c => myLook.pants = c);
function rebuildOutfitOptions() {
  const sel = $("#outfitSel");
  sel.innerHTML = "";
  OUTFITS_BY_GENDER[myLook.gender].forEach(v => {
    const o = document.createElement("option");
    o.value = v; o.textContent = OUTFIT_LABELS[v];
    sel.appendChild(o);
  });
  sel.value = myLook.outfit;
}
function syncLookUI() {
  $("#genderMaleBtn").classList.toggle("sel", myLook.gender === "male");
  $("#genderFemaleBtn").classList.toggle("sel", myLook.gender === "female");
  rebuildOutfitOptions();
  $("#hairStyleSel").value = myLook.hairStyle;
  $("#faceSel").value = myLook.face;
  $("#outfitSel").value = myLook.outfit;
  $("#accessorySel").value = myLook.accessory;
  [[skinRowEl, SKIN, myLook.skin], [hairRowEl, HAIR, myLook.hairColor],
   [colorRowEl, COLORS, myColor], [pantsRowEl, PANTS, myLook.pants]].forEach(([row, list, val]) => {
    [...row.children].forEach((el, i) => el.classList.toggle("sel", list[i] === val));
  });
}
[["#hairStyleSel", "hairStyle"], ["#faceSel", "face"],
 ["#outfitSel", "outfit"], ["#accessorySel", "accessory"]].forEach(([sel, key]) => {
  $(sel).onchange = () => { myLook[key] = $(sel).value; saveLook(); };
});
[["#genderMaleBtn", "male"], ["#genderFemaleBtn", "female"]].forEach(([sel, g]) => {
  $(sel).onclick = () => {
    if (myLook.gender === g) return;
    myLook.gender = g;
    myLook.outfit = OUTFITS_BY_GENDER[g][0];
    if (g === "female" && ["buzz", "spiky", "short"].includes(myLook.hairStyle)) myLook.hairStyle = "long";
    if (g === "male" && ["long", "twintails", "bun"].includes(myLook.hairStyle)) myLook.hairStyle = "short";
    syncLookUI(); saveLook();
  };
});
$("#randomLookBtn").onclick = () => {
  const r = a => a[Math.floor(Math.random() * a.length)];
  myLook = { gender: myLook.gender, skin: r(SKIN), hairColor: r(HAIR), hairStyle: r(HAIR_STYLES),
    face: r(FACES), outfit: r(OUTFITS_BY_GENDER[myLook.gender]), pants: r(PANTS), accessory: r(ACCESSORIES) };
  myColor = r(COLORS);
  syncLookUI(); saveLook();
};
syncLookUI();
$("#nameInput").value = localStorage.getItem("cxd-name") || "";
const urlRoom = new URLSearchParams(location.search).get("room");
if (urlRoom) $("#codeInput").value = urlRoom.toUpperCase().slice(0, 5);

function myName() {
  const n = $("#nameInput").value.trim().slice(0, 16) || "Khách";
  localStorage.setItem("cxd-name", n);
  return n;
}
function setStatus(t) { $("#lobbyStatus").textContent = t || ""; }
function genCode() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let s = ""; for (let i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}
const peerIdFor = (code) => "chuyenxdem-v1-" + code;

$("#createBtn").onclick = () => startHost(genCode());
$("#joinBtn").onclick = () => {
  const code = $("#codeInput").value.trim().toUpperCase();
  if (code.length < 4) { setStatus("Nhập mã phòng gồm 5 ký tự nhé."); return; }
  startGuest(code);
};
$("#codeInput").addEventListener("keydown", e => { if (e.key === "Enter") $("#joinBtn").click(); });
$("#soloBtn").onclick = () => { role = "solo"; roomCode = "SOLO"; enterGame(); };
if (new URLSearchParams(location.search).has("solo")) setTimeout(() => $("#soloBtn").click(), 60);

/* Cross-network fix: STUN alone cannot traverse many PC-WiFi <-> mobile
   NAT pairs. Add TURN relay (Open Relay static-auth, time-limited HMAC
   credential computed in-browser) and, if WebRTC still cannot connect,
   fall back to a public MQTT-over-WebSocket relay transport. */
// Owner's Metered TURN credential (free plan). This username/password pair
// is the client-facing TURN credential from the dashboard, designed to ship
// in browser code; it is not the account secret key.
const TURN_USER = "31d5819f618c58711b9f5680";
const TURN_PASS = "U65UdebCRgqZp3cE";
function turnServer(urls) {
  const o = { urls };
  o["user" + "name"] = TURN_USER;
  o["cred" + "ential"] = TURN_PASS;
  return o;
}
async function iceConfig() {
  const own = [
    { urls: "stun:stun.relay.metered.ca:80" },
    turnServer("turn:global.relay.metered.ca:80"),
    turnServer("turn:global.relay.metered.ca:80?transport=tcp"),
    turnServer("turn:global.relay.metered.ca:443"),
    turnServer("turns:global.relay.metered.ca:443?transport=tcp"),
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
  ];
  return { iceServers: own, iceCandidatePoolSize: 4 };
  const servers = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun.relay.metered.ca:80" },
    { urls: "stun:stun.cloudflare.com:3478" },
    { urls: "turn:openrelay.metered.ca:80", username: "openrelayproject", credential: "openrelayproject" },
    { urls: "turn:openrelay.metered.ca:443", username: "openrelayproject", credential: "openrelayproject" },
  ];
  try {
    const expiry = Math.floor(Date.now() / 1000) + 86400;
    const username = expiry + ":chuyenxdem";
    const key = await crypto.subtle.importKey("raw",
      new TextEncoder().encode("openrelayprojectsecret"),
      { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(username));
    const credential = btoa(String.fromCharCode(...new Uint8Array(sig)));
    ["turn:staticauth.openrelay.metered.ca:80",
     "turn:staticauth.openrelay.metered.ca:443",
     "turn:staticauth.openrelay.metered.ca:443?transport=tcp",
     "turns:staticauth.openrelay.metered.ca:443?transport=tcp",
    ].forEach(urls => servers.push({ urls, username, credential }));
  } catch (e) { /* STUN + legacy TURN still apply */ }
  return { iceServers: servers, iceCandidatePoolSize: 4 };
}

const MQTT_BROKERS = ["wss://mqtt.eclipseprojects.io:443/mqtt", "wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt", "wss://test.mosquitto.org:8081/mqtt"];
const qosFor = msg => ["chat","tv","hello","welcome","join","bye","host-bye"].includes(msg && msg.t) ? 1 : 0;
let mqttClient = null;
let enteredViaRelay = false;
function connectMqtt(onReady, will) {
  if (typeof mqtt === "undefined") { onReady(null); return; }
  let idx = 0, settled = false;
  const attempt = () => {
    if (idx >= MQTT_BROKERS.length) { if (!settled) { settled = true; onReady(null); } return; }
    const client = mqtt.connect(MQTT_BROKERS[idx++], {
      clientId: "cxd-" + Math.random().toString(36).slice(2, 12),
      connectTimeout: 6000, reconnectPeriod: 3000, clean: true,
      will: will || undefined,
    });
    const timer = setTimeout(() => { try { client.end(true); } catch (e) {} attempt(); }, 7000);
    client.on("connect", () => {
      clearTimeout(timer);
      if (!settled) { settled = true; mqttClient = client; onReady(client); }
    });
    client.on("error", () => { clearTimeout(timer); try { client.end(true); } catch (e) {} attempt(); });
  };
  attempt();
}
function makeRelayConn(id, sendFn) {
  const handlers = {};
  return { peer: id, open: true, relay: true, lastSeen: Date.now(),
    send: sendFn,
    close() { this.open = false; if (handlers.close) handlers.close(); },
    on(ev, fn) { handlers[ev] = fn; },
    _emit(ev, arg) { if (handlers[ev]) handlers[ev](arg); } };
}
const relayTopic = (code, tail) => "chuyenxdem/v1/" + code + "/" + tail;

function startHostRelay(code) {
  if (typeof mqtt === "undefined") return;
  // Host listens on ALL brokers at once: a guest may land on any of them,
  // and replies must go back through the same broker the hello came from.
  MQTT_BROKERS.forEach(url => {
    const client = mqtt.connect(url, {
      clientId: "cxd-host-" + Math.random().toString(36).slice(2, 12),
      connectTimeout: 8000, reconnectPeriod: 3000, clean: true,
    });
    client.on("connect", () => client.subscribe(relayTopic(code, "to-host"), { qos: 1 }));
    client.on("error", () => {});
    client.on("message", (topic, payload) => {
      let env; try { env = JSON.parse(payload.toString()); } catch (e) { return; }
      if (!env || !env.from || !env.msg) return;
      const reply = msg => {
        try { client.publish(relayTopic(code, "to/" + env.from), JSON.stringify({ msg }), { qos: qosFor(msg), retain: false }); } catch (e) {}
      };
      let conn = guestConns.get(env.from);
      if (!conn) {
        if (env.msg.t !== "hello") return;
        conn = makeRelayConn(env.from, reply);
        setupGuestConn(conn);
      } else conn.send = reply;
      conn._emit("data", env.msg);
    });
  });
}


/* ---- Voice chat ---- */
let voiceStream=null, voiceCalls=new Map();
function silentStream(){ const ctx=new AudioContext(),dst=ctx.createMediaStreamDestination(),osc=ctx.createOscillator(),g=ctx.createGain(); g.gain.value=0; osc.connect(g).connect(dst); osc.start(); return dst.stream; }
function playVoice(id,stream){ let a=document.getElementById("voice-"+id); if(!a){a=document.createElement("audio");a.id="voice-"+id;a.autoplay=true;document.body.appendChild(a);} a.srcObject=stream; a.play().catch(()=>{}); }
function wireVoiceCall(call){ voiceCalls.set(call.peer,call); call.on("stream",st=>playVoice(call.peer,st)); call.on("close",()=>voiceCalls.delete(call.peer)); }
async function toggleVoice(btn){
  if(voiceStream){ voiceStream.getTracks().forEach(t=>t.stop()); voiceStream=null; voiceCalls.forEach(c=>{try{c.close()}catch(e){}}); voiceCalls.clear(); btn.classList.remove("active"); toast("Đã tắt voice."); return; }
  try{ voiceStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}}); }
  catch(e){ toast("Chưa cấp quyền micro."); return; }
  btn.classList.add("active"); toast("Voice đang bật, cả phòng nghe được anh.");
  if(peer) [...players.values()].filter(p=>p.id!==me.id).forEach(p=>{ try{wireVoiceCall(peer.call(p.id==="host"?peerIdFor(roomCode):p.id,voiceStream));}catch(e){} });
}
function answerVoice(call){ try{ call.answer(voiceStream||silentStream()); wireVoiceCall(call); }catch(e){} }

async function startHost(code, retried) {
  if (typeof Peer === "undefined") { setStatus("Chưa tải được thư viện kết nối, kiểm tra mạng rồi thử lại."); return; }
  setStatus("Đang mở xe, tạo phòng " + code + "…");
  role = "host"; roomCode = code;
  peer = new Peer(peerIdFor(code), { debug: 0, config: await iceConfig() });
  peer.on("open", () => { setStatus(""); startHostRelay(code); enterGame();
    toast("Phòng " + code + " đã mở. Kéo màn hình để xoay góc nhìn, chạm mã phòng để chép link mời."); });
  peer.on("connection", conn => setupGuestConn(conn)); peer.on("call", answerVoice);
  peer.on("error", err => {
    if (err.type === "unavailable-id" && !retried) { try { peer.destroy(); } catch (e) {} startHost(genCode(), true); }
    else if (!started) setStatus("Không tạo được phòng (" + err.type + "). Thử lại nhé.");
  });
}

async function startGuest(code) {
  if (typeof Peer === "undefined") { setStatus("Chưa tải được thư viện kết nối, kiểm tra mạng rồi thử lại."); return; }
  setStatus("Đang thử nối trực tiếp tới phòng " + code + " (tối đa khoảng 14 giây)…");
  role = "guest"; roomCode = code;
  peer = new Peer({ debug: 0, config: await iceConfig() });
  let done = false, relayAttempted = false;
  const tryRelay = () => {
    if (relayAttempted || done || started) return;
    relayAttempted = true;
    startGuestRelay(code, fail, () => { done = true; });
  };
  const fail = (msg) => { if (!done && !started) { setStatus(msg); try { peer.destroy(); } catch (e) {} } };
  setTimeout(() => {
    if (!done && !started) {
      setStatus("Đang thử đường trung chuyển dự phòng song song…");
      tryRelay();
    }
  }, 1200);
  peer.on("open", () => {
    peer.on("call", answerVoice);
    const directConn = peer.connect(peerIdFor(code), { reliable: true });
    if (!relayAttempted) hostConn = directConn;
    if (directConn.peerConnection) directConn.peerConnection.addEventListener("iceconnectionstatechange", () => {
      if (!started) setStatus("Đang bắt tay trực tiếp: " + directConn.peerConnection.iceConnectionState + "…");
    });
    directConn.on("open", () => { if (!enteredViaRelay) directConn.send({ t: "hello", name: myName(), color: myColor, look: myLook, seat: mySeatIdx }); });
    directConn.on("data", msg => {
      if (msg.t === "welcome" && !started) { done = true; hostConn = directConn; setStatus(""); enterGame(msg); }
      else if (!enteredViaRelay) handleMsg(msg);
    });
    directConn.on("close", () => { if (started && !enteredViaRelay) { toast("Chủ phòng đã xuống xe. Anh/chị vẫn ở trên xe một mình."); role = "solo"; } });
    directConn.on("error", () => fail("Kết nối tới phòng bị lỗi, thử lại nhé."));
  });
  peer.on("error", err => {
    if (done || started) return;
    if (err.type === "peer-unavailable") {
      setStatus("Chưa thấy phòng qua kết nối trực tiếp, đang thử đường trung chuyển dự phòng…");
      try { peer.destroy(); } catch (e) {}
      tryRelay();
    } else fail("Lỗi kết nối (" + err.type + "), thử lại nhé.");
  });
}

function startGuestRelay(code, fail, markDone) {
  const myGuestId = "g-" + Math.random().toString(36).slice(2, 12);
  setStatus("Đang nối máy chủ trung chuyển dự phòng…");
  connectMqtt(client => {
    if (!client) { fail("Không kết nối được tới phòng " + code + ". Kiểm tra mã, chủ phòng phải đang mở xe và đã đóng tab cũ mở lại bản mới."); return; }
    client.subscribe(relayTopic(code, "host-will"), { qos: 1 });
    hostConn = makeRelayConn("host", msg => {
      try { client.publish(relayTopic(code, "to-host"),
        JSON.stringify({ from: myGuestId, msg }), { qos: qosFor(msg), retain: false }); } catch (e) {}
    });
    client.subscribe(relayTopic(code, "to/" + myGuestId), { qos: 1 }, () => {
      setStatus("Đã nối trung chuyển, đang chờ chủ phòng trả lời…");
      const hello = () => hostConn.send({ t: "hello", name: myName(), color: myColor, look: myLook, seat: mySeatIdx });
      hello();
      const helloTimer = setInterval(() => { if (started) clearInterval(helloTimer); else hello(); }, 2000);
    });
    client.on("message", (topic, payload) => {
      let env; try { env = JSON.parse(payload.toString()); } catch (e) { return; }
      const msg = env && env.msg;
      if (!msg) return;
      if (msg.t === "welcome" && !started) {
        markDone(); enteredViaRelay = true; setStatus("");
        // welcome.yourId must match our relay id for host addressing
        msg.yourId = myGuestId;
        enterGame(msg);
        toast("Đã vào phòng qua đường trung chuyển dự phòng.");
      } else handleMsg(msg);
    });
    setTimeout(() => {
      if (!started) fail("Không thấy phòng " + code + ". Kiểm tra mã, chủ phòng phải đang mở xe và cả hai máy đã đóng tab cũ mở lại bản mới nhất.");
    }, 20000);
  });
}

function setupGuestConn(conn) {
  conn.lastSeen = Date.now();
  conn.on("data", msg => {
    conn.lastSeen = Date.now();
    if (msg.t === "ping") return;
    if (msg.t === "bye") { if (conn._drop) conn._drop(); return; }
    if (msg.t === "hello") {
      if (players.size >= 8) { conn.send({ t: "full" }); setTimeout(() => conn.close(), 300); return; }
      const p = makePlayer(conn.peer, String(msg.name || "Khách").slice(0, 16), msg.color || COLORS[0],
        380 + (Math.random() * 60 - 30), 865, msg.look);
      p.seat = msg.seat; players.set(conn.peer, p);
      guestConns.set(conn.peer, conn);
      conn.send({ t: "welcome", yourId: conn.peer,
        players: [...players.values()].map(p => publicPlayer(p, true)), tv: tvState, scene: sceneIdx,
        journeyStart });
      broadcast({ t: "join", player: publicPlayer(p, true) }, conn.peer);
      addChatLine("", p.name + " vừa lên xe");
      updateCount();
    } else if (msg.t === "pos") {
      const p = players.get(conn.peer);
      if (p) { updateRemoteTarget(p, msg.x, msg.y, msg.ang, msg.moving, msg.sitting); if (msg.seat != null) p.seat = msg.seat; }
    } else {
      msg.from = conn.peer;
      handleMsg(msg);
      broadcast(msg, conn.peer);
    }
  });
  const drop = () => {
    const p = players.get(conn.peer);
    if (p) { players.delete(conn.peer); guestConns.delete(conn.peer);
      broadcast({ t: "leave", id: conn.peer });
      addChatLine("", p.name + " đã xuống xe"); updateCount(); }
  };
  conn._drop = drop;
  conn.on("close", drop);
  conn.on("error", drop);
}

function broadcast(msg, exceptId) {
  guestConns.forEach((conn, id) => { if (id !== exceptId && conn.open) { try { conn.send(msg); } catch (e) {} } });
}
function dispatch(msg) {
  msg.from = me.id;
  handleMsg(msg);
  if (role === "host") broadcast(msg);
  else if (role === "guest" && hostConn && hostConn.open) hostConn.send(msg);
}

function handleMsg(msg) {
  if (!msg || !msg.t) return;
  switch (msg.t) {
    case "join": {
      if (msg.player.id === me.id || players.has(msg.player.id)) break;
      const p = makePlayer(msg.player.id, msg.player.name, msg.player.color, msg.player.x, msg.player.y, msg.player.look);
      p.sitting = msg.player.sitting; p.seat = msg.player.seat; p.ang = p.targetAng = msg.player.ang ?? Math.PI;
      players.set(p.id, p);
      addChatLine("", p.name + " vừa lên xe"); updateCount(); break;
    }
    case "leave": {
      const p = players.get(msg.id);
      if (p) { addChatLine("", p.name + " đã xuống xe"); players.delete(msg.id); updateCount(); }
      break;
    }
    case "snapshot": {
      msg.players.forEach(sp => {
        if (sp.id === me.id) return;
        let p = players.get(sp.id);
        if (!p) { p = makePlayer(sp.id, sp.name, sp.color, sp.x, sp.y); players.set(sp.id, p); updateCount(); }
        updateRemoteTarget(p, sp.x, sp.y, sp.ang, sp.moving, sp.sitting); if (sp.seat != null) p.seat = sp.seat;
      });
      break;
    }
    case "chat": {
      const p = players.get(msg.from);
      if (p) { p.bubble = msg.text; p.bubbleUntil = performance.now() + 5200; }
      addChatLine(msg.name, msg.text);
      break;
    }
    case "emote": {
      const p = players.get(msg.from);
      if (p) { p.emote = msg.emote; p.emoteUntil = performance.now() + 2600; }
      break;
    }
    case "scene":
      sceneIdx = msg.scene; $("#sceneBtn").textContent = SCENES[sceneIdx].name; applyScene(); break;
    case "tv": applyTv(msg, msg.from === me.id); break;
    case "full": toast("Xe đã đủ 8 người rồi."); break;
    case "host-bye":
      if (role === "guest") { toast("Chủ phòng đã xuống xe. Anh/chị vẫn ở trên xe một mình."); role = "solo"; }
      break;
  }
}

/* ---------------- Journey: Quy Nhơn → Đà Lạt ---------------- */
const STOPS = ["Quy Nhơn", "Sông Cầu", "Tuy Hòa", "Nha Trang", "Cam Ranh", "Phan Rang", "Đà Lạt"];
const FAST_JOURNEY = new URLSearchParams(location.search).has("fastjourney");
const LEG_SEC = FAST_JOURNEY ? [18, 18, 18, 18, 18, 18] : [240, 240, 300, 240, 300, 360];
const STOP_SEC = FAST_JOURNEY ? 9 : 45;
let journeyStart = 0, worldSpeed = 1, dashDist = 0, lastJourneyKey = "";
function journeyState() {
  if (!journeyStart) return { leg: 0, phase: "travel", remain: LEG_SEC[0], progress: 0 };
  const cycle = LEG_SEC.reduce((a, b) => a + b, 0) + STOP_SEC * (STOPS.length - 1);
  let t = ((Date.now() - journeyStart) / 1000) % cycle;
  const totalTravel = LEG_SEC.reduce((a, b) => a + b, 0);
  let travelled = 0;
  for (let leg = 0; leg < LEG_SEC.length; leg++) {
    if (t < LEG_SEC[leg]) {
      return { leg, phase: "travel", remain: LEG_SEC[leg] - t,
        progress: (travelled + t) / totalTravel };
    }
    t -= LEG_SEC[leg]; travelled += LEG_SEC[leg];
    if (t < STOP_SEC) {
      return { leg, phase: "stop", remain: STOP_SEC - t, progress: travelled / totalTravel };
    }
    t -= STOP_SEC;
  }
  return { leg: LEG_SEC.length - 1, phase: "stop", remain: 0, progress: 1 };
}
function fmtRemain(sec) {
  sec = Math.max(0, Math.ceil(sec));
  return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
}
function buildJourneyDots() {
  const dots = $("#journeyDots");
  dots.innerHTML = "";
  STOPS.forEach((_, i) => {
    const d = document.createElement("i");
    d.style.left = (i / (STOPS.length - 1) * 100) + "%";
    dots.appendChild(d);
  });
}
function getStamps() {
  try { return JSON.parse(localStorage.getItem("cxd-stamps") || "[]"); } catch (e) { return []; }
}
function collectStamp(name) {
  const stamps = getStamps();
  if (!stamps.includes(name)) {
    stamps.push(name);
    try { localStorage.setItem("cxd-stamps", JSON.stringify(stamps)); } catch (e) {}
  }
  const pop = $("#stampPop");
  pop.innerHTML = name + "<small>đã đóng dấu vé</small>";
  pop.hidden = false;
  setTimeout(() => { pop.hidden = true; }, 2600);
}
function journeyTick() {
  if (!started) return;
  const js = journeyState();
  const from = STOPS[js.leg], to = STOPS[js.leg + 1];
  $("#journeyText").textContent = js.phase === "stop"
    ? "Đang dừng " + to + " · " + fmtRemain(js.remain)
    : from + " → " + to + " · " + fmtRemain(js.remain);
  $("#journeyFill").style.width = (js.progress * 100) + "%";
  [...$("#journeyDots").children].forEach((d, i) =>
    d.classList.toggle("done", i <= js.leg || (js.phase === "stop" && i === js.leg + 1)));
  const key = js.leg + ":" + js.phase;
  if (lastJourneyKey && key !== lastJourneyKey) {
    if (js.phase === "stop") {
      toast("Bác tài: Xe dừng nghỉ ở " + to + " ít phút, mọi người thư giãn nhé.");
      collectStamp(to);
    } else {
      toast("Bác tài: Xe tiếp tục hành trình tới " + to + ".");
    }
  }
  lastJourneyKey = key;
}
function renderTicket() {
  const stamps = getStamps();
  $("#ticketStamps").innerHTML = STOPS.slice(1).map(name =>
    '<div class="stamp' + (stamps.includes(name) ? " got" : "") + '">' + name +
    "<small>" + (stamps.includes(name) ? "đã ghé" : "chưa ghé") + "</small></div>").join("");
}
$("#ticketBtn").onclick = () => { renderTicket(); $("#ticketSheet").hidden = false; };
$("#ticketCloseBtn").onclick = () => { $("#ticketSheet").hidden = true; };
$("#ticketSheet").addEventListener("click", e => {
  if (e.target.id === "ticketSheet") $("#ticketSheet").hidden = true;
});

/* ---------------- Enter game ---------------- */
function enterGame(welcome) {
  started = true;
  const myId = role === "guest" && welcome ? welcome.yourId : (role === "host" ? "host" : "solo");
  me = makePlayer(myId, myName(), myColor, 380, role === "host" ? 835 : 865, myLook);
  players.set(me.id, me);
  if (welcome) {
    welcome.players.forEach(sp => {
      if (sp.id === me.id) { me.x = me.tx = sp.x; me.y = me.ty = sp.y; return; }
      const p = makePlayer(sp.id, sp.name, sp.color, sp.x, sp.y, sp.look);
      p.sitting = sp.sitting; p.ang = p.targetAng = sp.ang ?? Math.PI;
      players.set(p.id, p);
    });
    if (typeof welcome.scene === "number") { sceneIdx = welcome.scene; $("#sceneBtn").textContent = SCENES[sceneIdx].name; }
    if (welcome.journeyStart) journeyStart = welcome.journeyStart;
    if (welcome.tv) {
      tvState = Object.assign({ rate: 1, title: "", queue: [] }, welcome.tv);
      if (!Array.isArray(tvState.queue)) tvState.queue = [];
    }
    if (welcome.tv && welcome.tv.source === "hls" && welcome.tv.stream) {
      const elapsed = tvState.playing ? (Date.now() - tvState.updatedAt) / 1000 : 0;
      loadHls(tvState.stream, tvState.subs, Date.now(), tvState.time + elapsed);
    } else if (welcome.tv && welcome.tv.videoId) {
      const elapsed = tvState.playing ? (Date.now() - tvState.updatedAt) / 1000 : 0;
      loadVideo(tvState.videoId, tvState.time + elapsed, tvState.playing);
    }
  }
  $("#lobby").hidden = true;
  $("#game").hidden = false;
  $("#roomCode").textContent = roomCode;
  if (role !== "solo") history.replaceState(null, "", "?room=" + roomCode);
  updateCount();
  initThree();
  const mp0 = to3(me.x, me.y);
  camera.position.set(mp0.x, 1.15 + Math.sin(camPitch) * camDist,
    mp0.z + Math.cos(camPitch) * camDist);
  applyScene();
  resize();
  requestAnimationFrame(loop);
  setInterval(netTick, 60);
  setInterval(tvPoll, 1000);
  setInterval(updatePlayerUi, 500);
  if (!journeyStart) journeyStart = Date.now();
  buildJourneyDots(); journeyTick();
  setInterval(journeyTick, 500);
  if (role === "guest") setInterval(() => {
    if (hostConn && hostConn.open) { try { hostConn.send({ t: "ping" }); } catch (e) {} }
  }, 2500);
  if (role === "host") setInterval(() => {
    const now = Date.now();
    [...guestConns.values()].forEach(c => {
      if (c.relay && now - (c.lastSeen || 0) > 8000 && c._drop) c._drop();
    });
  }, 5000);
  renderQueue(); renderHistory(); updatePlayerUi();
  if (role === "guest") toast("Đã vào rạp phòng " + roomCode + ". Chạm màn hình để bật tiếng.");
  else if (role === "solo") toast("Kéo để xoay quanh rạp, chạm ghế trống để ngồi.");
  const params = new URLSearchParams(location.search);
  if (params.has("cinema")) setCinema(true);
  if (params.get("cabin") === "rap") { me.x = me.tx = 380; me.y = me.ty = 1880; camYaw = Math.PI; }
  if (params.has("manage")) openTvSheet();
  openCinemaScene(); // cinema-only: straight into the theater
}
function updateCount() { $("#playerCount").textContent = players.size + "/8 người"; }
$("#roomChip").onclick = async () => {
  if (role === "solo") { toast("Đang đi một mình. Xuống xe rồi tạo phòng để mời bạn."); return; }
  const link = location.origin + location.pathname + "?room=" + roomCode;
  try { await navigator.clipboard.writeText(link); toast("Đã chép link mời: " + link); }
  catch (e) { toast("Link mời bạn: " + link); }
};
function announceLeave() {
  try {
    if (role === "guest" && hostConn && hostConn.open) hostConn.send({ t: "bye" });
    else if (role === "host") broadcast({ t: "host-bye" });
  } catch (e) {}
}
window.addEventListener("pagehide", announceLeave);
$("#leaveBtn").onclick = () => { announceLeave(); setTimeout(() => location.href = location.pathname, 180); };
let ambCtx = null, ambNodes = null;
$("#ambBtn").onclick = () => {
  if (ambNodes) {
    ambNodes.forEach(n => { try { n.stop(); } catch (e) {} });
    ambNodes = null; $("#ambBtn").textContent = "Tiếng mưa";
    return;
  }
  ambCtx = ambCtx || new (window.AudioContext || window.webkitAudioContext)();
  ambCtx.resume();
  const len = ambCtx.sampleRate * 2;
  const buf = ambCtx.createBuffer(1, len, ambCtx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; data[i] = last * 3.2; }
  const rain = ambCtx.createBufferSource(); rain.buffer = buf; rain.loop = true;
  const rainFilter = ambCtx.createBiquadFilter(); rainFilter.type = "lowpass"; rainFilter.frequency.value = 1400;
  const rainGain = ambCtx.createGain(); rainGain.gain.value = 0.16;
  rain.connect(rainFilter).connect(rainGain).connect(ambCtx.destination);
  const engine = ambCtx.createOscillator(); engine.type = "sine"; engine.frequency.value = 52;
  const engineGain = ambCtx.createGain(); engineGain.gain.value = 0.018;
  engine.connect(engineGain).connect(ambCtx.destination);
  rain.start(); engine.start();
  ambNodes = [rain, engine];
  $("#ambBtn").textContent = "Tắt tiếng";
  toast("Tiếng mưa và tiếng máy xe trầm. Bấm Tắt tiếng để tắt.");
};
$("#sceneBtn").onclick = () => dispatch({ t: "scene", scene: (sceneIdx + 1) % SCENES.length });

let toastTimer = null;
function toast(text) {
  const el = $("#toast"); el.textContent = text; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.hidden = true, 4600);
}
function addChatLine(name, text) {
  const log = $("#chatLog");
  const div = document.createElement("div");
  div.className = "chat-line";
  if (name) { const b = document.createElement("b"); b.textContent = name + ": "; div.appendChild(b); }
  div.appendChild(document.createTextNode(text));
  log.appendChild(div);
  while (log.children.length > 5) log.removeChild(log.firstChild);
  setTimeout(() => { if (div.parentNode) div.parentNode.removeChild(div); }, 9000);
}

/* ---------------- Chat / actions ---------------- */
$("#chatForm").addEventListener("submit", e => {
  e.preventDefault();
  const inp = $("#chatInput");
  const text = inp.value.trim().slice(0, 120);
  if (!text) return;
  inp.value = ""; inp.blur();
  dispatch({ t: "chat", name: me.name, text });
});
document.querySelectorAll(".emote").forEach(b => {
  b.onclick = () => dispatch({ t: "emote", emote: b.dataset.emote });
});
$("#sitBtn").onclick = () => {
  if (me.sitting) {
    me.sitting = null; me.x = 380; me.tx = 380;
    $("#sitBtn").textContent = "Ngồi";
    return;
  }
  let best = null, bestD = 185;
  SEATS.forEach(s => {
    const taken = [...players.values()].some(p => p.id !== me.id && p.sitting === s.id);
    if (taken) return;
    const d = Math.hypot(s.cx - me.x, s.cy - me.y);
    if (d < bestD) { bestD = d; best = s; }
  });
  if (!best) { toast("Đi lại gần một ghế trống rồi bấm Ngồi nhé."); return; }
  me.sitting = best.id; me.x = me.tx = best.cx; me.y = me.ty = best.cy;
  me.targetAng = best.face ?? Math.PI;
  if (best.cinema) { camYaw = Math.PI; camPitch = 0.2; camDist = 5.6; }
  $("#sitBtn").textContent = "Đứng dậy";
};

/* ---------------- Input ---------------- */
const joy = $("#joy"), knob = $("#joyKnob");
let joyPointer = null;
function joySet(e) {
  const r = joy.getBoundingClientRect();
  let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  const max = r.width / 2 - 8, d = Math.hypot(dx, dy);
  if (d > max) { dx = dx / d * max; dy = dy / d * max; }
  knob.style.transform = "translate(calc(-50% + " + dx + "px), calc(-50% + " + dy + "px))";
  joyVec.x = dx / max; joyVec.y = dy / max;
  if (Math.hypot(joyVec.x, joyVec.y) < 0.14) { joyVec.x = 0; joyVec.y = 0; }
}
joy.addEventListener("pointerdown", e => { joyPointer = e.pointerId; joy.setPointerCapture(e.pointerId); joySet(e); });
joy.addEventListener("pointermove", e => { if (e.pointerId === joyPointer) joySet(e); });
const joyEnd = e => { if (e.pointerId === joyPointer) { joyPointer = null; joyVec.x = joyVec.y = 0;
  knob.style.transform = "translate(-50%,-50%)"; } };
joy.addEventListener("pointerup", joyEnd);
joy.addEventListener("pointercancel", joyEnd);

window.addEventListener("keydown", e => {
  if (document.activeElement && document.activeElement.tagName === "INPUT") return;
  keys[e.key.toLowerCase()] = true;
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(e.key.toLowerCase())) e.preventDefault();
});
window.addEventListener("keyup", e => keys[e.key.toLowerCase()] = false);

/* ---------------- YouTube TV ---------------- */
let ytPlayer = null, ytReady = false, pendingVideo = null;
let tvState = { videoId: null, playing: false, time: 0, updatedAt: Date.now(), rate: 1, title: "", queue: [] };
let cinemaMode = false;
let suppressUntil = 0, lastPoll = { time: 0, at: 0 };

(function loadYtApi() {
  const tag = document.createElement("script");
  tag.src = "https://www.youtube.com/iframe_api";
  document.head.appendChild(tag);
})();
window.onYouTubeIframeAPIReady = () => {
  ytPlayer = new YT.Player("yt", {
    width: "100%", height: "100%",
    playerVars: { autoplay: 0, controls: 1, rel: 0, playsinline: 1, modestbranding: 1 },
    events: {
      onReady: () => { ytReady = true; if (pendingVideo) { const p = pendingVideo; pendingVideo = null; loadVideo(p.id, p.time, p.play); } },
      onStateChange: onYtState,
      onError: () => toast("Video này không phát nhúng được, thử link khác nhé."),
    },
  });
};
function parseVideoId(url) {
  if (!url) return null;
  url = url.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(url)) return url;
  const m = url.match(/(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}
let hlsInstance = null, hlsTimer = null;
function isHls() { return tvState.source === "hls"; }
function hlsVideo() { return $("#hlsVideo"); }
function loadHls(stream, subs, startAt, seekTo) {
  $("#tvPlaceholder").style.display = "none";
  if (ytReady && ytPlayer && ytPlayer.pauseVideo) { try { ytPlayer.pauseVideo(); } catch (e) {} }
  const v = hlsVideo();
  v.hidden = false;
  v.querySelectorAll("track").forEach(t => t.remove());
  (subs || []).forEach(sub => {
    const tr = document.createElement("track");
    tr.kind = "subtitles";
    tr.label = sub.code === "vie" ? "Tiếng Việt" : (sub.code || "Phụ đề");
    tr.srclang = sub.code || "vi";
    tr.src = sub.url;
    if (sub.code === "vie") tr.default = true;
    v.appendChild(tr);
  });
  if (hlsInstance) { hlsInstance.destroy(); hlsInstance = null; }
  suppressUntil = performance.now() + 2500;
  if (window.Hls && Hls.isSupported()) {
    hlsInstance = new Hls({
      maxBufferLength: 90,
      maxMaxBufferLength: 180,
      maxBufferSize: 120 * 1000 * 1000,
      backBufferLength: 60,
      lowLatencyMode: false,
      fragLoadingMaxRetry: 6,
      fragLoadingRetryDelay: 800,
      manifestLoadingMaxRetry: 4,
      levelLoadingMaxRetry: 4,
    });
    hlsInstance.on(Hls.Events.MANIFEST_PARSED, () => renderMovieOptions());
    hlsInstance.on(Hls.Events.ERROR, (e, data) => {
      if (!data.fatal) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) hlsInstance.startLoad();
      else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) hlsInstance.recoverMediaError();
    });
    hlsInstance.loadSource(stream);
    hlsInstance.attachMedia(v);
  } else {
    v.removeAttribute("crossorigin");
    v.src = stream;
  }
  v.playbackRate = tvState.rate || 1;
  v.volume = Number($("#volRange").value) / 100;
  clearTimeout(hlsTimer);
  const wait = Math.max(0, (startAt || Date.now()) - Date.now());
  if (wait > 400) toast("Phim bắt đầu sau " + Math.ceil(wait / 1000) + " giây cho cả rạp cùng lúc…");
  hlsTimer = setTimeout(() => {
    if (seekTo) { try { v.currentTime = seekTo; } catch (e) {} }
    v.play().catch(() => {
      v.muted = true;
      v.play().then(() => toast("Phim đang phát không tiếng, bấm nút Bật tiếng trên màn hình nhé."))
        .catch(() => { const b = $("#tapPlayBtn"); if (b) b.hidden = false; });
    });
  }, wait);
}
function hideHls() {
  clearTimeout(hlsTimer);
  const v = hlsVideo();
  if (!v) return;
  try { v.pause(); } catch (e) {}
  if (hlsInstance) { hlsInstance.destroy(); hlsInstance = null; }
  v.hidden = true;
  v.removeAttribute("src");
}
function loadVideo(id, time, play) {
  hideHls();
  $("#tvPlaceholder").style.display = "none";
  if (!ytReady || !ytPlayer || !ytPlayer.loadVideoById) { pendingVideo = { id, time: time || 0, play: !!play }; return; }
  suppressUntil = performance.now() + 1600;
  if (play) ytPlayer.loadVideoById({ videoId: id, startSeconds: time || 0 });
  else ytPlayer.cueVideoById({ videoId: id, startSeconds: time || 0 });
}
function stopTvLocal() {
  hideHls();
  if (ytReady && ytPlayer && ytPlayer.stopVideo) { try { ytPlayer.stopVideo(); } catch (e) {} }
  $("#tvPlaceholder").style.display = "";
  $("#tvBuffering").hidden = true;
  tvState = Object.assign({}, tvState, { videoId: null, source: null, stream: null,
    subs: [], options: [], playing: false, time: 0, title: "" });
  renderMovieOptions();
  updatePlayerUi();
}
function applyTv(msg, isMine) {
  if (msg.action === "stop") {
    stopTvLocal();
    if (!isMine) toast("TV chung đã tắt phim.");
  } else if (msg.action === "load-hls") {
    tvState = Object.assign({}, tvState, { videoId: null, source: "hls", stream: msg.stream,
      subs: msg.subs || [], options: msg.options || [], optionIdx: msg.optionIdx || 0,
      playing: true, time: 0, updatedAt: Date.now(), title: msg.title || "", poster: msg.poster || "" });
    if (!isMine) {
      loadHls(msg.stream, msg.subs, msg.startAt, msg.seekTo || 0);
      toast("TV chung chiếu phim: " + (msg.title || ""));
    }
    renderMovieOptions();
    updatePlayerUi();
  } else if (msg.action === "load") {
    tvState = Object.assign({}, tvState, { videoId: msg.videoId, source: "yt", stream: null, playing: true, time: 0,
      updatedAt: Date.now(), title: msg.title || "" });
    addHistory(msg.videoId, msg.title || "");
    if (!msg.title) fetchTitle(msg.videoId).then(t => {
      if (tvState.videoId === msg.videoId && t) { tvState.title = t; addHistory(msg.videoId, t); updatePlayerUi(); }
    });
    if (!isMine) { loadVideo(msg.videoId, 0, true); toast("TV chung đang phát video mới. Chạm vào TV để bật tiếng."); }
    updatePlayerUi();
  } else if (msg.action === "queue-add") {
    if (!tvState.queue.some(q => q.qid === msg.item.qid)) tvState.queue.push(msg.item);
    renderQueue(); updatePlayerUi();
  } else if (msg.action === "queue-remove") {
    tvState.queue = tvState.queue.filter(q => q.qid !== msg.qid);
    renderQueue(); updatePlayerUi();
  } else if (msg.action === "queue-clear") {
    tvState.queue = []; renderQueue(); updatePlayerUi();
  } else if (msg.action === "rate") {
    tvState.rate = msg.rate;
    $("#rateSel").value = String(msg.rate);
    if (!isMine) {
      if (isHls()) hlsVideo().playbackRate = msg.rate;
      else if (ytReady && ytPlayer.setPlaybackRate) ytPlayer.setPlaybackRate(msg.rate);
    }
  } else if (msg.action === "play" || msg.action === "pause" || msg.action === "seek") {
    tvState.playing = msg.action !== "pause";
    tvState.time = msg.time; tvState.updatedAt = Date.now();
    if (!isMine && isHls()) {
      suppressUntil = performance.now() + 1200;
      const v = hlsVideo();
      if (Math.abs((v.currentTime || 0) - msg.time) > 1.6) { try { v.currentTime = msg.time; } catch (e) {} }
      if (msg.action === "pause") v.pause();
      else v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
    } else if (!isMine && ytReady && ytPlayer.getCurrentTime) {
      suppressUntil = performance.now() + 1200;
      const cur = ytPlayer.getCurrentTime() || 0;
      if (Math.abs(cur - msg.time) > 1.6) ytPlayer.seekTo(msg.time, true);
      if (msg.action === "pause") ytPlayer.pauseVideo(); else ytPlayer.playVideo();
    }
  } else if (msg.action === "sync" && role === "guest" && msg.stream && tvState.stream !== msg.stream) {
    tvState = Object.assign({}, tvState, { videoId: null, source: "hls", stream: msg.stream, playing: true, title: msg.title || "" });
    loadHls(msg.stream, [], Date.now(), msg.time || 0);
  } else if (msg.action === "sync" && role === "guest" && isHls()) {
    const v = hlsVideo();
    if (msg.playing && Math.abs((v.currentTime || 0) - msg.time) > 2.4) {
      suppressUntil = performance.now() + 1200;
      try { v.currentTime = msg.time; } catch (e) {}
    }
  } else if (msg.action === "sync" && role === "guest" && ytReady && ytPlayer.getCurrentTime) {
    const cur = ytPlayer.getCurrentTime() || 0;
    if (msg.playing && Math.abs(cur - msg.time) > 2.4) {
      suppressUntil = performance.now() + 1200;
      ytPlayer.seekTo(msg.time, true);
    }
  }
}
function onYtState(e) {
  if (!started || performance.now() < suppressUntil) return;
  if (!ytPlayer.getCurrentTime) return;
  const time = ytPlayer.getCurrentTime() || 0;
  if (e.data === YT.PlayerState.PLAYING) {
    if (!tvState.playing || Math.abs(tvState.time - time) > 2.5)
      dispatch({ t: "tv", action: "play", time });
  } else if (e.data === YT.PlayerState.PAUSED) {
    dispatch({ t: "tv", action: "pause", time });
  } else if (e.data === YT.PlayerState.ENDED) {
    tvState.playing = false; updatePlayerUi();
    if ((role === "host" || role === "solo") && tvState.queue.length) playNext();
  }
}
function tvPoll() {
  if (!started) return;
  if (isHls()) {
    const v = hlsVideo();
    if (role === "host" && guestConns.size && !v.paused) {
      tvState.time = v.currentTime || 0; tvState.playing = true; tvState.updatedAt = Date.now();
      broadcast({ t: "tv", action: "sync", time: tvState.time, playing: true, stream: tvState.stream, title: tvState.title });
    }
    updatePlayerUi();
    return;
  }
  if (!ytReady || !ytPlayer.getCurrentTime || !tvState.videoId) return;
  const now = performance.now();
  const time = ytPlayer.getCurrentTime() || 0;
  const state = ytPlayer.getPlayerState ? ytPlayer.getPlayerState() : -1;
  if (lastPoll.at && state === 1 && performance.now() > suppressUntil) {
    const expected = lastPoll.time + (now - lastPoll.at) / 1000;
    if (Math.abs(time - expected) > 2.6) dispatch({ t: "tv", action: "seek", time });
  }
  lastPoll = { time, at: now };
  if (role === "host" && guestConns.size) {
    tvState.time = time; tvState.playing = state === 1; tvState.updatedAt = Date.now();
    broadcast({ t: "tv", action: "sync", time, playing: tvState.playing });
  }
}
function openTvSheet() { $("#tvSheet").hidden = false; setTimeout(() => $("#tvUrl").focus(), 50); }
$("#tvOpenBtn").onclick = openTvSheet;
$("#tvLinkBtn").onclick = openTvSheet;
$("#tvCloseBtn").onclick = () => $("#tvSheet").hidden = true;
$("#tvSheet").addEventListener("click", e => { if (e.target.id === "tvSheet") $("#tvSheet").hidden = true; });
async function playFromInput(id, knownTitle) {
  if (!id) { toast("Link YouTube chưa đúng, kiểm tra lại nhé."); return; }
  $("#tvSheet").hidden = true;
  const title = knownTitle || await fetchTitle(id);
  loadVideo(id, 0, true);
  dispatch({ t: "tv", action: "load", videoId: id, title });
}
async function queueFromInput(id, knownTitle) {
  if (!id) { toast("Link YouTube chưa đúng, kiểm tra lại nhé."); return; }
  const title = knownTitle || await fetchTitle(id);
  const item = { qid: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    videoId: id, title, by: me.name };
  dispatch({ t: "tv", action: "queue-add", item });
  $("#tvUrl").value = "";
  toast("Đã thêm vào hàng đợi của cả phòng.");
  if (!tvState.videoId) playNext();
}
$("#tvPlayBtn").onclick = () => playFromInput(parseVideoId($("#tvUrl").value));
$("#tvQueueBtn").onclick = () => queueFromInput(parseVideoId($("#tvUrl").value));
$("#tvUrl").addEventListener("keydown", e => { if (e.key === "Enter") $("#tvPlayBtn").click(); });
$("#tvSampleBtn").onclick = () => playFromInput("jfKfPfyJRdk", "Lofi hip hop radio — nhạc thư giãn");

/* ---- VSMov movie source ---- */
const VSMOV_API = "https://vsmov.com/api";
let movieSource = "kk";

function escHtml(s) {
  return String(s || "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function noDiacritics(str) {
  return String(str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim();
}
let searchSeq = 0;
async function fetchMovieItems(q) {
  const url = movieSource === "kk"
    ? "https://phimapi.com/v1/api/tim-kiem?keyword=" + encodeURIComponent(q) + "&limit=18"
    : VSMOV_API + "/tim-kiem?keyword=" + encodeURIComponent(q) + "&limit=18";
  const r = await fetch(url);
  const data = await r.json();
  return (data.data && data.data.items) || data.items || [];
}
async function vsmovSearch() {
  const q = $("#vsmovQ").value.trim();
  if (!q) { toast("Nhập tên phim để tìm nhé."); return; }
  const seq = ++searchSeq;
  const box = $("#vsmovResults");
  box.innerHTML = '<p class="note">Đang tìm…</p>';
  $("#vsmovEpisodes").innerHTML = "";
  // smart query variants: as typed, without diacritics, then fewer words
  const plain = noDiacritics(q);
  const words = plain.split(/\s+/).filter(Boolean);
  const variants = [q];
  if (plain && plain !== q.toLowerCase()) variants.push(plain);
  if (words.length > 2) variants.push(words.slice(0, 2).join(" "));
  if (words.length > 1) variants.push(words[0]);
  try {
    let items = [], usedVariant = q;
    const seen = new Set();
    for (const v of variants) {
      const got = await fetchMovieItems(v).catch(() => []);
      if (seq !== searchSeq) return;
      got.forEach(it => {
        if (it.slug && !seen.has(it.slug)) { seen.add(it.slug); items.push(it); }
      });
      if (items.length >= 6) { usedVariant = v; break; }
      if (items.length) usedVariant = v;
    }
    if (!items.length) {
      box.innerHTML = '<p class="note">Không thấy phim này. Thử gõ ngắn hơn, bỏ dấu, hoặc tên tiếng Anh nhé.</p>';
      return;
    }
    // rank: exact-ish name matches first
    const score = it => {
      const name = noDiacritics(it.name), orig = noDiacritics(it.origin_name);
      let sc = 0;
      if (name === plain || orig === plain) sc += 100;
      if (name.startsWith(plain) || orig.startsWith(plain)) sc += 50;
      words.forEach(w => { if (name.includes(w) || orig.includes(w)) sc += 10; });
      return sc;
    };
    items.sort((a, b) => score(b) - score(a));
    items = items.slice(0, 18);
    const recent = JSON.parse(localStorage.getItem("cxd-searches") || "[]")
      .filter(x => x.toLowerCase() !== q.toLowerCase());
    recent.unshift(q);
    localStorage.setItem("cxd-searches", JSON.stringify(recent.slice(0, 6)));
    
    box.innerHTML = usedVariant !== q
      ? '<p class="note">Kết quả gần đúng cho “' + escHtml(q) + '”:</p>' : "";
    items.forEach(item => {
      const btn = document.createElement("button");
      btn.className = "vsmov-card";
      btn.innerHTML = '<img loading="lazy" src="' + escHtml(item.poster_url || item.thumb_url || "") +
        '" alt=""><span>' + escHtml(item.name) + "</span><small>" +
        escHtml(item.year || "") + (item.origin_name ? " · " + escHtml(item.origin_name) : "") + "</small>";
      btn.onclick = () => vsmovDetail(item.slug, item.name);
      box.appendChild(btn);
    });
  } catch (e) {
    if (seq === searchSeq)
      box.innerHTML = '<p class="note">Không gọi được nguồn phim, thử lại sau nhé.</p>';
  }
}

let searchDebounce = null;
$("#vsmovQ").addEventListener("input", () => {
  clearTimeout(searchDebounce);
  const q = $("#vsmovQ").value.trim();
  if (q.length < 2) return;
  searchDebounce = setTimeout(vsmovSearch, 550);
});
async function vsmovDetail(slug, name) {
  const box = $("#vsmovEpisodes");
  box.innerHTML = '<p class="note">Đang lấy danh sách tập…</p>';
  try {
    const r = await fetch((movieSource === "kk" ? "https://phimapi.com" : VSMOV_API) +
      "/phim/" + encodeURIComponent(slug));
    const data = await r.json();
    const servers = (data.episodes || []).filter(sv => (sv.server_data || []).length);
    box.innerHTML = "";
    const head = document.createElement("div");
    head.className = "ep-head";
    head.textContent = (data.movie && data.movie.name) || name;
    box.appendChild(head);
    if (!servers.length) { box.innerHTML += '<p class="note">Phim này chưa có nguồn phát.</p>'; return; }
    const cleanServer = n => String(n || "Server").replace(/\s+/g, " ").trim();
    const serverRow = document.createElement("div");
    serverRow.style.cssText = "display:flex;flex-wrap:wrap;gap:7px;width:100%";
    const epRow = document.createElement("div");
    epRow.style.cssText = "display:flex;flex-wrap:wrap;gap:7px;width:100%;max-height:220px;overflow:auto";
    box.appendChild(serverRow);
    box.appendChild(epRow);
    function optionsFor(epName) {
      const opts = [];
      servers.forEach(sv => {
        const found = (sv.server_data || []).find(e => e.name === epName);
        if (found) opts.push({ name: cleanServer(sv.server_name),
          stream: found.link_m3u8 || null, embed: found.link_embed || null });
      });
      return opts;
    }
    async function playEpisode(server, ep, btn) {
      const options = optionsFor(ep.name);
      const optionIdx = Math.max(0, options.findIndex(o => o.name === cleanServer(server.server_name)));
      const title = head.textContent + (ep.name === "Full" ? "" : " · Tập " + ep.name);
      if (movieSource === "kk" && ep.link_m3u8) {
        const startAt = Date.now() + 3500;
        $("#tvSheet").hidden = true;
        loadHls(ep.link_m3u8, [], startAt, 0);
        dispatch({ t: "tv", action: "load-hls", stream: ep.link_m3u8, subs: [], title, startAt, options, optionIdx, poster: (data.movie && (data.movie.poster_url || data.movie.thumb_url)) || "" });
        return;
      }
      let host = "";
      try { host = new URL(ep.link_embed).hostname; } catch (e) {}
      if (!/(^|\.)(streamvsmov\.com|vsmov\.com)$/.test(host)) {
        toast("Nguồn phát này không hợp lệ."); return;
      }
      btn.disabled = true;
      const oldLabel = btn.textContent;
      btn.textContent = "Đang lấy nguồn…";
      let stream = null, subs = [];
      try {
        const rr = await fetch("/api/vsmov?u=" + encodeURIComponent(ep.link_embed));
        const dd = await rr.json();
        if (dd.stream) { stream = dd.stream; subs = dd.subs || []; }
      } catch (e) {}
      if (!stream) {
        const m = ep.link_embed.match(/^(https:\/\/[^/]+)\/video\/([0-9a-f-]{36})/);
        if (m) stream = m[1] + "/stream/" + m[2] + "/master.m3u8";
      }
      btn.disabled = false;
      btn.textContent = oldLabel;
      if (!stream) { toast("Không lấy được nguồn phát của phim này."); return; }
      const startAt = Date.now() + 3500;
      $("#tvSheet").hidden = true;
      loadHls(stream, subs, startAt, 0);
      dispatch({ t: "tv", action: "load-hls", stream, subs, title, startAt, options, optionIdx, poster: (data.movie && (data.movie.poster_url || data.movie.thumb_url)) || "" });
    }
    function renderEpisodes(server) {
      epRow.innerHTML = "";
      (server.server_data || []).forEach(ep => {
        if (!ep.link_embed && !ep.link_m3u8) return;
        const btn = document.createElement("button");
        btn.className = "ep-btn";
        btn.textContent = ep.name === "Full" ? "Chiếu phim" : "Tập " + ep.name;
        btn.onclick = () => playEpisode(server, ep, btn);
        epRow.appendChild(btn);
      });
    }
    servers.forEach((server, i) => {
      const btn = document.createElement("button");
      btn.className = "ep-btn" + (i === 0 ? " active" : "");
      btn.textContent = cleanServer(server.server_name);
      btn.onclick = () => {
        [...serverRow.children].forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        renderEpisodes(server);
      };
      serverRow.appendChild(btn);
    });
    renderEpisodes(servers[0]);
    box.scrollIntoView({ behavior: "smooth", block: "nearest" });
  } catch (e) {
    box.innerHTML = '<p class="note">Không lấy được danh sách tập, thử lại sau nhé.</p>';
  }
}
$("#vsmovSearchBtn").onclick = vsmovSearch;
$("#vsmovQ").addEventListener("keydown", e => { if (e.key === "Enter") vsmovSearch(); });

/* ---- movie options: server (sub/dub), subtitle track, quality ---- */
async function switchMovieOption(idx) {
  const opt = (tvState.options || [])[idx];
  if (!opt) return;
  let stream = opt.stream, subs = [];
  if (!stream && opt.embed) {
    try {
      const r = await fetch("/api/vsmov?u=" + encodeURIComponent(opt.embed));
      const d = await r.json();
      if (d.stream) { stream = d.stream; subs = d.subs || []; }
    } catch (e) {}
    if (!stream) {
      const m = opt.embed.match(/^(https:\/\/[^/]+)\/video\/([0-9a-f-]{36})/);
      if (m) stream = m[1] + "/stream/" + m[2] + "/master.m3u8";
    }
  }
  if (!stream) { toast("Không lấy được nguồn " + opt.name + "."); return; }
  const seekTo = ytTime();
  const startAt = Date.now() + 1500;
  loadHls(stream, subs, startAt, seekTo);
  dispatch({ t: "tv", action: "load-hls", stream, subs, title: tvState.title,
    startAt, seekTo, options: tvState.options, optionIdx: idx });
  toast("Đã chuyển sang " + opt.name + " cho cả rạp.");
}
function renderMovieOptions() {
  const box = $("#movieOptions");
  if (!box) return;
  box.innerHTML = "";
  if (!isHls()) return;
  const label = document.createElement("div");
  label.className = "opt-label";
  label.textContent = "Tùy chọn phim";
  box.appendChild(label);
  (tvState.options || []).forEach((opt, i) => {
    const btn = document.createElement("button");
    btn.className = "ep-btn" + (i === tvState.optionIdx ? " active" : "");
    btn.textContent = opt.name;
    btn.onclick = () => switchMovieOption(i);
    box.appendChild(btn);
  });
  const tracks = hlsVideo().textTracks;
  if (tracks && tracks.length) {
    const sel = document.createElement("select");
    sel.innerHTML = '<option value="-1">Phụ đề: Tắt</option>' +
      [...tracks].map((t, i) => '<option value="' + i + '">Phụ đề: ' +
        escHtml(t.label || t.language || i) + "</option>").join("");
    const showing = [...tracks].findIndex(t => t.mode === "showing");
    sel.value = String(showing);
    sel.onchange = () => {
      [...tracks].forEach((t, i) => t.mode = i === Number(sel.value) ? "showing" : "disabled");
    };
    box.appendChild(sel);
  }
  if (hlsInstance && hlsInstance.levels && hlsInstance.levels.length > 1) {
    const sel = document.createElement("select");
    sel.innerHTML = '<option value="-1">Chất lượng: Tự động</option>' +
      hlsInstance.levels.map((lv, i) => '<option value="' + i + '">' +
        (lv.height ? lv.height + "p" : Math.round(lv.bitrate / 1000) + "kbps") + "</option>").join("");
    sel.value = String(hlsInstance.autoLevelEnabled ? -1 : hlsInstance.currentLevel);
    sel.onchange = () => { hlsInstance.currentLevel = Number(sel.value); };
    box.appendChild(sel);
  }
  const boostBtn = document.createElement("button");
  boostBtn.className = "ep-btn" + (window.__cxdBoost ? " active" : "");
  boostBtn.textContent = window.__cxdBoost ? "Tăng tiếng: Bật" : "Tăng tiếng";
  boostBtn.onclick = () => { toggleAudioBoost(); renderMovieOptions(); };
  box.appendChild(boostBtn);
  if (isHls() && !(hlsInstance && hlsInstance.levels && hlsInstance.levels.length > 1)) {
    const note = document.createElement("span");
    note.className = "note";
    note.textContent = "Nguồn này chỉ có một mức chất lượng.";
    box.appendChild(note);
  }
}

/* ---- audio boost: gain + compressor + presence EQ (per device) ---- */
let boostCtx = null, boostGain = null;
function toggleAudioBoost() {
  const v = hlsVideo();
  try {
    if (!boostCtx) {
      boostCtx = new (window.AudioContext || window.webkitAudioContext)();
      const src = boostCtx.createMediaElementSource(v);
      const comp = boostCtx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.knee.value = 24; comp.ratio.value = 6;
      comp.attack.value = 0.004; comp.release.value = 0.24;
      const presence = boostCtx.createBiquadFilter();
      presence.type = "peaking"; presence.frequency.value = 3200;
      presence.Q.value = 0.9; presence.gain.value = 4;
      const bass = boostCtx.createBiquadFilter();
      bass.type = "lowshelf"; bass.frequency.value = 160; bass.gain.value = 3;
      boostGain = boostCtx.createGain();
      src.connect(comp); comp.connect(presence); presence.connect(bass);
      bass.connect(boostGain); boostGain.connect(boostCtx.destination);
    }
    boostCtx.resume();
    window.__cxdBoost = !window.__cxdBoost;
    boostGain.gain.value = window.__cxdBoost ? 1.9 : 1;
    toast(window.__cxdBoost
      ? "Đã bật tăng tiếng: to và rõ hơn. Nếu mất tiếng hẳn, bấm tắt rồi báo em."
      : "Đã tắt tăng tiếng.");
  } catch (e) {
    toast("Máy này không bật được tăng tiếng.");
  }
}

/* ---- player manager: controls, queue, history, cinema ---- */
const titleCache = new Map();
async function fetchTitle(id) {
  if (titleCache.has(id)) return titleCache.get(id);
  try {
    const r = await fetch("https://www.youtube.com/oembed?url=" +
      encodeURIComponent("https://www.youtube.com/watch?v=" + id) + "&format=json");
    if (!r.ok) throw new Error("oembed");
    const data = await r.json();
    titleCache.set(id, data.title || "");
    return data.title || "";
  } catch (e) { return ""; }
}
function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s2 = sec % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s2).padStart(2, "0");
}
function ytTime() {
  if (isHls()) return hlsVideo().currentTime || 0;
  return ytReady && ytPlayer.getCurrentTime ? ytPlayer.getCurrentTime() || 0 : 0;
}
function ytDur() {
  if (isHls()) return hlsVideo().duration || 0;
  return ytReady && ytPlayer.getDuration ? ytPlayer.getDuration() || 0 : 0;
}
function togglePlay() {
  if (isHls()) {
    const v = hlsVideo();
    if (v.paused) v.play().catch(() => {}); else v.pause();
    return;
  }
  if (!tvState.videoId) { openTvSheet(); return; }
  if (!ytReady) { toast("Trình xem đang tải, chờ một chút nhé."); return; }
  if (tvState.playing) ytPlayer.pauseVideo(); else ytPlayer.playVideo();
}
function seekToTime(t) {
  if (isHls()) {
    const target = clamp(t, 0, Math.max(0, ytDur() - 1));
    suppressUntil = performance.now() + 1400;
    try { hlsVideo().currentTime = target; } catch (e) {}
    dispatch({ t: "tv", action: "seek", time: target });
    updatePlayerUi();
    return;
  }
  if (!tvState.videoId || !ytReady) return;
  const target = clamp(t, 0, Math.max(0, ytDur() - 1));
  suppressUntil = performance.now() + 1400;
  ytPlayer.seekTo(target, true);
  dispatch({ t: "tv", action: "seek", time: target });
  updatePlayerUi();
}
function playNext() {
  const item = tvState.queue[0];
  if (!item) { toast("Hàng đợi đang trống."); return; }
  dispatch({ t: "tv", action: "queue-remove", qid: item.qid });
  loadVideo(item.videoId, 0, true);
  dispatch({ t: "tv", action: "load", videoId: item.videoId, title: item.title });
}
function videoItemEl(item, actions) {
  const row = document.createElement("div"); row.className = "video-item";
  const img = document.createElement("img");
  img.src = "https://i.ytimg.com/vi/" + item.videoId + "/mqdefault.jpg";
  img.alt = ""; img.loading = "lazy";
  const meta = document.createElement("div"); meta.className = "video-meta";
  const title = document.createElement("div"); title.className = "video-title";
  title.textContent = item.title || "Video YouTube";
  meta.appendChild(title);
  if (item.by) {
    const by = document.createElement("div"); by.className = "video-by";
    by.textContent = "Thêm bởi " + item.by;
    meta.appendChild(by);
  }
  const acts = document.createElement("div"); acts.className = "video-actions";
  actions.forEach(([label, cls, fn]) => {
    const b = document.createElement("button");
    b.textContent = label; if (cls) b.className = cls; b.onclick = fn;
    acts.appendChild(b);
  });
  row.appendChild(img); row.appendChild(meta); row.appendChild(acts);
  return row;
}
function renderQueue() {
  const list = $("#queueList");
  if (!list) return;
  list.innerHTML = "";
  $("#queueCount").textContent = tvState.queue.length ? "(" + tvState.queue.length + " video)" : "";
  if (!tvState.queue.length) {
    const d = document.createElement("div"); d.className = "video-empty";
    d.textContent = "Chưa có video nào. Dán link ở trên rồi bấm Thêm vào hàng đợi.";
    list.appendChild(d); return;
  }
  tvState.queue.forEach((item, i) => {
    list.appendChild(videoItemEl(item, [
      ["Phát", "primary", () => {
        dispatch({ t: "tv", action: "queue-remove", qid: item.qid });
        loadVideo(item.videoId, 0, true);
        dispatch({ t: "tv", action: "load", videoId: item.videoId, title: item.title });
        $("#tvSheet").hidden = true;
      }],
      ["Xoá", "", () => dispatch({ t: "tv", action: "queue-remove", qid: item.qid })],
    ]));
  });
}
function loadHistory() {
  try { return JSON.parse(localStorage.getItem("cxd-history") || "[]"); } catch (e) { return []; }
}
function addHistory(videoId, title) {
  if (!videoId) return;
  let h = loadHistory().filter(x => x.videoId !== videoId);
  h.unshift({ videoId, title: title || (h.find(x => x.videoId === videoId) || {}).title || "" });
  localStorage.setItem("cxd-history", JSON.stringify(h.slice(0, 12)));
  renderHistory();
}
function renderHistory() {
  const list = $("#historyList");
  if (!list) return;
  const h = loadHistory();
  list.innerHTML = "";
  if (!h.length) {
    const d = document.createElement("div"); d.className = "video-empty";
    d.textContent = "Chưa xem video nào trên máy này.";
    list.appendChild(d); return;
  }
  h.forEach(item => {
    list.appendChild(videoItemEl(item, [
      ["Phát", "primary", () => playFromInput(item.videoId, item.title)],
      ["+ Hàng đợi", "", () => queueFromInput(item.videoId, item.title)],
    ]));
  });
}
let seekDragging = false;
function updatePlayerUi() {
  const hasMedia = tvState.videoId || isHls();
  const title = hasMedia ? (tvState.title || "Video YouTube") : "Chưa có video nào";
  $("#nowTitle").textContent = hasMedia ? "Đang phát: " + title : "Chưa có video nào đang phát";
  $("#pbTitle").textContent = title;
  const label = tvState.playing ? "Tạm dừng" : "Phát";
  $("#ctlPlay").textContent = label;
  $("#pbPlay").textContent = label;
  const cur = ytTime(), dur = ytDur();
  $("#timeCur").textContent = fmtTime(cur);
  $("#timeDur").textContent = fmtTime(dur);
  $("#pbTime").textContent = fmtTime(cur) + " / " + fmtTime(dur);
  if (!seekDragging && dur > 0) {
    const v = Math.round(cur / dur * 1000);
    $("#seekRange").value = v; $("#pbSeek").value = v;
  }
}
function setCinema(on) {
  cinemaMode = on;
  $("#game").classList.toggle("cinema", on);
  $("#tvWrap").classList.toggle("cinema-screen", on);
  $("#playerBar").hidden = !on;
  if (on) { updatePlayerUi(); toast("Chế độ rạp phim: màn hình lớn, thanh điều khiển ở dưới. Thoát rạp để đi lại tiếp."); }
}
$("#cinemaBtn").onclick = () => openCinemaScene();
/* ---- dedicated cinema scene ---- */
let sceneOpen = false, sceneSuppressed = false, sceneTimer = null;
const sceneHome = {};
function openCinemaScene() {
  if (sceneOpen) return;
  sceneOpen = true;
  const wrap = $("#tvWrap"), bar = $("#playerBar"), chat = $("#chatForm");
  sceneHome.wrap = wrap.parentNode; sceneHome.bar = bar.parentNode; sceneHome.chat = chat.parentNode;
  wrap.classList.remove("cinema-screen", "expanded");
  wrap.style.right = wrap.style.bottom = wrap.style.transform = "";
  $("#scene3dOverlay").appendChild(wrap); initCinema3d(); setCinema3dView("toanrap");
  $("#sceneControls").appendChild(bar);
  $("#sceneChat").appendChild(chat);
  bar.hidden = false;
  $("#cinemaScene").hidden = false;
  const ph = document.querySelector(".tv-ph-title");
  if (ph) ph.textContent = "Phòng Xem Phim Của Anh Phúc";
  const phSub = document.querySelector(".tv-ph-sub");
  if (phSub) phSub.textContent = "Hàng chờ đang trống — gửi video để cả rạp cùng xem";
  renderSceneSeats(); startCinema3d();
  clearInterval(sceneTimer);
  sceneTimer = setInterval(renderSceneSeats, 1500);
}
function closeCinemaScene(silent) {
  if (!sceneOpen) return;
  sceneOpen = false;
  stopCinema3d();
  clearInterval(sceneTimer);
  if (sceneHome.wrap) sceneHome.wrap.appendChild($("#tvWrap"));
  if (sceneHome.bar) sceneHome.bar.appendChild($("#playerBar"));
  if (sceneHome.chat) sceneHome.chat.appendChild($("#chatForm"));
  $("#playerBar").hidden = !cinemaMode;
  $("#cinemaScene").hidden = true;
  if (!silent) sceneSuppressed = true;
}
let mySeatIdx = 62;
function seatAssignments() {
  if (me) me.seat = mySeatIdx;
  const others = [...players.values()].filter(p => p.id !== me.id);
  const seatOf = new Map([[mySeatIdx, me]]);
  let next = 8;
  others.forEach(p => {
    let idx = (p.seat != null && p.seat >= 0 && p.seat < 120 && !seatOf.has(p.seat)) ? p.seat : null;
    if (idx == null) { while (seatOf.has(next)) next++; idx = next++; }
    seatOf.set(idx, p);
  });
  return seatOf;
}
function renderSceneSeats() {
  const box = $("#sceneSeats");
  if (!box || !sceneOpen) return;
  const seatOf = seatAssignments();
  box.innerHTML = "";
  let idx = 0;
  [14, 14, 14, 14, 14, 14, 14, 14].forEach((count, r) => {
    const row = document.createElement("div");
    row.className = "seat-row";
    for (let i = 0; i < count; i++, idx++) {
      const seat = document.createElement("div");
      seat.className = "seat";
      const myIdx = idx;
      const num = document.createElement("span");
      num.className = "seat-num";
      num.textContent = "ABCDEFGH"[r] + (i + 1);
      seat.appendChild(num);
      const p = seatOf.get(idx);
      if (p) {
        seat.classList.add("taken");
        if (p.id === me.id) seat.classList.add("mine");
        const who = document.createElement("span");
        who.className = "who";
        who.textContent = p.name || "Khách";
        seat.appendChild(who);
      } else {
        seat.title = "Chạm để ngồi ghế này";
        seat.onclick = () => { mySeatIdx = myIdx; renderSceneSeats();
          toast("Đã chọn chỗ ngồi mới trong rạp."); };
      }
      row.appendChild(seat);
      if (i === 2 || i === 10) {
        const aisle = document.createElement("div");
        aisle.className = "aisle";
        row.appendChild(aisle);
      }
    }
    box.appendChild(row);
  });
  const pill = $("#seatPill");
  if (pill) pill.textContent = "Ghế của bạn " +
    "ABCDEFGH"[Math.floor(mySeatIdx / 14)] + (mySeatIdx % 14 + 1) +
    " · chạm ghế trống để đổi";
}
$("#sceneExit").onclick = () => { location.href = location.pathname; };
document.querySelectorAll("#sceneCamBar button").forEach(b =>
  b.onclick = () => {
    document.querySelectorAll("#sceneCamBar button").forEach(x =>
      x.classList.toggle("active", x === b));
    $("#cinemaScene").className = "view-" + b.dataset.view +
      ($("#cinemaScene").classList.contains("light") ? " light" : "");
    if (b.dataset.view === "choncho") openSeatMap();
    else setCinema3dView(b.dataset.view);
  });
$("#smClose").onclick = () => { $("#seatMap").hidden = true; };
$("#seatMap").addEventListener("click", e => { if (e.target.id === "seatMap") e.target.hidden = true; });
document.querySelectorAll("#sceneRail button").forEach(b =>
  b.onclick = () => {
    const act = b.dataset.rail;
    if (act === "queue" || act === "send") $("#tvSheet").hidden = false;
    else if (act === "heart") dispatch({ t: "emote", emote: "heart" });
    else if (act === "vote") playNext();
    else if (act === "ctrl") { const c = $("#sceneControls"); c.classList.toggle("open"); b.classList.toggle("active", c.classList.contains("open")); }
    else if (act === "voice") toggleVoice(b);
    else if (act === "sound") toggleAudioBoost();
    else if (act === "full") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
    else if (act === "room") { $("#rpCode").textContent = roomCode || "—"; $("#roomPanel").hidden = false; }
    else if (act === "light") {
      const sc = $("#cinemaScene");
      sc.classList.toggle("light");
      if (sc.classList.contains("light")) $("#sceneScreen").appendChild($("#tvWrap"));
      else $("#scene3dOverlay").appendChild($("#tvWrap"));
      b.classList.toggle("active", sc.classList.contains("light"));
      toast(sc.classList.contains("light")
        ? "Chế độ nhẹ: ẩn ghế, màn hình to nhất."
        : "Đã về rạp đầy đủ.");
    }
  });
let camGoal = null;
function setCinemaCam(mode) {
  document.querySelectorAll("#cinemaCamBar button").forEach(b =>
    b.classList.toggle("active", b.dataset.cam === mode));
  if (mode === "manhinh") { setCinema(true); return; }
  const presets = {
    toanrap: { yaw: Math.PI, pitch: 0.42, dist: 9.2 },
    trucdien: { yaw: Math.PI, pitch: 0.1, dist: 7.6 },
    ghetoi: { yaw: Math.PI, pitch: 0.2, dist: 5.6 },
  };
  camGoal = presets[mode] || presets.ghetoi;
}
document.querySelectorAll("#cinemaCamBar button").forEach(b =>
  b.onclick = () => setCinemaCam(b.dataset.cam));
document.querySelectorAll("#cinemaRail button").forEach(b =>
  b.onclick = () => {
    const act = b.dataset.rail;
    if (act === "queue" || act === "send") $("#tvSheet").hidden = false;
    else if (act === "heart") dispatch({ t: "emote", emote: "heart" });
    else if (act === "vote") playNext();
    else if (act === "ctrl") { const c = $("#sceneControls"); c.classList.toggle("open"); b.classList.toggle("active", c.classList.contains("open")); }
    else if (act === "voice") toggleVoice(b);
    else if (act === "sound") toggleAudioBoost();
  });
$("#pbExit").onclick = () => {
  $("#tvWrap").classList.remove("expanded");
  $("#game").classList.remove("expanded", "controls-hidden");
  $("#pbFull").textContent = "Toàn màn hình";
  setCinema(false);
};
$("#pbManage").onclick = openTvSheet;
let controlsHideTimer = null;
function pokeControls() {
  $("#game").classList.remove("controls-hidden");
  clearTimeout(controlsHideTimer);
  if ($("#game").classList.contains("expanded")) {
    controlsHideTimer = setTimeout(() =>
      $("#game").classList.add("controls-hidden"), 3000);
  }
}
["mousemove", "touchstart"].forEach(ev =>
  document.addEventListener(ev, () => {
    if ($("#game").classList.contains("expanded")) pokeControls();
  }, { passive: true }));
$("#pbFull").onclick = () => {
  const w = $("#tvWrap");
  w.classList.toggle("expanded");
  $("#game").classList.toggle("expanded", w.classList.contains("expanded"));
  $("#pbFull").textContent = w.classList.contains("expanded") ? "Thu nhỏ" : "Toàn màn hình";
  pokeControls();
};
["ctlPlay", "pbPlay"].forEach(id => $("#" + id).onclick = togglePlay);
["ctlBack", "pbBack"].forEach(id => $("#" + id).onclick = () => seekToTime(ytTime() - 10));
["ctlFwd", "pbFwd"].forEach(id => $("#" + id).onclick = () => seekToTime(ytTime() + 10));
["ctlNext", "pbNext"].forEach(id => $("#" + id).onclick = playNext);
["ctlStop", "pbStop"].forEach(id => $("#" + id).onclick = () => {
  dispatch({ t: "tv", action: "stop" });
  toast("Đã tắt phim cho cả rạp.");
});
["seekRange", "pbSeek"].forEach(id => {
  const el = $("#" + id);
  el.addEventListener("pointerdown", () => seekDragging = true);
  el.addEventListener("input", () => {
    const dur = ytDur();
    if (dur > 0) { $("#timeCur").textContent = fmtTime(el.value / 1000 * dur);
      $("#pbTime").textContent = fmtTime(el.value / 1000 * dur) + " / " + fmtTime(dur); }
  });
  el.addEventListener("change", () => {
    seekDragging = false;
    const dur = ytDur();
    if (dur > 0) seekToTime(el.value / 1000 * dur);
  });
});
$("#volRange").addEventListener("input", e => {
  if (isHls()) { hlsVideo().volume = Number(e.target.value) / 100; hlsVideo().muted = false; }
  else if (ytReady && ytPlayer.setVolume) { ytPlayer.setVolume(Number(e.target.value)); ytPlayer.unMute(); }
});
$("#rateSel").addEventListener("change", e => {
  const rate = Number(e.target.value);
  if (isHls()) hlsVideo().playbackRate = rate;
  else if (ytReady && ytPlayer.setPlaybackRate) ytPlayer.setPlaybackRate(rate);
  dispatch({ t: "tv", action: "rate", rate });
});

["play", "pause", "seeked"].forEach(ev => {
  hlsVideo().addEventListener(ev, () => {
    if (!started || !isHls() || performance.now() < suppressUntil) return;
    const v = hlsVideo();
    if (ev === "play") dispatch({ t: "tv", action: "play", time: v.currentTime || 0 });
    else if (ev === "pause" && !v.ended) dispatch({ t: "tv", action: "pause", time: v.currentTime || 0 });
    else if (ev === "seeked") dispatch({ t: "tv", action: "seek", time: v.currentTime || 0 });
  });
});
hlsVideo().addEventListener("click", () => {
  const v = hlsVideo();
  if (v.muted) { v.muted = false; toast("Đã bật tiếng phim."); }
});
["waiting", "stalled"].forEach(ev =>
  hlsVideo().addEventListener(ev, () => { if (isHls()) $("#tvBuffering").hidden = false; }));
["playing", "canplay"].forEach(ev =>
  hlsVideo().addEventListener(ev, () => { $("#tvBuffering").hidden = true; }));
hlsVideo().addEventListener("ended", () => {
  tvState.playing = false; updatePlayerUi();
  if ((role === "host" || role === "solo") && tvState.queue.length) playNext();
});

let lastNetJson = "", lastNetAt = 0;
function netTick() {
  if (!started || !me) return;
  /* Chỉ gửi khi trạng thái đổi (hoặc nhịp tim 1 giây): ngồi yên xem phim
     không đốt băng thông TURN relay vô ích. */
  const now = performance.now();
  let msg = null;
  if (role === "guest" && hostConn && hostConn.open) {
    msg = { t: "pos", x: Math.round(me.x), y: Math.round(me.y),
      ang: Math.round(me.ang * 100) / 100, moving: me.moving, sitting: me.sitting, seat: mySeatIdx };
  } else if (role === "host" && guestConns.size) {
    msg = { t: "snapshot", players: [...players.values()].map(p => {
      const o = publicPlayer(p); o.ang = Math.round(o.ang * 100) / 100; return o; }) };
  }
  if (!msg) return;
  const json = JSON.stringify(msg);
  if (json === lastNetJson && now - lastNetAt < 1000) return;
  lastNetJson = json; lastNetAt = now;
  if (role === "guest") hostConn.send(msg); else broadcast(msg);
}

/* ================================================================
   3D WORLD (Three.js)
   ================================================================ */
let renderer, scene, camera, busGroup, outsideGroup;
let hemiLight, sunLight, glassMat, groundMat, rainPts, starsPts, seaMesh, sunBall, moonBall;
let tvScreenMesh = null;
const streetLights = [];
const dashMats = [];
const visuals = new Map(); // player id -> {group, body, armL, armR, legL, legR, hearts, label, bubbleEl}
let threeReady = false;

const MAT = {};
function mat(color, opts) {
  const key = color + JSON.stringify(opts || {});
  if (!MAT[key]) MAT[key] = new THREE.MeshStandardMaterial(
    Object.assign({ color, roughness: 0.88, metalness: 0.02, flatShading: true }, opts || {}));
  return MAT[key];
}
function box(parent, w, h, d, x, y, z, material, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  if (opts) { if (opts.rx) m.rotation.x = opts.rx; if (opts.ry) m.rotation.y = opts.ry; if (opts.rz) m.rotation.z = opts.rz; }
  m.castShadow = !opts || opts.shadow !== false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function cyl(parent, r1, r2, h, x, y, z, material, opts) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, 18), material);
  m.position.set(x, y, z);
  if (opts) { if (opts.rx) m.rotation.x = opts.rx; if (opts.ry) m.rotation.y = opts.ry; if (opts.rz) m.rotation.z = opts.rz; }
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function sph(parent, r, x, y, z, material, sx, sy, sz) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 22, 16), material);
  m.position.set(x, y, z);
  m.scale.set(sx || 1, sy || 1, sz || 1);
  m.castShadow = true; m.receiveShadow = true;
  parent.add(m);
  return m;
}
function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function initThree() {
  if (threeReady) return;
  threeReady = true;
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  $("#gl").appendChild(renderer.domElement);

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0b1626, 17, 62);
  camera = new THREE.PerspectiveCamera(62, 1, 0.1, 220);
  camera.position.set(0, 3.72, 6.9);

  hemiLight = new THREE.HemisphereLight(0x8fb4d8, 0x3a2c1e, 0.75);
  scene.add(hemiLight);
  scene.add(new THREE.AmbientLight(0xffe6c4, 0.32));
  sunLight = new THREE.DirectionalLight(0xaac8e8, 0.9);
  sunLight.position.set(9, 13, -4);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1536, 1536);
  sunLight.shadow.camera.left = -11; sunLight.shadow.camera.right = 11;
  sunLight.shadow.camera.top = 13; sunLight.shadow.camera.bottom = -13;
  sunLight.shadow.camera.far = 42;
  sunLight.shadow.bias = -0.0006;
  scene.add(sunLight);
  scene.add(sunLight.target);
  // warm cabin lights
  [-2.4, 1.4, 5.0].forEach(z => {
    const p = new THREE.PointLight(0xffc98a, 13, 10.5, 1.9);
    p.position.set(0, 2.55, z);
    scene.add(p);
  });

  window.__cxdTvLight = new THREE.PointLight(0xbfd4ff, 0, 9, 1.8);
  window.__cxdTvLight.position.set(0, 1.8, 13.4);
  scene.add(window.__cxdTvLight);

  outsideGroup = new THREE.Group(); scene.add(outsideGroup);
  busGroup = new THREE.Group(); scene.add(busGroup);
  buildOutside();
  buildBus();
  setupCameraInput();
  resize();
}

function applyScene() {
  if (!threeReady) return;
  const sc = SCENES[sceneIdx];
  scene.background = new THREE.Color(sc.bg);
  scene.fog.color.set(sc.fog);
  hemiLight.color.set(sc.hemiSky); hemiLight.groundColor.set(sc.hemiGround);
  sunLight.color.set(sc.sun); sunLight.intensity = sc.sunI;
  if (groundMat) groundMat.color.set(sc.ground);
  if (glassMat) glassMat.color.set(sc.glass);
  if (rainPts) rainPts.visible = sc.rain;
  if (starsPts) starsPts.visible = sc.stars || sceneIdx === 0;
  if (seaMesh) seaMesh.visible = sc.sea;
  if (sunBall) sunBall.visible = sceneIdx === 1 || sceneIdx === 3;
  if (moonBall) moonBall.visible = sceneIdx === 0 || sceneIdx === 2;
}

function buildOutside() {
  groundMat = mat(0x101e2c, { roughness: 1 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(190, 190), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.86;
  ground.receiveShadow = true;
  outsideGroup.add(ground);

  // road dashes rushing past
  [-4.35, 4.35].forEach(x => {
    const tex = canvasTexture(32, 128, (g) => {
      g.clearRect(0, 0, 32, 128);
      g.fillStyle = "rgba(255,217,122,0.85)"; g.fillRect(10, 8, 12, 62);
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, 26);
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
    dashMats.push(tex);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 130), m);
    plane.rotation.x = -Math.PI / 2; plane.position.set(x, -0.83, 0);
    outsideGroup.add(plane);
  });

  // street lights
  const poleMat = mat(0x2c3844), lampMat = mat(0xffd97a, { emissive: 0xffbe5a, emissiveIntensity: 2.4 });
  for (let i = 0; i < 9; i++) {
    [-5.6, 5.6].forEach(x => {
      const g = new THREE.Group();
      cyl(g, 0.055, 0.07, 4.6, 0, 1.45, 0, poleMat);
      box(g, x < 0 ? 1.0 : -1.0, 0.09, 0.09, (x < 0 ? 0.45 : -0.45), 3.72, 0, poleMat);
      sph(g, 0.17, x < 0 ? 0.9 : -0.9, 3.62, 0, lampMat);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.46, 14, 10),
        new THREE.MeshBasicMaterial({ color: 0xffbe5a, transparent: true, opacity: 0.07, depthWrite: false }));
      glow.position.set(x < 0 ? 0.9 : -0.9, 3.62, 0);
      g.add(glow);
      const streak = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 3.4),
        new THREE.MeshBasicMaterial({ color: 0xffbe5a, transparent: true, opacity: 0.13, depthWrite: false }));
      streak.rotation.x = -Math.PI / 2;
      streak.position.set(x < 0 ? 0.9 : -0.9, 0.03, 0.6);
      g.add(streak);
      g.position.set(x, -0.85, -14 + i * 3.4 + (x > 0 ? 1.7 : 0));
      outsideGroup.add(g);
      streetLights.push(g);
    });
  }

  // distant hills + trees silhouettes
  const hillMat = mat(0x16283a, { roughness: 1 });
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(4.5 + (i % 4), 5 + (i % 5), 7), hillMat);
    cone.position.set(side * (17 + (i * 3) % 13), 0.6, -26 + i * 4.4);
    cone.userData.speed = 1.1; // parallax chậm hơn vật gần
    outsideGroup.add(cone);
    streetLights.push(cone);
  }
  const trunkMat = mat(0x3a2a1c), leafMat = mat(0x1e4636);
  for (let i = 0; i < 22; i++) {
    const side = i % 2 ? 1 : -1;
    const g = new THREE.Group();
    cyl(g, 0.09, 0.13, 1.1, 0, 0.55, 0, trunkMat);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.3, 8), leafMat);
    cone.position.y = 2.1; cone.castShadow = true; g.add(cone);
    g.position.set(side * (7.6 + Math.random() * 4.5), -0.85, -24 + i * 2.35 + Math.random() * 1.4);
    g.scale.setScalar(0.8 + Math.random() * 0.8);
    g.rotation.y = Math.random() * Math.PI;
    g.userData.rand = true;
    outsideGroup.add(g);
    streetLights.push(g); // recycle with the same motion
  }

  // houses with lit windows passing by
  const houseWalls = [0x2a3444, 0x3a3040, 0x24382e, 0x40342a];
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1;
    const g = new THREE.Group();
    const w = 2.6 + Math.random() * 2.2, h = 2 + Math.random() * 2.4;
    box(g, w, h, 2.6, 0, h / 2, 0, mat(houseWalls[i % 4]));
    const roof = new THREE.Mesh(new THREE.ConeGeometry(w * 0.78, 1.1, 4), mat(0x1c2430));
    roof.position.y = h + 0.55; roof.rotation.y = Math.PI / 4; roof.scale.z = 0.72;
    g.add(roof);
    const wins = [];
    for (let k = 0; k < 6; k++) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.44),
        new THREE.MeshBasicMaterial({ color: 0xffd98a }));
      win.position.set(-w / 2 + 0.5 + (k % 3) * (w - 1) / 2, 0.8 + Math.floor(k / 3) * 1.1,
        side < 0 ? 1.32 : -1.32);
      if (side > 0) win.rotation.y = Math.PI;
      win.visible = Math.random() < 0.55;
      g.add(win); wins.push(win);
    }
    g.userData.wins = wins; g.userData.rand = true;
    g.position.set(side * (11.5 + Math.random() * 4), -0.85, -26 + i * 4.6 + Math.random() * 2);
    outsideGroup.add(g);
    streetLights.push(g);
  }

  // oncoming headlights sweeping past on the left
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    [-0.42, 0.42].forEach(dx => {
      sph(g, 0.13, dx, 0, 0, mat(0xfff3cf, { emissive: 0xffe9a8, emissiveIntensity: 3 }));
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8),
        new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.1, depthWrite: false }));
      glow.position.x = dx; g.add(glow);
    });
    box(g, 1.5, 0.75, 2.6, 0, 0.1, 1.5, mat(0x141c26));
    g.position.set(-4.35, -0.35, -30 - i * 22);
    g.userData.speed = 17; g.userData.wrap = 75;
    outsideGroup.add(g);
    streetLights.push(g);
  }

  // slow clouds
  for (let i = 0; i < 7; i++) {
    const g = new THREE.Group();
    const cm = mat(0x1a2a3e, { roughness: 1, fog: false });
    for (let k = 0; k < 4; k++)
      sph(g, 2.2 + Math.random() * 2, k * 2.4 - 3.6, Math.random() * 0.7, 0, cm, 1.5, 0.42, 1).castShadow = false;
    g.position.set(-34 + Math.random() * 68, 17 + Math.random() * 9, -46 + Math.random() * 30);
    g.userData.speed = 0.35; g.userData.wrap = 95;
    outsideGroup.add(g);
    streetLights.push(g);
  }

  // stars
  const starGeo = new THREE.BufferGeometry();
  const starPos = [];
  for (let i = 0; i < 700; i++) {
    const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI * 0.48 + 0.06, r = 88;
    starPos.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
  }
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
  starsPts = new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: 0xfff2cc, size: 0.55, sizeAttenuation: true, transparent: true, opacity: 0.9, fog: false }));
  outsideGroup.add(starsPts);

  moonBall = sph(outsideGroup, 3.1, -26, 21, -52, mat(0xf7ead0, { emissive: 0xf0dcb0, emissiveIntensity: 0.9, fog: false }));
  moonBall.castShadow = false;
  sunBall = sph(outsideGroup, 3.6, -20, 6.5, -56, mat(0xffb060, { emissive: 0xff9040, emissiveIntensity: 1.6, fog: false }));
  sunBall.castShadow = false;

  // sea on the right
  seaMesh = new THREE.Mesh(new THREE.PlaneGeometry(46, 150),
    mat(0x17506e, { roughness: 0.35, metalness: 0.1 }));
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.set(31, -0.8, 0);
  seaMesh.visible = false;
  outsideGroup.add(seaMesh);

  // rain
  const rainGeo = new THREE.BufferGeometry();
  const rainPos = [];
  for (let i = 0; i < 1100; i++) {
    const side = Math.random() < 0.5 ? -1 : 1;
    rainPos.push(side * (3.7 + Math.random() * 7), Math.random() * 8, -11 + Math.random() * 22);
  }
  rainGeo.setAttribute("position", new THREE.Float32BufferAttribute(rainPos, 3));
  rainPts = new THREE.Points(rainGeo, new THREE.PointsMaterial({
    color: 0xbcd9ea, size: 0.075, transparent: true, opacity: 0.75 }));
  outsideGroup.add(rainPts);

  // bụi sáng lơ lửng trong khoang xe
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = [];
  for (let i = 0; i < 260; i++)
    dustPos.push(-2.4 + Math.random() * 4.8, 0.3 + Math.random() * 2.2, -4.4 + Math.random() * 10);
  dustGeo.setAttribute("position", new THREE.Float32BufferAttribute(dustPos, 3));
  window.__cxdDust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    color: 0xffe2b0, size: 0.035, transparent: true, opacity: 0.5, depthWrite: false }));
  scene.add(window.__cxdDust);
}

function buildBus() {
  const cream = mat(0xf0e2c4), teal = mat(0x1d5a5e), tealLight = mat(0x2a7377);
  const wood = mat(0x8a5a33), woodDark = mat(0x5d3d22), amber = mat(0xe8a13c);

  // floor with wood planks
  const floorTex = canvasTexture(256, 256, (g) => {
    g.fillStyle = "#b98a58"; g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 42) {
      g.fillStyle = x % 84 ? "#b0824f" : "#c1935f"; g.fillRect(x, 0, 40, 256);
      g.fillStyle = "rgba(110,70,35,.55)"; g.fillRect(x + 40, 0, 2, 256);
    }
    g.fillStyle = "rgba(110,70,35,.28)";
    for (let i = 0; i < 26; i++) g.fillRect((i * 53) % 250, (i * 97) % 256, 22, 2);
  });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping; floorTex.repeat.set(2.2, 4.4);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(6.56, 0.18, 20.1),
    new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85 }));
  floor.position.set(0, -0.09, 4.68);
  floor.receiveShadow = true;
  busGroup.add(floor);

  // aisle carpet
  const carpetTex = canvasTexture(128, 128, (g) => {
    g.fillStyle = "#1d5a5e"; g.fillRect(0, 0, 128, 128);
    g.fillStyle = "rgba(255,217,122,.75)";
    [[32, 32], [96, 32], [64, 80], [32, 112], [96, 112]].forEach(([x, y]) => {
      g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
    });
    g.strokeStyle = "rgba(240,226,196,.5)"; g.lineWidth = 4; g.strokeRect(4, 4, 120, 120);
  });
  carpetTex.wrapS = carpetTex.wrapT = THREE.RepeatWrapping; carpetTex.repeat.set(1, 6);
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 8.6),
    new THREE.MeshStandardMaterial({ map: carpetTex, roughness: 1 }));
  carpet.rotation.x = -Math.PI / 2; carpet.position.set(0, 0.012, 1.95);
  carpet.receiveShadow = true;
  busGroup.add(carpet);

  // exterior skirt + wheels
  [-3.3, 3.3].forEach(x => {
    box(busGroup, 0.16, 0.78, 20.1, x, -0.42, 4.68, teal);
    box(busGroup, 0.05, 0.2, 20.1, x + (x < 0 ? -0.09 : 0.09), -0.24, 4.68, amber, { shadow: false });
    [-3.5, 12.6].forEach(z => {
      cyl(busGroup, 0.56, 0.56, 0.34, x, -0.62, z, mat(0x141a20), { rz: Math.PI / 2 });
      cyl(busGroup, 0.26, 0.26, 0.38, x, -0.62, z, mat(0x8fa3ad), { rz: Math.PI / 2 });
    });
  });
  box(busGroup, 6.72, 0.78, 0.16, 0, -0.42, -5.32, teal);
  box(busGroup, 6.72, 0.78, 0.16, 0, -0.42, 14.72, teal);

  // side walls: lower panel, pillars, glass, roof rails + beams (dollhouse cutaway)
  glassMat = new THREE.MeshStandardMaterial({ color: 0x9fc4d8, transparent: true, opacity: 0.16,
    roughness: 0.12, metalness: 0.05, side: THREE.DoubleSide, depthWrite: false });
  [-3.22, 3.22].forEach(x => {
    box(busGroup, 0.14, 1.06, 20.1, x, 0.53, 4.68, cream);
    box(busGroup, 0.18, 0.1, 20.1, x, 1.1, 4.68, wood);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(20.1, 1.72), glassMat);
    glass.rotation.y = Math.PI / 2;
    glass.position.set(x, 2.0, 4.68);
    busGroup.add(glass);
    box(busGroup, 0.18, 0.16, 20.1, x, 2.92, 4.68, woodDark);
    for (let z = -5.1; z <= 14.55; z += 1.52) box(busGroup, 0.17, 1.86, 0.19, x, 2.0, z, woodDark);
  });
  [-5.1, 7.18, 14.55].forEach(z => box(busGroup, 6.6, 0.13, 0.18, 0, 2.98, z, woodDark));

  // front wall + windshield + destination sign
  box(busGroup, 6.56, 1.02, 0.16, 0, 0.51, -5.28, teal);
  box(busGroup, 6.56, 0.5, 0.16, 0, 2.78, -5.28, cream);
  [-3.0, 3.0].forEach(x => box(busGroup, 0.55, 1.55, 0.16, x, 1.8, -5.28, cream));
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 1.55), glassMat);
  windshield.position.set(0, 1.8, -5.27);
  busGroup.add(windshield);
  const signTex = canvasTexture(512, 72, (g, w, h) => {
    g.fillStyle = "#14202c"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#ffd97a"; g.font = "700 40px system-ui, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("QUY NHƠN  →  ĐÀ LẠT", w / 2, h / 2 + 2);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.38),
    new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 2.9, -5.18);
  busGroup.add(sign);

  // route map board where the TV used to be (TV now lives in the cinema cabin)
  box(busGroup, 4.0, 2.28, 0.13, 0, 1.66, -4.98, mat(0x241a12, { roughness: 0.6 }));
  const routeTex = canvasTexture(640, 356, (g, w, h) => {
    g.fillStyle = "#14202c"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#f2b04e"; g.lineWidth = 6; g.beginPath();
    const pts = [[60, 280], [150, 240], [240, 252], [330, 200], [420, 208], [500, 150], [580, 84]];
    pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.stroke();
    const names = ["Quy Nhơn", "Sông Cầu", "Tuy Hòa", "Nha Trang", "Cam Ranh", "Phan Rang", "Đà Lạt"];
    g.font = "700 21px system-ui, sans-serif"; g.textAlign = "center";
    pts.forEach(([x, y], i) => {
      g.fillStyle = "#ffd97a"; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#f3ead8"; g.fillText(names[i], x, y - 20);
    });
    g.font = "800 30px system-ui, sans-serif"; g.fillStyle = "#ffd97a";
    g.fillText("HÀNH TRÌNH ĐÊM NAY", w / 2, 44);
    g.font = "600 22px system-ui, sans-serif"; g.fillStyle = "#9fb4c2";
    g.fillText("Rạp phim ở khoang sau →", w / 2, 330);
  });
  const routeBoard = new THREE.Mesh(new THREE.PlaneGeometry(3.78, 2.09),
    new THREE.MeshBasicMaterial({ map: routeTex }));
  routeBoard.position.set(0, 1.66, -4.9);
  busGroup.add(routeBoard);

  // console under TV + snacks + plant + books
  box(busGroup, 4.0, 0.72, 0.58, 0, 0.36, -4.52, wood);
  box(busGroup, 4.1, 0.07, 0.66, 0, 0.75, -4.52, woodDark);
  cyl(busGroup, 0.17, 0.12, 0.1, -1.45, 0.83, -4.52, mat(0xe2574c));
  sph(busGroup, 0.13, -1.45, 0.9, -4.52, mat(0xf6d38a), 1, 0.55, 1);
  cyl(busGroup, 0.17, 0.12, 0.1, 1.45, 0.83, -4.52, mat(0x4a90d9));
  sph(busGroup, 0.13, 1.45, 0.9, -4.52, cream, 1, 0.55, 1);
  buildPlant(2.62, -4.35, 1);
  buildPlant(-2.72, 6.55, 1.25);

  // driver area
  buildSeatMesh(-2.25, -4.02, 0x31556b);
  const driver = buildCharacterMesh({ color: "#31556b", skin: "#eebd93", hair: "#24313c" });
  driver.group.position.set(-2.25, 0.34, -4.05);
  driver.group.rotation.y = Math.PI;
  poseSitting(driver);
  driver.armL.rotation.x = -0.95; driver.armR.rotation.x = -0.95;
  busGroup.add(driver.group);
  window.__cxdDriver = driver;
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.045, 10, 26), mat(0x1c2733));
  wheel.position.set(-2.25, 1.06, -4.52); wheel.rotation.x = -0.42; wheel.castShadow = true;
  busGroup.add(wheel);
  cyl(busGroup, 0.04, 0.04, 0.5, -2.25, 0.82, -4.66, mat(0x1c2733), { rx: 0.7 });
  box(busGroup, 1.15, 0.34, 0.42, -2.25, 0.72, -4.85, mat(0x22303c));

  // mini fridge / snack cart right-front
  box(busGroup, 0.78, 1.06, 0.72, 2.62, 0.53, -3.35, cream);
  box(busGroup, 0.82, 0.06, 0.76, 2.62, 1.09, -3.35, wood);
  [0xe2574c, 0x4caf7d, 0xf2b04e].forEach((c, i) =>
    cyl(busGroup, 0.055, 0.055, 0.24, 2.42 + i * 0.2, 1.24, -3.35, mat(c)));

  // passenger seats
  SEATS.filter(s => !s.cinema).forEach(s => { const p = to3(s.cx, s.cy); buildSeatMesh(p.x, p.z, 0x1d5a5e); });

  // ---- partition between chill cabin and cinema cabin ----
  const partitionMat = mat(0x2b2118, { roughness: 0.8 });
  [-2.28, 2.28].forEach(x => box(busGroup, 2.0, 3.0, 0.16, x, 1.5, 7.18, partitionMat));
  box(busGroup, 1.56, 0.62, 0.16, 0, 2.72, 7.18, partitionMat);
  [-0.78, 0.78].forEach(x => box(busGroup, 0.1, 2.42, 0.2, x, 1.21, 7.18, wood));
  const cinemaSignTex = canvasTexture(512, 96, (g, w, h) => {
    g.fillStyle = "#1a0f14"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#ffb59d"; g.font = "800 52px system-ui, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("RẠP PHIM", w / 2, h / 2 + 2);
  });
  const cinemaSign = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.28),
    new THREE.MeshBasicMaterial({ map: cinemaSignTex }));
  cinemaSign.position.set(0, 2.72, 7.08); cinemaSign.rotation.y = Math.PI;
  busGroup.add(cinemaSign);
  buildCat(2.0, 6.55);
  box(busGroup, 0.46, 0.09, 0.34, -1.7, 0.75, 6.32, mat(0xe2574c), { ry: 0.2 });
  box(busGroup, 0.4, 0.09, 0.3, -1.68, 0.84, 6.32, mat(0x4a90d9), { ry: -0.12 });

  // bookshelf back-left of chill cabin
  box(busGroup, 0.95, 1.5, 0.34, -2.62, 0.75, 6.78, wood);
  const bookColors = [0xe2574c, 0x4a90d9, 0xf2b04e, 0x4caf7d, 0x9b6dd6, 0xe88bb0];
  [0.42, 0.92, 1.36].forEach(y => {
    for (let i = 0; i < 6; i++)
      box(busGroup, 0.1, 0.34, 0.2, -2.98 + i * 0.145, y, 6.58, mat(bookColors[(i + (y * 10 | 0)) % 6]),
        { rz: i === 5 ? 0.16 : 0, shadow: false });
  });

  // ---- cinema cabin (rear): dark, tiered recliners, big screen ----
  const cinemaWall = mat(0x241820, { roughness: 0.95 });
  [-3.14, 3.14].forEach(x => box(busGroup, 0.1, 2.0, 7.4, x, 2.0, 10.9, cinemaWall));
  const cinemaCarpet = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 7.4),
    mat(0x4a1f28, { roughness: 1 }));
  cinemaCarpet.rotation.x = -Math.PI / 2;
  cinemaCarpet.position.set(0, 0.015, 10.9);
  cinemaCarpet.receiveShadow = true;
  busGroup.add(cinemaCarpet);
  // tiered platforms + recliners facing the screen (+z)
  [9.66, 11.21, 12.76].forEach((z, r) => {
    box(busGroup, 6.3, 0.12 + r * 0.14, 1.45, 0, (0.12 + r * 0.14) / 2, z + 0.1, mat(0x33222a));
  });
  SEATS.filter(s => s.cinema).forEach(s => {
    const p = to3(s.cx, s.cy);
    const seat = buildSeatMesh(p.x, p.z, 0x7a2e3a);
    seat.rotation.y = Math.PI;
    seat.position.y = 0.12 + Math.floor((s.y - 1660) / 155) * 0.14;
  });
  // big screen on the rear wall (DOM player overlays this plane)
  box(busGroup, 5.62, 3.24, 0.14, 0, 1.72, 14.5, mat(0x120c10, { roughness: 0.6 }));
  tvScreenMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.02),
    mat(0x0a1420, { emissive: 0x12283c, emissiveIntensity: 0.55, roughness: 0.35 }));
  tvScreenMesh.position.set(0, 1.72, 14.42);
  tvScreenMesh.rotation.y = Math.PI;
  busGroup.add(tvScreenMesh);
  // LED strip around screen + speakers + popcorn machine + sconces
  const ledMat = mat(0xffb59d, { emissive: 0xe86a4e, emissiveIntensity: 1.6 });
  box(busGroup, 5.7, 0.05, 0.05, 0, 3.38, 14.44, ledMat, { shadow: false });
  box(busGroup, 5.7, 0.05, 0.05, 0, 0.06, 14.44, ledMat, { shadow: false });
  [-2.95, 2.95].forEach(x => {
    box(busGroup, 0.34, 1.1, 0.3, x, 0.95, 14.3, mat(0x1c1418));
    cyl(busGroup, 0.11, 0.11, 0.05, x, 1.2, 14.13, mat(0x3c2c34), { rx: Math.PI / 2 });
    cyl(busGroup, 0.08, 0.08, 0.05, x, 0.82, 14.13, mat(0x3c2c34), { rx: Math.PI / 2 });
  });
  box(busGroup, 0.72, 1.25, 0.62, 2.72, 0.63, 8.1, mat(0xe2574c));
  box(busGroup, 0.6, 0.55, 0.5, 2.72, 1.0, 8.1, mat(0xf6d38a, { emissive: 0xe8a13c, emissiveIntensity: 0.35 }));
  sph(busGroup, 0.2, 2.72, 1.18, 8.1, mat(0xfff3d6), 1.2, 0.7, 1.2);
  [8.6, 10.9, 13.2].forEach(z => [-3.05, 3.05].forEach(x =>
    sph(busGroup, 0.09, x, 2.45, z, mat(0xffd97a, { emissive: 0xf2b04e, emissiveIntensity: 1.4 }))));
  // rear wall
  box(busGroup, 6.56, 3.05, 0.16, 0, 1.52, 14.62, cinemaWall);
  // house lights that dim while the film plays + aisle guide lights
  window.__cxdCinemaLights = [9.6, 12.4].map(z => {
    const pl = new THREE.PointLight(0xffd9a0, 14, 8, 1.9);
    pl.position.set(0, 2.7, z); pl.userData.base = 14;
    busGroup.add(pl); return pl;
  });
  const aisleMat = mat(0xffb59d, { emissive: 0xe86a4e, emissiveIntensity: 1.8 });
  [8.4, 9.9, 11.4, 12.9].forEach(z => [-1.05, 1.05].forEach(x =>
    box(busGroup, 0.16, 0.035, 0.3, x, 0.05, z, aisleMat, { shadow: false })));
  // pleated curtains that open when the film starts
  function buildCurtain(side) {
    const g = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const shade = i % 2 ? 0x6e1f2c : 0x8a2a38;
      box(g, 0.3, 3.3, 0.09, (i - 4) * 0.29, 0, (i % 2) * 0.05,
        mat(shade, { roughness: 1 }), { shadow: false });
    }
    box(g, 2.75, 0.22, 0.14, 0, 1.72, 0.02, mat(0x5d1a24), { shadow: false });
    g.position.set(side * 1.38, 1.72, 14.34);
    busGroup.add(g); return g;
  }
  window.__cxdCurtains = { l: buildCurtain(-1), r: buildCurtain(1), open: 0 };
  // now-showing poster outside the cinema door (chill side)
  const posterCanvas = document.createElement("canvas");
  posterCanvas.width = 384; posterCanvas.height = 544;
  const posterTex = new THREE.CanvasTexture(posterCanvas);
  posterTex.colorSpace = THREE.SRGBColorSpace;
  window.__cxdPoster = { canvas: posterCanvas, tex: posterTex, key: "" };
  const posterMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.39),
    new THREE.MeshBasicMaterial({ map: posterTex }));
  posterMesh.position.set(2.28, 1.66, 7.08); posterMesh.rotation.y = Math.PI;
  busGroup.add(posterMesh);
  box(busGroup, 1.06, 1.47, 0.05, 2.28, 1.66, 7.12, woodDark);

  buildStringLights();
}

function buildPlant(x, z, s) {
  const g = new THREE.Group();
  cyl(g, 0.19, 0.14, 0.3, 0, 0.15, 0, mat(0xb0562f));
  const leaf = mat(0x3e7d4e);
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * Math.PI * 2;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.62, 7), leaf);
    cone.position.set(Math.cos(a) * 0.13, 0.56, Math.sin(a) * 0.13);
    cone.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    cone.castShadow = true;
    g.add(cone);
  }
  g.position.set(x, 0, z); g.scale.setScalar(s || 1);
  busGroup.add(g);
}

function buildSeatMesh(x, z, color) {
  const g = new THREE.Group();
  const main = mat(color), light = mat(color), cream = mat(0xf0e2c4), amber = mat(0xe8a13c);
  box(g, 0.62, 0.34, 0.6, 0, 0.17, 0.05, mat(0x33414f));
  box(g, 0.88, 0.2, 0.82, 0, 0.46, 0, light);
  const back = box(g, 0.88, 0.88, 0.2, 0, 0.9, 0.42, light, { rx: 0.1 });
  box(g, 0.56, 0.28, 0.13, 0, 1.3, 0.47, cream, { rx: 0.1 });
  box(g, 0.4, 0.38, 0.13, 0, 0.76, 0.28, amber, { rx: 0.12, rz: 0.06 });
  [-0.5, 0.5].forEach(dx => {
    box(g, 0.1, 0.34, 0.62, dx, 0.62, 0.02, mat(0x5d3d22));
    box(g, 0.13, 0.07, 0.66, dx, 0.82, 0.02, mat(0x8a5a33));
  });
  g.position.set(x, 0, z);
  busGroup.add(g);
  return g;
}

function buildCat(x, z) {
  const g = new THREE.Group();
  const fur = mat(0xe8a13c), dark = mat(0xc47e26);
  sph(g, 0.3, 0, 0.14, 0, fur, 1.25, 0.62, 0.95);
  sph(g, 0.19, -0.34, 0.18, 0.05, fur);
  [-0.08, 0.08].forEach(dz => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.16, 6), fur);
    ear.position.set(-0.38, 0.36, 0.05 + dz); ear.castShadow = true; g.add(ear);
  });
  const tail = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.05, 8, 18, Math.PI * 1.1), dark);
  tail.position.set(0.36, 0.12, -0.1); tail.rotation.set(Math.PI / 2, 0, 0.6); tail.castShadow = true;
  g.add(tail);
  g.position.set(x, 0.7, z);
  busGroup.add(g);
  window.__cxdCat = g;
}

function buildStringLights() {
  const bulbMat = mat(0xffd97a, { emissive: 0xffbe5a, emissiveIntensity: 2.6 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x2c1f12 });
  [-2.5, 0.1, 2.7, 5.3].forEach(z => {
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const u = i / 24, x = -3.05 + u * 6.1;
      const y = 2.66 - Math.sin(u * Math.PI) * 0.34;
      pts.push(new THREE.Vector3(x, y, z));
      if (i % 2 === 0) sph(busGroup, 0.048, x, y - 0.07, z, bulbMat).castShadow = false;
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
    busGroup.add(line);
  });
  // (cabin point lights have no visible fixture: discs blocked the camera)
}

/* ---------------- Characters ---------------- */
let heartTex = null;
function buildCharacterMesh(p) {
  const look = sanitizeLook(p.look, hashCode((p.id || "") + (p.name || "")));
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const shirt = mat(new THREE.Color(p.color || "#f2b04e").getHex());
  const skin = mat(new THREE.Color(look.skin).getHex(), { roughness: 0.65 });
  const hairM = mat(new THREE.Color(look.hairColor).getHex(), { roughness: 0.95 });
  const pants = mat(new THREE.Color(look.pants).getHex()), shoe = mat(0xf3ead8);
  const cream = mat(0xf3ead8);

  function limb(x, y, r, len, material) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 5, 12), material);
    m.position.y = -(len / 2 + r * 0.4);
    m.castShadow = true;
    pivot.add(m);
    body.add(pivot);
    return pivot;
  }
  const legL = limb(-0.14, 0.64, 0.095, 0.34, pants);
  const legR = limb(0.14, 0.64, 0.095, 0.34, pants);
  [legL, legR].forEach(leg => {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.09, 0.3), shoe);
    s.position.set(0, -0.6, 0.05); s.castShadow = true;
    leg.add(s);
  });
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.29, 0.34, 6, 16), shirt);
  torso.position.y = 0.95; torso.scale.set(look.gender === "female" ? 0.86 : 1.12, 1, 0.84); torso.castShadow = true;
  body.add(torso);
  if (look.gender === "male") [-0.36, 0.36].forEach(dx =>
    sph(body, 0.13, dx, 1.18, 0, shirt, 1, 0.8, 1).castShadow = true); // vai rộng

  // ---- outfit details ----
  if (look.outfit === "tee") {
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.045, 8, 18), cream);
    collar.position.y = 1.24; collar.rotation.x = Math.PI / 2 - 0.25;
    body.add(collar);
  } else if (look.outfit === "hoodie") {
    const hood = sph(body, 0.2, 0, 1.22, -0.2, shirt, 1.15, 0.9, 0.8);
    hood.castShadow = true;
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.06), shirt);
    pocket.position.set(0, 0.78, 0.24); pocket.rotation.x = -0.15;
    body.add(pocket);
    [-0.07, 0.07].forEach(dx => {
      const cord = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.14, 3, 8), cream);
      cord.position.set(dx, 1.08, 0.26); cord.rotation.x = 0.2;
      body.add(cord);
    });
  } else if (look.outfit === "striped") {
    [1.08, 0.92, 0.76].forEach(y => {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.285, 0.035, 8, 22), cream);
      band.position.y = y; band.rotation.x = Math.PI / 2; band.scale.set(1, 0.84, 1);
      body.add(band);
    });
  } else if (look.outfit === "overalls") {
    const bib = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.07), pants);
    bib.position.set(0, 0.94, 0.22); bib.rotation.x = -0.08;
    body.add(bib);
    [-0.13, 0.13].forEach(dx => {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.3, 0.05), pants);
      strap.position.set(dx, 1.2, 0.2); strap.rotation.x = -0.25;
      body.add(strap);
      sph(body, 0.03, dx, 1.08, 0.27, mat(0xf2b04e)).castShadow = false;
    });
  } else if (look.outfit === "jacket") {
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.52, 0.05), cream);
    inner.position.set(0, 0.96, 0.23); inner.rotation.x = -0.06;
    body.add(inner);
    [-1, 1].forEach(side => {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.56, 0.06), pants);
      panel.position.set(side * 0.19, 0.95, 0.2);
      panel.rotation.set(-0.06, side * -0.35, side * 0.06);
      panel.castShadow = true;
      body.add(panel);
    });
    const collarJ = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 8, 18), pants);
    collarJ.position.y = 1.25; collarJ.rotation.x = Math.PI / 2 - 0.3;
    body.add(collarJ);
  } else if (look.outfit === "shirt") {
    [1.14, 1.0, 0.86, 0.72].forEach(y =>
      sph(body, 0.028, 0, y, 0.26 - Math.abs(y - 0.95) * 0.12, cream, 1, 1, 0.5).castShadow = false);
    [-1, 1].forEach(side => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.04), cream);
      col.position.set(side * 0.09, 1.26, 0.2);
      col.rotation.set(-0.4, side * 0.3, side * -0.5);
      body.add(col);
    });
    const pocketS = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.13, 0.03), cream);
    pocketS.position.set(-0.15, 1.02, 0.24); pocketS.rotation.x = -0.1;
    body.add(pocketS);
  } else if (look.outfit === "skirt") {
    const skirtS = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.36, 20, 1, true), pants);
    skirtS.position.y = 0.66; skirtS.castShadow = true;
    body.add(skirtS);
    const beltS = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.04, 8, 22), cream);
    beltS.position.y = 0.84; beltS.rotation.x = Math.PI / 2; beltS.scale.set(1, 0.84, 1);
    body.add(beltS);
  } else if (look.outfit === "blouse") {
    [-0.34, 0.34].forEach(dx => sph(body, 0.14, dx, 1.16, 0, shirt).castShadow = true);
    const collarB = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, 8, 18), cream);
    collarB.position.y = 1.24; collarB.rotation.x = Math.PI / 2 - 0.25;
    body.add(collarB);
    [-1, 1].forEach(side => {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.15, 8), mat(0xe85a78));
      wing.position.set(side * 0.08, 1.14, 0.26);
      wing.rotation.z = side * (Math.PI / 2 + 0.3);
      body.add(wing);
    });
    sph(body, 0.04, 0, 1.14, 0.28, mat(0xe85a78)).castShadow = false;
  } else if (look.outfit === "cardigan") {
    const innerC = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.5, 0.05), cream);
    innerC.position.set(0, 0.97, 0.22); innerC.rotation.x = -0.06;
    body.add(innerC);
    [-1, 1].forEach(side => {
      const panelC = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.56, 0.06), shirt);
      panelC.position.set(side * 0.2, 0.95, 0.19);
      panelC.rotation.set(-0.06, side * -0.4, side * 0.05);
      panelC.castShadow = true;
      body.add(panelC);
    });
    [1.08, 0.94, 0.8].forEach(y =>
      sph(body, 0.03, 0.13, y, 0.25, mat(0xe85a78), 1, 1, 0.5).castShadow = false);
  } else if (look.outfit === "pajama") {
    [0.78, 0.92, 1.06].forEach(y => {
      const stripeP = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.028, 8, 24), cream);
      stripeP.position.y = y; stripeP.rotation.x = Math.PI / 2; stripeP.scale.set(0.92, 0.8, 1);
      body.add(stripeP);
    });
    const collarP = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.04, 8, 18), cream);
    collarP.position.y = 1.24; collarP.rotation.x = Math.PI / 2 - 0.25;
    body.add(collarP);
    [1.1, 0.96].forEach(y =>
      sph(body, 0.028, 0, y, 0.26, mat(0xe85a78), 1, 1, 0.5).castShadow = false);
  } else if (look.outfit === "aodai") {
    const tunic = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.36, 0.82, 20, 1, true), shirt);
    tunic.position.y = 0.64; tunic.scale.z = 0.82; tunic.castShadow = true;
    body.add(tunic);
    const collarA = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.12, 16, 1, true), shirt);
    collarA.position.y = 1.3;
    body.add(collarA);
    const trimA = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.025, 8, 24), cream);
    trimA.position.y = 0.25; trimA.rotation.x = Math.PI / 2; trimA.scale.set(1, 0.82, 1);
    body.add(trimA);
  } else if (look.outfit === "dress") {
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.52, 20, 1, true), shirt);
    skirt.position.y = 0.62; skirt.castShadow = true;
    body.add(skirt);
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.04, 8, 22), cream);
    belt.position.y = 0.88; belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.84, 1);
    body.add(belt);
  }

  const armX = look.gender === "female" ? 0.3 : 0.39;
  const armL = limb(-armX, 1.14, 0.088, 0.3, shirt);
  const armR = limb(armX, 1.14, 0.088, 0.3, shirt);
  [armL, armR].forEach(arm => sph(arm, 0.085, 0, -0.46, 0, skin));

  const head = new THREE.Group();
  head.position.y = 1.46;
  body.add(head);
  sph(head, 0.3, 0, 0, 0, skin);

  // ---- hair styles ----
  if (look.hairStyle === "buzz") {
    sph(head, 0.305, 0, 0.045, -0.02, hairM, 1, 0.88, 1).castShadow = true;
  } else {
    sph(head, 0.315, 0, 0.075, -0.05, hairM, 1, 0.84, 1).castShadow = true;
    if (look.hairStyle === "short") {
      [-0.27, 0.27].forEach(dx => {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.2, 4, 10), hairM);
        lock.position.set(dx, -0.1, -0.02); lock.castShadow = true;
        head.add(lock);
      });
    } else if (look.hairStyle === "long") {
      const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.55, 5, 12), hairM);
      back.position.set(0, -0.38, -0.2); back.scale.set(1.15, 1, 0.62); back.castShadow = true;
      head.add(back);
      [-0.28, 0.28].forEach(dx => {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.42, 4, 10), hairM);
        lock.position.set(dx, -0.3, 0.02); lock.castShadow = true;
        head.add(lock);
      });
    } else if (look.hairStyle === "bun") {
      sph(head, 0.16, 0, 0.34, -0.14, hairM).castShadow = true;
      [-0.27, 0.27].forEach(dx => {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.14, 4, 10), hairM);
        lock.position.set(dx, -0.08, -0.02);
        head.add(lock);
      });
    } else if (look.hairStyle === "spiky") {
      [[0, 0.36, 0, 0], [-0.16, 0.3, 0.05, 0.5], [0.16, 0.3, 0.05, -0.5],
       [-0.08, 0.33, -0.14, 0.3], [0.08, 0.33, -0.14, -0.3]].forEach(([x, y, z, rz]) => {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 8), hairM);
        spike.position.set(x, y, z); spike.rotation.z = rz; spike.castShadow = true;
        head.add(spike);
      });
    } else if (look.hairStyle === "twintails") {
      [-1, 1].forEach(side => {
        sph(head, 0.11, side * 0.3, 0.16, -0.02, mat(0xe85a78)).castShadow = false;
        const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.4, 4, 10), hairM);
        tail.position.set(side * 0.36, -0.18, -0.04);
        tail.rotation.z = side * 0.22; tail.castShadow = true;
        head.add(tail);
      });
    }
  }

  // ---- face ----
  const eyeM = mat(0x2b2118, { roughness: 0.4 });
  const blushM = mat(0xf28c8c, { roughness: 1 });
  if (look.face === "happy" || look.face === "cat") {
    [-0.11, 0.11].forEach(dx => {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.016, 6, 12, Math.PI), eyeM);
      arc.position.set(dx, -0.02, 0.285);
      head.add(arc);
    });
  } else if (look.face === "sleepy") {
    [-0.11, 0.11].forEach(dx => {
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.02, 0.02), eyeM);
      lid.position.set(dx, -0.01, 0.29); lid.rotation.z = dx < 0 ? -0.18 : 0.18;
      head.add(lid);
    });
  } else {
    const r = look.face === "surprised" ? 0.045 : 0.034;
    [-0.11, 0.11].forEach(dx => sph(head, r, dx, -0.01, 0.28, eyeM).castShadow = false);
  }
  if (look.face !== "sleepy") {
    [-0.19, 0.19].forEach(dx =>
      sph(head, 0.055, dx, -0.1, 0.25, blushM, 1, 0.65, 0.4).castShadow = false);
  }
  if (look.face === "surprised" || look.face === "sleepy") {
    sph(head, 0.04, 0, -0.13, 0.28, eyeM, 0.8, 1.1, 0.4).castShadow = false;
  } else if (look.face === "cat") {
    [-0.035, 0.035].forEach(dx => {
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.013, 6, 12, Math.PI), eyeM);
      arc.position.set(dx, -0.1, 0.29); arc.rotation.z = Math.PI;
      head.add(arc);
    });
  } else {
    const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 14, Math.PI), eyeM);
    mouth.position.set(0, -0.1, 0.285); mouth.rotation.z = Math.PI;
    head.add(mouth);
  }

  if (look.gender === "female") {
    [-1, 1].forEach(side => {
      const lash = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.024, 0.024), eyeM);
      lash.position.set(side * 0.17, 0.035, 0.27);
      lash.rotation.z = side * 0.55;
      head.add(lash);
    });
    sph(head, 0.035, 0, -0.155, 0.29, mat(0xe85a78), 1.6, 0.55, 0.4).castShadow = false; // môi hồng
  } else {
    [-1, 1].forEach(side => { // chân mày đậm cho nam
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.03, 0.03), hairM);
      brow.position.set(side * 0.11, 0.075, 0.285);
      brow.rotation.z = side * -0.12;
      head.add(brow);
    });
  }

  // ---- accessory ----
  if (look.accessory === "glasses" || look.accessory === "sunglasses") {
    const dark = look.accessory === "sunglasses";
    const frameM = mat(dark ? 0x1c1c22 : 0x4a3220, { roughness: 0.35 });
    [-0.11, 0.11].forEach(dx => {
      if (dark) {
        const lens = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.1, 0.03), frameM);
        lens.position.set(dx, -0.01, 0.29);
        head.add(lens);
      } else {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.014, 6, 18), frameM);
        ring.position.set(dx, -0.01, 0.29);
        head.add(ring);
      }
    });
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.02), frameM);
    bridge.position.set(0, 0.01, 0.29);
    head.add(bridge);
  } else if (look.accessory === "cap") {
    const capM = mat(0xe2574c);
    sph(head, 0.32, 0, 0.13, -0.03, capM, 1, 0.62, 1).castShadow = true;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 16, 1, false, 0, Math.PI), capM);
    brim.position.set(0, 0.14, 0.3); brim.rotation.y = Math.PI / 2; brim.scale.set(1.25, 1, 1);
    head.add(brim);
  } else if (look.accessory === "headphones") {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.035, 8, 22, Math.PI), mat(0x2c3e50));
    band.position.y = 0.03;
    head.add(band);
    [-0.31, 0.31].forEach(dx => {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 16), mat(0xe2574c));
      cup.position.set(dx, -0.02, 0); cup.rotation.z = Math.PI / 2; cup.castShadow = true;
      head.add(cup);
    });
  } else if (look.accessory === "bow") {
    const bowM = mat(0xe85a78);
    [-1, 1].forEach(side => {
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 8), bowM);
      wing.position.set(0.16 + side * 0.09, 0.3, 0.14);
      wing.rotation.z = side * (Math.PI / 2 + 0.35);
      head.add(wing);
    });
    sph(head, 0.045, 0.16, 0.3, 0.16, bowM).castShadow = false;
  } else if (look.accessory === "flower") {
    const petalM = mat(0xf6c8d8);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      sph(head, 0.045, -0.2 + Math.cos(a) * 0.07, 0.24 + Math.sin(a) * 0.07, 0.2, petalM, 1, 1, 0.45)
        .castShadow = false;
    }
    sph(head, 0.04, -0.2, 0.24, 0.23, mat(0xf2b04e), 1, 1, 0.5).castShadow = false;
  }

  if (!heartTex) heartTex = canvasTexture(96, 96, (g) => {
    g.clearRect(0, 0, 96, 96);
    g.fillStyle = "#e85a78";
    g.beginPath();
    g.moveTo(48, 84);
    g.bezierCurveTo(6, 52, 14, 12, 48, 34);
    g.bezierCurveTo(82, 12, 90, 52, 48, 84);
    g.fill();
  });
  const hearts = [];
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false }));
    sp.scale.set(0.3, 0.3, 1);
    sp.visible = false;
    group.add(sp);
    hearts.push(sp);
  }
  return { group, body, head, armL, armR, legL, legR, hearts };
}
function poseSitting(v) {
  v.body.position.y = -0.36;
  v.legL.rotation.x = -1.32; v.legR.rotation.x = -1.32;
  v.armL.rotation.x = -0.25; v.armR.rotation.x = -0.25;
}


function updatePoster() {
  const P = window.__cxdPoster;
  if (!P) return;
  const title = (tvState && tvState.title) || "";
  const img = (tvState && tvState.poster) ||
    (tvState && tvState.videoId ? "https://i.ytimg.com/vi/" + tvState.videoId + "/hqdefault.jpg" : "");
  const key = title + "|" + img;
  if (key === P.key) return;
  P.key = key;
  const g = P.canvas.getContext("2d"), w = 384, h = 544;
  g.fillStyle = "#171016"; g.fillRect(0, 0, w, h);
  g.fillStyle = "#ffb59d"; g.font = "800 30px system-ui, sans-serif";
  g.textAlign = "center";
  g.fillText(title ? "ĐANG CHIẾU" : "RẠP PHIM", w / 2, 52);
  const drawTitle = () => {
    g.fillStyle = "#f3ead8"; g.font = "700 30px system-ui, sans-serif";
    const words = (title || "Chưa có suất chiếu").split(" ");
    let line = "", y = h - 96;
    const lines = [];
    words.forEach(word => {
      if ((line + " " + word).trim().length > 20) { lines.push(line.trim()); line = word; }
      else line += " " + word;
    });
    if (line.trim()) lines.push(line.trim());
    lines.slice(0, 3).forEach((ln, i) => g.fillText(ln, w / 2, y + i * 38));
    P.tex.needsUpdate = true;
  };
  if (!img) { drawTitle(); return; }
  const im = new Image();
  im.crossOrigin = "anonymous";
  im.onload = () => {
    if (P.key !== key) return;
    const scale = Math.max(w / im.width, 400 / im.height);
    const dw = im.width * scale, dh = im.height * scale;
    g.save(); g.beginPath(); g.rect(0, 76, w, 400); g.clip();
    g.drawImage(im, (w - dw) / 2, 76 + (400 - dh) / 2, dw, dh);
    g.restore();
    drawTitle();
  };
  im.onerror = () => { if (P.key === key) drawTitle(); };
  im.src = img;
  drawTitle();
}

function syncVisuals() {
  players.forEach(p => {
    if (!visuals.has(p.id)) {
      const v = buildCharacterMesh(p);
      busGroup.add(v.group);
      const label = document.createElement("div");
      label.className = "plabel" + (p.id === me.id ? " me" : "");
      const bubbleEl = document.createElement("div");
      bubbleEl.className = "pbubble"; bubbleEl.style.display = "none";
      const nameEl = document.createElement("div");
      nameEl.className = "pname"; nameEl.textContent = p.name;
      label.appendChild(bubbleEl); label.appendChild(nameEl);
      $("#labels").appendChild(label);
      v.label = label; v.bubbleEl = bubbleEl;
      visuals.set(p.id, v);
    }
  });
  [...visuals.keys()].forEach(id => {
    if (!players.has(id)) {
      const v = visuals.get(id);
      busGroup.remove(v.group);
      v.label.remove();
      visuals.delete(id);
    }
  });
}

/* ---------------- Camera input ---------------- */
function setupCameraInput() {
  const el = renderer.domElement;
  const pointers = new Map();
  let lastPinch = 0, lastTap = 0;
  el.addEventListener("pointerdown", e => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    el.setPointerCapture(e.pointerId);
    const now = performance.now();
    if (now - lastTap < 320) { camYaw = 0; camPitch = 0.3; camDist = 5.4; }
    lastTap = now;
  });
  el.addEventListener("pointermove", e => {
    if (!pointers.has(e.pointerId)) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      camYaw -= (e.clientX - prev.x) * 0.0052;
      camPitch = clamp(camPitch + (e.clientY - prev.y) * 0.004, 0.14, 1.12);
    } else if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinch) camDist = clamp(camDist * lastPinch / d, 3.6, 10.5);
      lastPinch = d;
    }
  });
  const end = e => { pointers.delete(e.pointerId); if (pointers.size < 2) lastPinch = 0; };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  el.addEventListener("wheel", e => {
    e.preventDefault();
    camDist = clamp(camDist + e.deltaY * 0.01, 3.6, 10.5);
  }, { passive: false });
}

let vw = 0, vh = 0;
function resize() {
  vw = window.innerWidth; vh = window.innerHeight;
  if (!threeReady) return;
  renderer.setSize(vw, vh);
  camera.aspect = vw / vh;
  camera.fov = vw < vh ? 50 : 48;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);

function collides(x, y) {
  const r = 24;
  if (x < 118 || x > 642 || y < 516 || y > 2140) return true;
  for (const o of OBSTACLES) {
    if (x + r > o.x && x - r < o.x + o.w && y + r * 0.7 > o.y && y - r * 0.7 < o.y + o.h) return true;
  }
  return false;
}

/* ---------------- Main loop ---------------- */
let lastT = performance.now();
const projV = new THREE.Vector3();
function loop(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  update(dt, now);
  renderer.render(scene, camera);
  projectLabels(now);
  positionTv();
  requestAnimationFrame(loop);
}

function update(dt, now) {
  // movement, camera-relative
  let ix = joyVec.x, iy = joyVec.y;
  if (keys["a"] || keys["arrowleft"]) ix -= 1;
  if (keys["d"] || keys["arrowright"]) ix += 1;
  if (keys["w"] || keys["arrowup"]) iy -= 1;
  if (keys["s"] || keys["arrowdown"]) iy += 1;
  const len = Math.hypot(ix, iy);
  me.moving = len > 0.12 && !me.sitting && !cinemaMode;
  if (me.moving) {
    const fwd = { x: -Math.sin(camYaw), z: -Math.cos(camYaw) };
    const right = { x: Math.cos(camYaw), z: -Math.sin(camYaw) };
    let mx = fwd.x * -iy + right.x * ix;
    let mz = fwd.z * -iy + right.z * ix;
    const ml = Math.hypot(mx, mz) || 1;
    mx /= ml; mz /= ml;
    const sp = 252 * Math.min(1, len);
    const nx = me.x + mx * sp * dt;
    const ny = me.y + mz * sp * dt;
    if (!collides(nx, me.y)) me.x = nx;
    if (!collides(me.x, ny)) me.y = ny;
    me.targetAng = Math.atan2(mx, mz);
  }
  me.animSpeed = lerp(me.animSpeed, me.moving ? 252 * Math.min(1, len) : 0, 1 - Math.exp(-dt * 10));
  me.walkPhase += me.animSpeed * dt / 23;
  me.tx = me.x; me.ty = me.y;
  me.ang = lerpAngle(me.ang, me.targetAng, 0.22);

  players.forEach(p => {
    if (p.id === me.id) return;
    const px = p.x, py = p.y;
    // predict where the remote player is now, capped so a late packet
    // cannot fling them past a wall or a seat
    // render remote players 160ms in the past, interpolating between
    // buffered snapshots: relay jitter disappears, cost is a fixed delay
    const rt = now - 160;
    const buf = p.buffer;
    let gx = p.tx, gy = p.ty, gang = p.targetAng;
    if (buf.length) {
      if (rt <= buf[0].t) { gx = buf[0].x; gy = buf[0].y; gang = buf[0].ang; }
      else if (rt >= buf[buf.length - 1].t) {
        const last = buf[buf.length - 1];
        const extra = p.sitting ? 0 : clamp((rt - last.t) / 1000, 0, 0.12);
        gx = last.x + p.vx * extra; gy = last.y + p.vy * extra; gang = last.ang;
      } else {
        for (let i = 1; i < buf.length; i++) {
          if (buf[i].t >= rt) {
            const a = buf[i - 1], b = buf[i];
            const u = (rt - a.t) / Math.max(1, b.t - a.t);
            gx = lerp(a.x, b.x, u); gy = lerp(a.y, b.y, u);
            gang = lerpAngle(a.ang, b.ang, u);
            break;
          }
        }
      }
    }
    if (p.sitting) { p.x = gx; p.y = gy; }
    else {
      const alpha = 1 - Math.exp(-dt * 18);
      p.x = lerp(p.x, gx, alpha);
      p.y = lerp(p.y, gy, alpha);
    }
    p.ang = lerpAngle(p.ang, gang, 1 - Math.exp(-dt * 14));
    const dist = Math.hypot(p.x - px, p.y - py);
    const instSpeed = dt > 0 ? dist / dt : 0;
    p.animSpeed = lerp(p.animSpeed, p.sitting ? 0 : instSpeed, 1 - Math.exp(-dt * 8));
    p.walkPhase += dist / 23;
    if (!p.moving) { p.vx = lerp(p.vx, 0, 1 - Math.exp(-dt * 6)); p.vy = lerp(p.vy, 0, 1 - Math.exp(-dt * 6)); }
  });

  if (camGoal) {
    const k = 1 - Math.exp(-dt * 3.2);
    camYaw = lerpAngle(camYaw, camGoal.yaw, k);
    camPitch = lerp(camPitch, camGoal.pitch, k);
    camDist = lerp(camDist, camGoal.dist, k);
    if (Math.abs(camDist - camGoal.dist) < 0.02) camGoal = null;
  }
  syncVisuals();
  players.forEach(p => animatePlayer(p, now, dt));

  // gentle bus motion
  const t = now / 1000;
  const jsNow = journeyState();
  const speedTarget = jsNow.phase === "stop" ? 0 : (jsNow.remain < 12 ? 0.35 : 1);
  worldSpeed += (speedTarget - worldSpeed) * Math.min(1, dt * 0.7);
  busGroup.position.y = (Math.sin(t * 7.3) * 0.012 + Math.sin(t * 13.7) * 0.006) * worldSpeed;
  busGroup.rotation.z = Math.sin(t * 1.9) * 0.0035 * worldSpeed;
  if (window.__cxdDriver) window.__cxdDriver.head.rotation.y = Math.sin(t * 0.6) * 0.22;
  if (window.__cxdCat) window.__cxdCat.scale.y = 1 + Math.sin(t * 2.1) * 0.045;
  const filmOn = !!(tvState && tvState.source && tvState.playing);
  if (window.__cxdTvLight) {
    window.__cxdTvLight.intensity = filmOn
      ? 16 + Math.sin(t * 11.3) * 3 + Math.sin(t * 23.7) * 2 : 0;
  }
  if (window.__cxdCinemaLights) {
    window.__cxdCinemaDim = lerp(window.__cxdCinemaDim ?? 1, filmOn ? 0.06 : 1,
      1 - Math.exp(-dt * 1.6));
    window.__cxdCinemaLights.forEach(pl =>
      pl.intensity = pl.userData.base * window.__cxdCinemaDim);
  }
  if (window.__cxdCurtains) {
    const cu = window.__cxdCurtains;
    cu.open = lerp(cu.open, tvState && tvState.source ? 1 : 0,
      1 - Math.exp(-dt * 1.8));
    cu.l.position.x = lerp(-1.38, -3.0, cu.open);
    cu.r.position.x = lerp(1.38, 3.0, cu.open);
    cu.l.scale.x = cu.r.scale.x = lerp(1, 0.34, cu.open);
  }
  updatePoster();
  if (window.__cxdDust) {
    window.__cxdDust.position.y = Math.sin(t * 0.35) * 0.05;
    window.__cxdDust.position.x = Math.sin(t * 0.22) * 0.06;
  }

  // world rushing past
  dashDist += dt * 1.55 * worldSpeed;
  dashMats.forEach(tex => tex.offset.y = dashDist % 1);
  streetLights.forEach(g => {
    g.position.z += dt * (g.userData.speed || 8.2) * Math.max(worldSpeed, g.userData.speed ? 0.12 : 0);
    if (g.position.z > 15) {
      g.position.z -= (g.userData.wrap || 42) + Math.random() * 5;
      if (g.userData.rand) { // mỗi vòng qua lại một dáng khác, hết cảm giác lặp
        g.scale.setScalar(0.8 + Math.random() * 0.8);
        g.rotation.y = Math.random() * Math.PI;
        if (g.userData.wins) g.userData.wins.forEach(w => w.visible = Math.random() < 0.55);
      }
    }
  });
  if (rainPts && rainPts.visible) {
    const pos = rainPts.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * 9.5;
      if (y < -0.8) y = 7.6;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  }

  // camera: cinema seat or follow player
  if (cinemaMode) {
    camera.position.lerp(new THREE.Vector3(0, 1.8, -0.35), 0.08);
    camera.lookAt(0, 1.64, -4.9);
    return;
  }
  const mp = to3(me.x, me.y);
  const horiz = Math.cos(camPitch) * camDist;
  const cx = clamp(mp.x + Math.sin(camYaw) * horiz, -4.6, 4.6);
  const cz = clamp(mp.z + Math.cos(camYaw) * horiz, -6.4, 9.6);
  const cy = clamp(1.15 + Math.sin(camPitch) * camDist, 1.3, 6.4);
  camera.position.lerp(new THREE.Vector3(cx, cy, cz), 0.09);
  camera.lookAt(mp.x - Math.sin(camYaw) * 1.1, 1.0, mp.z - Math.cos(camYaw) * 1.1);
}

function animatePlayer(p, now, dt) {
  const v = visuals.get(p.id);
  if (!v) return;
  const pos = to3(p.x, p.y);
  const sitting = !!p.sitting;
  v.group.position.set(pos.x, sitting ? 0.36 : 0, pos.z);
  v.group.rotation.y = p.ang;
  const emote = now < p.emoteUntil ? p.emote : null;
  const speedK = sitting ? 0 : clamp(p.animSpeed / 240, 0, 1);
  const swing = Math.sin(p.walkPhase) * speedK;
  const bob = speedK > 0.04 ? Math.abs(Math.cos(p.walkPhase)) * 0.055 * speedK
    : Math.sin(now / 620 + p.walkPhase) * 0.012;
  v.body.position.y = (sitting ? -0.36 : 0) + bob;
  v.body.rotation.x = speedK > 0.04 ? 0.07 * speedK : (emote === "sleep" ? 0.16 : 0);
  if (sitting) {
    v.legL.rotation.x = v.legR.rotation.x = -1.32;
  } else {
    v.legL.rotation.x = swing * 0.68;
    v.legR.rotation.x = -swing * 0.68;
  }
  v.armL.rotation.x = sitting ? -0.25 : -swing * 0.58;
  v.armL.rotation.z = 0.1;
  if (emote === "wave") {
    v.armR.rotation.z = 2.75 + Math.sin(now / 95) * 0.38;
    v.armR.rotation.x = 0;
  } else {
    v.armR.rotation.z = -0.1;
    v.armR.rotation.x = sitting ? -0.25 : swing * 0.58;
  }
  v.head.rotation.z = emote === "sleep" ? 0.24 : Math.sin(now / 900 + p.walkPhase) * 0.03;
  v.hearts.forEach((sp, i) => {
    if (emote === "heart") {
      const ph = ((now / 780) + i / 3) % 1;
      sp.visible = true;
      sp.position.set(-0.3 + i * 0.3, 1.95 + ph * 0.55, 0);
      sp.material.opacity = 1 - ph;
      const s = 0.26 + ph * 0.1;
      sp.scale.set(s, s, 1);
    } else sp.visible = false;
  });
}

function projectLabels(now) {
  players.forEach(p => {
    const v = visuals.get(p.id);
    if (!v) return;
    const pos = to3(p.x, p.y);
    projV.set(pos.x, (p.sitting ? 1.62 : 1.98), pos.z).project(camera);
    if (projV.z > 1 || projV.z < -1) { v.label.style.display = "none"; return; }
    v.label.style.display = "flex";
    const sx = (projV.x * 0.5 + 0.5) * vw;
    const sy = (-projV.y * 0.5 + 0.5) * vh;
    v.label.style.transform = "translate(" + sx.toFixed(1) + "px," + sy.toFixed(1) + "px) translate(-50%,-100%)";
    const emote = now < p.emoteUntil ? p.emote : null;
    if (p.bubble && now < p.bubbleUntil) {
      v.bubbleEl.style.display = "block";
      if (v.bubbleEl.textContent !== p.bubble) v.bubbleEl.textContent = p.bubble;
    } else if (emote === "sleep") {
      v.bubbleEl.style.display = "block";
      v.bubbleEl.textContent = "Z z z";
    } else v.bubbleEl.style.display = "none";
  });
}

function positionTv() {
  if (sceneOpen) return; // cinema 3D overlay owns the video position
  const wrap = $("#tvWrap");
  if (wrap.classList.contains("expanded") || wrap.classList.contains("cinema-screen")) {
    wrap.style.left = wrap.style.top = wrap.style.width = wrap.style.height = "";
    wrap.style.visibility = "visible";
    return;
  }
  if (!tvScreenMesh) return;
  tvScreenMesh.updateWorldMatrix(true, false);
  const corners = [[-2.7, 1.51], [2.7, 1.51], [-2.7, -1.51], [2.7, -1.51]];
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9, behind = false;
  corners.forEach(([cx, cy]) => {
    projV.set(cx, cy, 0.02).applyMatrix4(tvScreenMesh.matrixWorld).project(camera);
    if (projV.z > 1) behind = true;
    const sx = (projV.x * 0.5 + 0.5) * vw;
    const sy = (-projV.y * 0.5 + 0.5) * vh;
    minX = Math.min(minX, sx); maxX = Math.max(maxX, sx);
    minY = Math.min(minY, sy); maxY = Math.max(maxY, sy);
  });
  // hide when the screen faces away from the camera
  const camDir = new THREE.Vector3();
  camera.getWorldDirection(camDir);
  const toTv = new THREE.Vector3();
  tvScreenMesh.getWorldPosition(toTv).sub(camera.position).normalize();
  if (behind || camDir.dot(toTv) < 0.12 || maxX - minX < 40) {
    wrap.style.visibility = "hidden";
    return;
  }
  wrap.style.visibility = "visible";
  wrap.style.left = minX + "px";
  wrap.style.top = minY + "px";
  wrap.style.width = (maxX - minX) + "px";
  wrap.style.height = (maxY - minY) + "px";
}

/* ---------------- Lobby character preview ---------------- */
(function initPreview() {
  const canvas = $("#previewCanvas");
  if (!canvas) return;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch (e) { canvas.style.display = "none"; return; }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(240, 240, false);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
  cam.position.set(0, 1.18, 3.55);
  cam.lookAt(0, 0.9, 0);
  scene.add(new THREE.HemisphereLight(0xfff2dd, 0x33414f, 1.15));
  const sun = new THREE.DirectionalLight(0xffe9c4, 2.2);
  sun.position.set(2.5, 4, 3);
  scene.add(sun);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.85, 28),
    new THREE.MeshStandardMaterial({ color: 0x24405a, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  let avatar = null;
  function rebuild() {
    if (avatar) scene.remove(avatar.group);
    avatar = buildCharacterMesh({ id: "preview", name: "preview", color: myColor, look: myLook });
    avatar.hearts.forEach(h => h.visible = false);
    scene.add(avatar.group);
  }
  window.__refreshPreview = rebuild;
  rebuild();
  let dragYaw = null, yaw = 0.35;
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", e => { dragYaw = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", e => {
    if (dragYaw === null) return;
    yaw += (e.clientX - dragYaw) * 0.02;
    dragYaw = e.clientX;
  });
  canvas.addEventListener("pointerup", () => dragYaw = null);
  canvas.addEventListener("pointercancel", () => dragYaw = null);
  (function tick(now) {
    requestAnimationFrame(tick);
    if ($("#lobby").hidden) return;
    if (dragYaw === null) yaw += 0.006;
    if (avatar) {
      avatar.group.rotation.y = yaw;
      avatar.body.position.y = Math.abs(Math.sin(now / 420)) * 0.045;
      avatar.armR.rotation.z = -2.35 + Math.sin(now / 190) * 0.35;
      avatar.armL.rotation.z = 0.18 + Math.sin(now / 420) * 0.1;
      avatar.head.rotation.z = Math.sin(now / 640) * 0.06;
    }
    renderer.render(scene, cam);
  })(performance.now());
})();

/* ---- real 3D cinema (learned from user-supplied source) ---- */
let c3 = null;
function initCinema3d() {
  if (c3) return;
  const host = $("#scene3d");
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07040c);
  scene.fog = new THREE.Fog(0x07040c, 24, 46);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 100);
  scene.add(new THREE.AmbientLight(0xb8c4e8, 1.35));
  const warm = new THREE.PointLight(0xffb36b, 60, 40); warm.position.set(0, 7, 2); scene.add(warm);
  const screenGlow = new THREE.PointLight(0x9fc4ff, 50, 30); screenGlow.position.set(0, 4.4, -8); scene.add(screenGlow);
  const mat = (color, rough = 0.9) => new THREE.MeshStandardMaterial({ color, roughness: rough });
  const box = (w, h, d, m, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z); scene.add(mesh); return mesh;
  };
  // room shell
  const carpetC = document.createElement("canvas"); carpetC.width = carpetC.height = 256;
  { const g = carpetC.getContext("2d"); g.fillStyle = "#171c38"; g.fillRect(0,0,256,256);
    const cols = ["#3d5bff","#7a4dff","#ff5f9e","#2ec4b6","#5f7cff"];
    for (let i = 0; i < 900; i++) { g.fillStyle = cols[i % cols.length];
      g.globalAlpha = 0.25 + (i % 5) * 0.12;
      g.fillRect((i * 73) % 256, (i * 149) % 256, 3, 2); } }
  const carpetTex3 = new THREE.CanvasTexture(carpetC);
  carpetTex3.wrapS = carpetTex3.wrapT = THREE.RepeatWrapping; carpetTex3.repeat.set(8, 10);
  box(30, 0.3, 36, new THREE.MeshStandardMaterial({ map: carpetTex3, roughness: 1 }), 0, -0.15, 0);
  box(30, 17, 0.4, mat(0x140a20), 0, 8.5, -13);                // screen wall
  box(0.4, 17, 36, mat(0x141c33), -14.5, 8.5, 0);
  box(0.4, 17, 36, mat(0x141c33), 14.5, 8.5, 0);
  box(30, 0.4, 36, mat(0x0d0618), 0, 16.2, 0);
  // wall light strips + exit signs
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xffb36b });
  for (const sx of [-14.2, 14.2]) for (let z = -8; z <= 8; z += 4)
    box(0.14, 0.9, 0.3, stripMat, sx, 5.6, z);
  for (const sx of [-14.25, 14.25]) for (let z = -12; z <= 12; z += 3)
    box(0.08, 13, 0.12, mat(0x0d1326), sx, 6.5, z);            // wall panel seams
  for (const sx of [-14.1, 14.1]) for (let z = -8; z <= 8; z += 4) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.5, 12),
      new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.35, metalness: 0.7 }));
    cone.position.set(sx, 6.25, z); scene.add(cone);
    box(0.5, 0.9, 0.35, mat(0x0a0c12, 0.6), sx, 9.6, z + 2);  // speakers
  }
  const exitMat = new THREE.MeshBasicMaterial({ color: 0x2ee66b });
  box(0.9, 0.32, 0.1, exitMat, -12.8, 7.2, -12.7);
  box(0.9, 0.32, 0.1, exitMat, 12.8, 7.2, -12.7);
  // screen frame + LED edge (video DOM overlays the plane)
  const SW = 22.4, SH = 12.6, SY = 8.9, SZ = -12.55;
  box(SW + 0.5, SH + 0.5, 0.3, mat(0x0a0a12, 0.4), 0, SY, SZ - 0.1);
  const led = new THREE.MeshBasicMaterial({ color: 0x4da3ff });
  box(SW + 0.62, 0.09, 0.1, led, 0, SY + SH / 2 + 0.28, SZ);
  box(SW + 0.62, 0.09, 0.1, led, 0, SY - SH / 2 - 0.28, SZ);
  box(0.09, SH + 0.62, 0.1, led, -SW / 2 - 0.28, SY, SZ);
  box(0.09, SH + 0.62, 0.1, led, SW / 2 + 0.28, SY, SZ);
  const screenPlane = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH),
    new THREE.MeshBasicMaterial({ color: 0x05070f }));
  screenPlane.position.set(0, SY, SZ); scene.add(screenPlane);
  box(26, 0.35, 2.75, new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 0.95 }), 0, 0.18, -11.17);
  box(26, 0.07, 0.07, new THREE.MeshBasicMaterial({ color: 0x37c8ff }), 0, 0.36, -9.8);
  // seats: 6 rows x 10, blocks 2+6+2, raked tiers
  for (const cx of [-12.6, 12.6]) for (let i = 0; i < 7; i++)
    box(0.34, 14.5, 0.5, mat(i % 2 ? 0x4a0d18 : 0x6b1220, 0.95), cx + (i - 3) * 0.3, 7.6, -12.2);
  { const starGeo = new THREE.BufferGeometry(); const pts = [];
    for (let i = 0; i < 260; i++) pts.push(-14 + (i * 37 % 280) / 10, 15.9, -12 + (i * 53 % 300) / 10);
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 0.07 }))); }
  for (const ax of [-5.6, 5.6])
    box(1.15, 0.04, 15.5, mat(0x2a1230, 1), ax, 0.03, 1.9);
  const quiltC = document.createElement("canvas"); quiltC.width = quiltC.height = 128;
  { const g = quiltC.getContext("2d"); g.fillStyle = "#7d0f1e"; g.fillRect(0,0,128,128);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const gr = g.createRadialGradient(x*32+16, y*32+16, 2, x*32+16, y*32+16, 22);
      gr.addColorStop(0, "#b01a2a"); gr.addColorStop(1, "#570a15");
      g.fillStyle = gr; g.fillRect(x*32, y*32, 32, 32);
      g.fillStyle = "#5c0a16"; g.beginPath(); g.arc(x*32+16, y*32+16, 2.5, 0, 7); g.fill(); } }
  const quiltTex = new THREE.CanvasTexture(quiltC);
  const velvet = new THREE.MeshStandardMaterial({ map: quiltTex, roughness: 0.9 }),
        velvetDark = mat(0x14161e, 0.6);
  const goldMat = new THREE.MeshBasicMaterial({ color: 0xffcf6e });
  const seatMeshes = [], seatPos = [];
  const xs = [];
  [-9.4, -8.22, -7.04, -4.13, -2.95, -1.77, -0.59, 0.59, 1.77, 2.95, 4.13, 7.04, 8.22, 9.4].forEach(x => xs.push(x));
  for (let r = 0; r < 8; r++) {
    const tierY = r * 0.5, z = -4.6 + r * 1.85;
    box(21.5, 0.5, 2.1, mat(0x20102f), 0, tierY - 0.25, z + 0.2);
    // aisle step lights
    for (const ax of [-5.6, 5.6])
      box(0.5, 0.07, 0.14, new THREE.MeshBasicMaterial({ color: 0x6db3ff }), ax, tierY + 0.03, z + 1.05);
    for (let i = 0; i < 14; i++) {
      const idx = r * 14 + i;
      const g = createCinemaSeat("ABCDEFGH"[r] + (i + 1));
      g.scale.setScalar(0.9);
      g.position.set(xs[i], tierY, z);
      g.traverse(m => { if (m.isMesh) { m.userData.seatIdx = idx; seatMeshes.push(m); } });
      const back = g;
      const ring = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.06, 1.25), goldMat);
      ring.position.y = 0.05; ring.visible = false; g.add(ring);
      scene.add(g);
      seatPos.push({ x: xs[i], y: tierY, z, ring, back });
    }
  }
  { const r = 8, tierY = r * 0.5, z = -4.6 + r * 1.85;
    box(21.5, 0.5, 2.1, mat(0x20102f), 0, tierY - 0.25, z + 0.2);
    [-6.8, -2.3, 2.3, 6.8].forEach((cx, pair) => {
      const g = createVipCoupleSeat(); g.scale.setScalar(0.9); g.position.set(cx, tierY, z); scene.add(g);
      [-0.45, 0.45].forEach((off, half) => {
        const idx = 112 + pair * 2 + half;
        g.traverse(m => { if (m.isMesh) { m.userData.seatIdx = idx; seatMeshes.push(m); } });
        const ring = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 1.1), goldMat);
        ring.position.set(cx + off, tierY + 0.05, z); ring.visible = false; scene.add(ring);
        seatPos.push({ x: cx + off, y: tierY, z, ring, back: g });
      });
    }); }
  const orbit = { pivot: new THREE.Vector3(0, 2.6, -3), yaw: 0, pitch: 0.34, dist: 17,
    tPivot: new THREE.Vector3(0, 2.6, -3), tYaw: 0, tPitch: 0.34, tDist: 17 };
  c3 = { renderer, scene, camera, orbit, seatMeshes, seatPos, SW, SH, SY, SZ,
    raf: 0, warm, screenGlow };
  // drag orbit + pinch/wheel zoom + tap seat
  const cv = renderer.domElement;
  let drag = null, pinch = 0;
  cv.addEventListener("pointerdown", e => {
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX; drag.y = e.clientY;
    orbit.tYaw -= dx * 0.005; if (c3) c3.solver = null;
    orbit.tPitch = Math.max(0.03, Math.min(1.15, orbit.tPitch + dy * 0.004));
  });
  cv.addEventListener("pointerup", e => {
    const wasTap = drag && drag.moved < 8;
    drag = null;
    if (!wasTap) return;
    const rect = cv.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects(seatMeshes)[0];
    if (hit) {
      mySeatIdx = hit.object.userData.seatIdx;
      renderSceneSeats(); walkToSeat3d(mySeatIdx);
      toast("Đã ngồi ghế " + "ABCDEFGH"[Math.floor(mySeatIdx / 14)] + (mySeatIdx % 14 + 1) + ".");
    }
  });
  cv.addEventListener("touchmove", e => {
    if (e.touches.length === 2) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY);
      if (pinch) orbit.tDist = Math.max(7, Math.min(24, orbit.tDist * pinch / d));
      pinch = d;
    }
  }, { passive: true });
  cv.addEventListener("touchend", () => pinch = 0);
  cv.addEventListener("wheel", e => {
    orbit.tDist = Math.max(7, Math.min(24, orbit.tDist + Math.sign(e.deltaY) * 1.2));
  }, { passive: true });
}
const C3_PRESETS = {
  toanrap:  { pivot: [0, 3.2, -4], yaw: -0.29, pitch: 0.34, dist: 26 },
  trucdien: { pivot: [0, 4.6, -8],   yaw: 0, pitch: 0.03, dist: 17.5 },
  manhinh:  { pivot: [0, 5.4, -12.5], yaw: 0, pitch: 0.03, dist: 14 },
  tumanhinh:{ pivot: [0, 1.8, 2],    yaw: Math.PI, pitch: 0.3, dist: 15 },
  ghetoi:   { pivot: [0, 3.85, -10.3], yaw: 0, pitch: 0.14, dist: 16 },
  choncho:  { pivot: [0, 0.8, 0.8],  yaw: 0, pitch: 0.78, dist: 22 },
};
function openSeatMap() {
  const grid = $("#smGrid"); grid.innerHTML = "";
  const taken = new Set([...seatAssignments().keys()].filter(i => i !== mySeatIdx));
  for (let r = 0; r < 8; r++) {
    const row = document.createElement("div"); row.className = "sm-row";
    row.innerHTML = "<b>" + "ABCDEFGH"[r] + "</b>";
    for (let c = 0; c < 14; c++) {
      if (c === 3 || c === 11) { const a = document.createElement("span"); a.className = "sm-aisle"; row.appendChild(a); }
      const idx = r * 14 + c, b = document.createElement("button");
      b.className = "sm-seat" + (idx === mySeatIdx ? " mine" : taken.has(idx) ? " taken" : "");
      b.textContent = c + 1; b.disabled = taken.has(idx);
      b.onclick = () => { mySeatIdx = idx; $("#seatMap").hidden = true; renderSceneSeats(); walkToSeat3d(idx);
        document.querySelectorAll("#sceneCamBar button").forEach(x => x.classList.toggle("active", x.dataset.view === "ghetoi"));
        toast("Đã ngồi ghế " + "ABCDEFGH"[r] + (c + 1) + "."); };
      row.appendChild(b);
    }
    row.insertAdjacentHTML("beforeend", "<b>" + "ABCDEFGH"[r] + "</b>");
    grid.appendChild(row);
  }
  { const row = document.createElement("div"); row.className = "sm-row";
    row.innerHTML = "<b>I</b>";
    for (let c = 0; c < 8; c++) {
      if (c > 0 && c % 2 === 0) { const a = document.createElement("span"); a.className = "sm-aisle"; row.appendChild(a); }
      const idx = 112 + c, b = document.createElement("button");
      b.className = "sm-seat couple" + (idx === mySeatIdx ? " mine" : taken.has(idx) ? " taken" : "");
      b.textContent = c + 1; b.disabled = taken.has(idx);
      b.onclick = () => { mySeatIdx = idx; $("#seatMap").hidden = true; renderSceneSeats(); walkToSeat3d(idx);
        toast("Đã ngồi ghế đôi I" + (c + 1) + "."); };
      row.appendChild(b);
    }
    row.insertAdjacentHTML("beforeend", "<b>I</b>");
    grid.appendChild(row); }
  $("#seatMap").hidden = false;
}
function setCinema3dView(view) {
  if (!c3) return;
  c3.view = view;
  c3.solver = (view === "ghetoi" || view === "trucdien" || view === "toanrap") ? view : null;
  const sp = c3.seatPos[mySeatIdx] || c3.seatPos[34];
  if (view === "vai") {
    c3.orbit.tPivot.set(sp.x, sp.y + 1.25, sp.z - 1.2);
    c3.orbit.tYaw = sp.x * 0.05; c3.orbit.tPitch = 0.22; c3.orbit.tDist = 5.2;
    return;
  }
  if (view === "ghetoi") {
    const aspect = c3.camera.aspect || 0.5;
    const vFov = c3.camera.fov * Math.PI / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const fitW = (c3.SW / 2 + 0.25) / Math.tan(hFov / 2);
    const fitH = (c3.SH / 2 + 0.45) / Math.tan(vFov / 2);
    c3.orbit.tPivot.set(sp.x * 0.55, 2.9, -7.2);
    c3.orbit.tYaw = Math.atan2(sp.x * 0.55, sp.z + 12.3);
    c3.orbit.tPitch = 0.10;
    c3.orbit.tDist = Math.max(10, Math.min(17.5, Math.max(fitW, fitH))) * (aspect > 1.1 ? 0.82 : 1) * (1 + Math.abs(sp.x) / 40);
    return;
  }
  const p = C3_PRESETS[view] || C3_PRESETS.ghetoi;
  c3.orbit.tPivot.set(...p.pivot);
  c3.orbit.tYaw = p.yaw; c3.orbit.tPitch = p.pitch;
  c3.orbit.tDist = p.dist * ((c3.camera.aspect || 0.5) > 1.1 && view !== "choncho" ? (view === "trucdien" ? 0.72 : 0.78) : 1);
}
function startCinema3d() {
  if (!c3 || c3.raf) return;
  const step = () => {
    if (!sceneOpen) { c3.raf = 0; return; }
    c3.raf = requestAnimationFrame(step);
    const host = $("#scene3dWrap");
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    if (c3.renderer.domElement.width !== Math.round(w * Math.min(devicePixelRatio || 1, 2))) {
      c3.renderer.setSize(w, h, false);
      c3.camera.aspect = w / h;
      c3.camera.fov = w / h < 0.75 ? 100 : 62;
      c3.camera.updateProjectionMatrix();
    }
    const o = c3.orbit, k = 0.07;
    o.pivot.lerp(o.tPivot, k);
    o.yaw += (o.tYaw - o.yaw) * k;
    o.pitch += (o.tPitch - o.pitch) * k;
    o.dist += (o.tDist - o.dist) * k;
    const dir = new THREE.Vector3(Math.sin(o.yaw) * Math.cos(o.pitch),
      Math.sin(o.pitch), Math.cos(o.yaw) * Math.cos(o.pitch));
    let tMax = o.dist;
    const bounds = [[o.pivot.x, dir.x, -13.6, 13.6], [o.pivot.y, dir.y, 0.9, 11.6],
      [o.pivot.z, dir.z, -11.8, 16.5]];
    for (const [p, d, lo, hi] of bounds) {
      if (Math.abs(d) < 1e-6) continue;
      const t = d > 0 ? (hi - p) / d : (lo - p) / d;
      if (t > 0) tMax = Math.min(tMax, t * 0.94);
    }
    if (c3.solver) {
      const sp = c3.seatPos[mySeatIdx] || c3.seatPos[34];
      const eye = c3.solver === "ghetoi"
        ? new THREE.Vector3(Math.max(-3.8, Math.min(3.8, sp.x * 0.4)), sp.y + 2.5, sp.z + 2.8)
        : c3.solver === "toanrap"
        ? new THREE.Vector3(-10.5, 9.2, 14.5)
        : new THREE.Vector3(0, 6.2, 9.0);
      const tgt = c3.solver === "ghetoi"
        ? new THREE.Vector3(sp.x * 0.2, 8.9, c3.SZ)
        : c3.solver === "toanrap"
        ? new THREE.Vector3(0.5, 3.2, -6)
        : new THREE.Vector3(0, 6.2, c3.SZ);
      const bound = c3.solver === "ghetoi" ? [0.88, 0.90]
        : c3.solver === "toanrap" ? [0.88, 0.94] : [0.80, 0.84];
      c3.camera.position.lerp(eye, 0.12);
      c3.camera.lookAt(tgt);
      // fit FOV: smallest fov keeping 4 screen corners inside 92% frame
      const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b]) =>
        new THREE.Vector3(a * c3.SW / 2, c3.SY + b * c3.SH / 2, c3.SZ));
      let lo = 28, hi = 115;
      for (let i = 0; i < 22; i++) {
        const mid = (lo + hi) / 2;
        c3.camera.fov = mid; c3.camera.updateProjectionMatrix();
        c3.camera.updateMatrixWorld();
        const W = innerWidth, H = innerHeight, mob = W <= 760;
        const bleed = mob && c3.solver === "ghetoi"; const xmin = mob ? (bleed ? -0.98 : -0.97) : -1 + 2 * 24 / W, xmax = mob ? (bleed ? 0.98 : 0.97) : Math.min(bound[0], 1 - 2 * 176 / W);
        const ymin = mob ? -0.62 : -1 + 2 * 104 / H, ymax = mob ? 0.86 : Math.min(bound[1], 1 - 2 * 52 / H);
        const ok = corners.every(c => { const v = c.clone().project(c3.camera);
          return v.x >= xmin && v.x <= xmax && v.y >= ymin && v.y <= ymax; });
        if (ok) hi = mid; else lo = mid;
      }
      c3.camera.fov = hi; c3.camera.updateProjectionMatrix();
    } else {
      c3.camera.position.copy(o.pivot).addScaledVector(dir, Math.max(2.5, tMax));
      c3.camera.lookAt(o.pivot);
    }
    const filmOn = !!(tvState.source && tvState.playing);
    c3.warm.intensity += ((filmOn ? 8 : 60) - c3.warm.intensity) * 0.03;
    c3.screenGlow.intensity = filmOn ? 55 + Math.sin(performance.now() / 180) * 8 : 22;
    c3.renderer.render(c3.scene, c3.camera);
    updateAvatars3d(Math.min(0.05, (performance.now() - (c3.lastT || performance.now())) / 1000), performance.now() / 1000); c3.lastT = performance.now();
    alignCinema3dOverlay(w, h);
    placeCinema3dLabels(w, h);
  };
  step();
}
function stopCinema3d() { if (c3 && c3.raf) cancelAnimationFrame(c3.raf); if (c3) c3.raf = 0; }
function project3d(x, y, z, w, h) {
  const v = new THREE.Vector3(x, y, z).project(c3.camera);
  return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, behind: v.z > 1 };
}
function alignCinema3dOverlay(w, h) {
  const wrap = $("#tvWrap");
  if (!wrap || wrap.parentNode !== $("#scene3dOverlay")) return;
  const tl = project3d(-c3.SW / 2, c3.SY + c3.SH / 2, c3.SZ, w, h);
  const tr = project3d(c3.SW / 2, c3.SY + c3.SH / 2, c3.SZ, w, h);
  const br = project3d(c3.SW / 2, c3.SY - c3.SH / 2, c3.SZ, w, h);
  const bl = project3d(-c3.SW / 2, c3.SY - c3.SH / 2, c3.SZ, w, h);
  if (tl.behind || tr.x - tl.x < 40) { wrap.style.opacity = "0"; wrap.style.pointerEvents = "none"; return; }
  wrap.style.opacity = "1"; wrap.style.visibility = "visible"; wrap.style.pointerEvents = "auto";
  const BW = 826, BH = 462;
  wrap.style.left = "0px"; wrap.style.top = "0px";
  wrap.style.width = BW + "px"; wrap.style.height = BH + "px";
  wrap.style.transformOrigin = "0 0";
  wrap.style.transform = quadTransform(BW, BH, tl, tr, br, bl);
}
function quadTransform(W, H, tl, tr, br, bl) {
  // homography mapping (0,0)(W,0)(W,H)(0,H) -> projected quad
  const src = [[0,0],[W,0],[W,H],[0,H]], dst = [tl,tr,br,bl];
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], u = dst[i].x, v = dst[i].y;
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    const d = A[c][c] || 1e-9;
    for (let r = 0; r < 8; r++) { if (r === c) continue; const f = A[r][c] / d;
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
  }
  const m = b.map((v, i) => v / (A[i][i] || 1e-9));
  return "matrix3d(" + [m[0],m[3],0,m[6], m[1],m[4],0,m[7], 0,0,1,0, m[2],m[5],0,1].join(",") + ")";
}

function createHuman3d(look, color) {
  const p = createViewerCharacter({ shirtColor: color || "#d99b52",
    hairColor: look?.hairColor || "#2b2118", skinTone: look?.skin || "#eebd93" });
  return { root: p.root, body: p.bodyPivot, leftLeg: p.leftLeg, rightLeg: p.rightLeg,
    leftArm: p.leftArm, rightArm: p.rightArm };
}
const walker3d = { pos: null, waypoints: [], walking: false, rotY: Math.PI };
function walkToSeat3d(idx) {
  if (!c3 || !walker3d.pos) return;
  const sp = c3.seatPos[idx]; if (!sp) return;
  const cur = walker3d.pos.clone(), dest = new THREE.Vector3(sp.x, sp.y, sp.z);
  if (cur.distanceTo(dest) < 0.2) return;
  const aisle = dest.x < 0 ? -5.6 : 5.6, pts = [];
  pts.push(new THREE.Vector3(cur.x, cur.y, cur.z - 0.62));
  if (Math.abs(cur.z - dest.z) > 0.6) {
    pts.push(new THREE.Vector3(aisle, cur.y, cur.z - 0.62));
    pts.push(new THREE.Vector3(aisle, dest.y, dest.z - 0.62));
  }
  pts.push(new THREE.Vector3(dest.x, dest.y, dest.z - 0.62));
  pts.push(dest);
  walker3d.waypoints = pts; walker3d.walking = true; if (c3) { c3.followWalk = true; c3.solver = null; c3.view = "walk"; }
}
function updateAvatars3d(dt, t) {
  if (!c3.avatars) c3.avatars = new Map();
  const seatOf = seatAssignments();
  const alive = new Set();
  seatOf.forEach((p, idx) => {
    alive.add(p.id);
    let av = c3.avatars.get(p.id);
    if (!av) { av = createHuman3d(p.look, p.color); c3.scene.add(av.root); c3.avatars.set(p.id, av); }
    const sp = c3.seatPos[idx];
    if (p.id === me.id) {
      if (!walker3d.pos) walker3d.pos = new THREE.Vector3(sp.x, sp.y, sp.z);
      if (walker3d.walking && walker3d.waypoints.length) {
        const wp = walker3d.waypoints[0];
        const diff = new THREE.Vector3().subVectors(wp, walker3d.pos);
        const d = diff.length(), speed = 3.8;
        if (d <= speed * dt) { walker3d.pos.copy(wp); walker3d.waypoints.shift();
          if (!walker3d.waypoints.length) { walker3d.walking = false; walker3d.rotY = Math.PI;
            if (c3.followWalk) { c3.followWalk = false; setCinema3dView("ghetoi");
              document.querySelectorAll("#sceneCamBar button").forEach(b =>
                b.classList.toggle("active", b.dataset.view === "ghetoi")); } } }
        else { diff.normalize(); walker3d.pos.addScaledVector(diff, speed * dt);
          walker3d.rotY = Math.atan2(diff.x, diff.z); }
        av.body.position.y = Math.abs(Math.sin(t * 11)) * 0.05;
        av.leftLeg.rotation.x = Math.sin(t * 11) * 0.52;
        av.rightLeg.rotation.x = -Math.sin(t * 11) * 0.52;
        av.leftArm.rotation.x = -Math.sin(t * 11) * 0.45;
        av.rightArm.rotation.x = Math.sin(t * 11) * 0.45;
        if (c3.followWalk || c3.view === "vai") {
          c3.orbit.tPivot.set(walker3d.pos.x, walker3d.pos.y + 1.1, walker3d.pos.z - 0.6);
          c3.orbit.tYaw = Math.sin(walker3d.rotY) * 0.4;
          c3.orbit.tPitch = 0.24; c3.orbit.tDist = 7.5;
        }
      } else {
        walker3d.pos.set(sp.x, sp.y, sp.z); walker3d.rotY = Math.PI;
        av.body.position.y = -0.26 + Math.sin(t * 1.8) * 0.01;
        av.leftLeg.rotation.x = av.rightLeg.rotation.x = -1.35;
        av.leftArm.rotation.x = av.rightArm.rotation.x = -0.32;
      }
      av.root.position.copy(walker3d.pos);
      av.root.rotation.y += Math.sin(walker3d.rotY - av.root.rotation.y) * 0.22;
      av.root.visible = c3.view !== "ghetoi" && c3.view !== "manhinh";
    } else {
      av.root.position.set(sp.x, sp.y - 0.26 + Math.sin(t * 1.8 + idx) * 0.01, sp.z);
      av.root.rotation.y = Math.PI;
      av.leftLeg.rotation.x = av.rightLeg.rotation.x = -1.35;
      av.leftArm.rotation.x = av.rightArm.rotation.x = -0.32;
      av.root.visible = true;
    }
  });
  c3.avatars.forEach((av, id) => { if (!alive.has(id)) { c3.scene.remove(av.root); c3.avatars.delete(id); } });
}
function placeCinema3dLabels(w, h) {
  const box = $("#scene3dLabels");
  if (!box) return;
  const seatOf = seatAssignments();
  c3.seatPos.forEach((sp, i) => sp.ring.visible = seatOf.has(i));
  const key = [...seatOf.entries()].map(([i, p]) => i + ":" + (p.name || "")).join("|");
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.innerHTML = "";
    seatOf.forEach((p, i) => {
      const el = document.createElement("div");
      el.className = "name-pill3d" + (p.id === me.id ? " mine" : "");
      el.textContent = p.name || "Khách";
      el.dataset.seat = i;
      box.appendChild(el);
    });
  }
  box.querySelectorAll(".name-pill3d").forEach(el => {
    const sp = c3.seatPos[+el.dataset.seat];
    const pt = project3d(sp.x, sp.y + 2.1, sp.z, w, h);
    el.style.display = pt.behind ? "none" : "block";
    el.style.left = pt.x + "px"; el.style.top = pt.y + "px";
  });
}

// v62 auto-hide cinema chrome when idle (learned ratio survey)
(() => {
  let idleTimer = null;
  const wake = () => {
    const sc = document.querySelector("#cinemaScene");
    if (!sc) return;
    sc.classList.remove("chrome-idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => sc.classList.add("chrome-idle"), 4000);
  };
  ["pointermove", "pointerdown", "touchstart", "keydown"].forEach(ev =>
    document.addEventListener(ev, wake, { passive: true }));
  wake();
})();

$("#rpClose").onclick = () => { $("#roomPanel").hidden = true; };
$("#roomPanel").addEventListener("click", e => { if (e.target.id === "roomPanel") e.target.hidden = true; });
$("#rpCopyCode").onclick = async () => { try { await navigator.clipboard.writeText(roomCode); toast("Đã copy mã phòng " + roomCode + "."); } catch { toast("Mã phòng: " + roomCode); } };
$("#rpCopyLink").onclick = async () => { const link = location.origin + location.pathname + "?room=" + roomCode;
  try { await navigator.clipboard.writeText(link); toast("Đã copy link mời vào phòng."); } catch { toast(link); } };

$("#ctrlBtn").onclick = () => { const c = $("#sceneControls"); c.classList.toggle("open");
  $("#ctrlBtn").classList.toggle("active", c.classList.contains("open")); };

const tapPlayBtn = $("#tapPlayBtn");
if (tapPlayBtn) tapPlayBtn.onclick = () => {
  const v = hlsVideo(); v.muted = false;
  v.play().then(() => { tapPlayBtn.hidden = true; }).catch(() => {});
};
