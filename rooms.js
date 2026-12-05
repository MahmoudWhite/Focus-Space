/* Rooms: focus together with friends.
   Live chat · shared timer · who's focusing · shared music (each person can turn it on or off)
   Uses Firebase (Google sign-in + Firestore). Setup: see ROOMS-SETUP.md. */

const FB_VERSION = "10.12.2";
const CDN = `https://www.gstatic.com/firebasejs/${FB_VERSION}`;

await new Promise((res) => (window.FS?.timerState ? res() : addEventListener("fs-ready", res, { once: true })));
const FS = window.FS;
const { $, $$, toast, store } = FS;
const esc = FS.escapeHtml;
const icon = (n, c) => window.icon(n, c);

const cfg = window.FIREBASE_CONFIG || {};
const configured = !!(cfg.apiKey && cfg.projectId);

let fb = null;            // { auth, db, A (auth fns), F (firestore fns) }
let user = null;          // Firebase user
let authKnown = false;
let room = null;          // { code, ref, data }
let unsubs = [];
let heartbeat = null;
let tab = "chat";
let messages = [];
let members = [];
let pendingCode = null;
let lastProfile = "";
let lastBeat = 0;
let roomMusicUrl = null;  // music we started because of the room
let lastTimerSeq = null;
let publicRooms = null;
let browsing = false; // looking at the room list instead of being in a room
let follow = store.get("roomFollow", true);  // my timer follows the room
let listen = store.get("roomListen", true);  // play the room's music
let lastRead = store.get("roomLastRead", 0);

const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAIN = "COMMON"; // everyone lands here after signing in
const myName = () => (FS.settings.name || user?.displayName || "Friend").trim();
const firstName = (n) => (n || "").split(" ")[0];
const ms = (ts) => (ts?.toMillis ? ts.toMillis() : typeof ts === "number" ? ts : Date.now());
const panelOpen = () => $("#roomsPanel").classList.contains("open");
const body = () => $("#roomsBody");
const linkify = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
const timeOf = (t) => new Date(t).toLocaleTimeString([], FS.settings.h24 ? { hour: "2-digit", minute: "2-digit", hour12: false } : { hour: "numeric", minute: "2-digit" });
const avatar = (photo, name, cls = "") => photo
  ? `<img class="av ${cls}" src="${esc(photo)}" alt="" referrerpolicy="no-referrer" />`
  : `<span class="av ${cls}">${esc((name || "?")[0].toUpperCase())}</span>`;
function fail(err, what) {
  console.warn(what, err);
  const msg = String(err?.code || err?.message || err);
  if (/permission/i.test(msg)) toast("Permission denied. Check the Firestore rules (ROOMS-SETUP.md)");
  else if (/popup-closed|cancelled-popup/i.test(msg)) return;
  else if (/unauthorized-domain/i.test(msg)) toast("Add this website to Firebase → Authentication → Authorized domains");
  else toast(`${what}: ${msg.replace(/^.*\//, "")}`);
}

/* ---------------- Firebase ---------------- */
async function loadFirebase() {
  if (fb) return fb;
  const [app, A, F] = await Promise.all([
    import(`${CDN}/firebase-app.js`), import(`${CDN}/firebase-auth.js`), import(`${CDN}/firebase-firestore.js`),
  ]);
  const a = app.initializeApp(cfg);
  fb = { auth: A.getAuth(a), db: F.getFirestore(a), A, F };
  return fb;
}
async function init() {
  if (!configured) { render(); return; }
  try {
    await loadFirebase();
    fb.A.onAuthStateChanged(fb.auth, async (u) => {
      user = u; authKnown = true;
      if (u && !room && !browsing) {
        const code = pendingCode || store.get("roomCode", null) || MAIN;
        pendingCode = null;
        if (code === MAIN) await ensureMain();
        await join(code, { quiet: code !== MAIN || !!store.get("joinedMainBefore") });
        if (code === MAIN) store.set("joinedMainBefore", true);
      }
      render();
    });
  } catch (err) { fail(err, "Couldn't load Firebase"); render(); }
}
async function signIn() {
  try { await fb.A.signInWithPopup(fb.auth, new fb.A.GoogleAuthProvider()); }
  catch (err) { fail(err, "Sign-in failed"); }
}
async function signOut() { browsing = false; await leave({ silent: true }); await fb.A.signOut(fb.auth); }

/* ---------------- rooms ---------------- */
const roomRef = (code) => fb.F.doc(fb.db, "rooms", code);
const memberRef = (code, uid) => fb.F.doc(fb.db, "rooms", code, "members", uid);
const msgCol = (code) => fb.F.collection(fb.db, "rooms", code, "messages");

async function createRoom(name, isPublic) {
  const { F } = fb, s = FS.settings;
  let code;
  for (let i = 0; i < 5; i++) {
    code = Array.from({ length: 6 }, () => ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)]).join("");
    if (!(await F.getDoc(roomRef(code))).exists()) break;
  }
  try {
    await F.setDoc(roomRef(code), {
      name: name || `${firstName(myName())}'s room`, code, public: !!isPublic,
      ownerUid: user.uid, ownerName: myName(), createdAt: F.serverTimestamp(),
      durations: { focus: s.focus, short: s.short, long: s.long }, interval: s.interval, autoContinue: true,
      timer: { mode: "focus", running: false, endAt: 0, remaining: s.focus * 60, total: s.focus * 60, seq: 0, cycleDone: 0, by: myName(), action: "create" },
      music: { url: null, on: false, by: null },
    });
    await join(code);
  } catch (err) { fail(err, "Couldn't create room"); }
}

async function ensureMain() {
  const { F } = fb, s = FS.settings;
  try {
    if ((await F.getDoc(roomRef(MAIN))).exists()) return;
    await F.setDoc(roomRef(MAIN), {
      name: "Main room", code: MAIN, public: false, main: true,
      ownerUid: user.uid, ownerName: myName(), createdAt: F.serverTimestamp(),
      durations: { focus: s.focus, short: s.short, long: s.long }, interval: s.interval, autoContinue: true,
      timer: { mode: "focus", running: false, endAt: 0, remaining: s.focus * 60, total: s.focus * 60, seq: 0, cycleDone: 0, by: myName(), action: "create" },
      music: { url: null, on: false, by: null },
    });
  } catch (err) { fail(err, "Couldn't open the main room"); }
}

async function join(code, { quiet = false } = {}) {
  code = (code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  if (code.length !== 6) { if (!quiet) toast("Room codes have 6 characters"); return; }
  const { F } = fb;
  try {
    const snap = await F.getDoc(roomRef(code));
    if (!snap.exists()) { if (!quiet) toast("Room not found"); store.set("roomCode", null); return; }
    if (room) await leave({ silent: true });
    room = { code, ref: roomRef(code), data: snap.data() };
    store.set("roomCode", code);
    tab = "chat"; messages = []; members = []; lastTimerSeq = null;
    await F.setDoc(memberRef(code, user.uid), { uid: user.uid, name: myName(), photo: user.photoURL || "", joinedAt: F.serverTimestamp(), lastSeen: F.serverTimestamp(), ...profileData() });
    if (!quiet) F.addDoc(msgCol(code), { type: "system", uid: user.uid, text: `${firstName(myName())} joined`, at: F.serverTimestamp() }).catch(() => {});
    subscribe();
    startHeartbeat();
    render();
    if (!quiet) toast(`Joined “${room.data.name}”`);
  } catch (err) { room = null; fail(err, "Couldn't join"); render(); }
}

async function leave({ silent = false } = {}) {
  if (!room) return;
  const { F } = fb, code = room.code;
  unsubs.forEach((u) => u()); unsubs = [];
  clearInterval(heartbeat);
  if (roomMusicUrl && FS.currentMusic() === roomMusicUrl) FS.stopMusic();
  roomMusicUrl = null;
  room = null; store.set("roomCode", null);
  setBadge(0);
  try {
    await F.addDoc(msgCol(code), { type: "system", uid: user.uid, text: `${firstName(myName())} left`, at: F.serverTimestamp() });
    await F.deleteDoc(memberRef(code, user.uid));
  } catch {}
  if (!silent) { render(); toast("You left the room"); }
}

function subscribe() {
  const { F } = fb, code = room.code;
  unsubs.push(F.onSnapshot(room.ref, (snap) => {
    if (!snap.exists()) { toast("This room was closed"); leave({ silent: true }).then(render); return; }
    if (!room) return;
    room.data = snap.data();
    onRoomTimer(room.data.timer, snap.metadata.hasPendingWrites);
    onRoomMusic(room.data.music);
    renderRoomHeader(); if (tab === "room") renderRoomTab();
  }, (err) => fail(err, "Room")));
  unsubs.push(F.onSnapshot(F.collection(fb.db, "rooms", code, "members"), (snap) => {
    members = snap.docs.map((d) => d.data());
    renderRoomHeader(); if (tab === "people") renderPeople();
  }, (err) => fail(err, "Members")));
  unsubs.push(F.onSnapshot(F.query(msgCol(code), F.orderBy("at", "desc"), F.limit(80)), (snap) => {
    const firstLoad = !messages.length;
    messages = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })).reverse();
    if (tab === "chat") renderChat();
    const fresh = messages.filter((m) => m.type !== "system" && m.uid !== user.uid && ms(m.at) > lastRead);
    const reading = panelOpen() && tab === "chat" && !document.hidden;
    if (reading) markRead();
    else {
      setBadge(fresh.length);
      if (!firstLoad && fresh.length) {
        const m = fresh[fresh.length - 1];
        toast(`💬 ${firstName(m.name)}: ${m.text.slice(0, 60)}`);
      }
    }
  }, (err) => fail(err, "Chat")));
}

/* presence + status (what I'm doing) */
function profileData() {
  const p = FS.profile();
  return { status: p.status, mode: p.mode, task: p.task, tag: p.tag, tagColor: p.tagColor };
}
function startHeartbeat() {
  clearInterval(heartbeat);
  lastProfile = ""; lastBeat = 0;
  const beat = () => {
    if (!room || !user) return;
    const p = JSON.stringify({ ...profileData(), name: myName() });
    if (p === lastProfile && Date.now() - lastBeat < 30000) return;
    lastProfile = p; lastBeat = Date.now();
    fb.F.setDoc(memberRef(room.code, user.uid), { ...JSON.parse(p), photo: user.photoURL || "", uid: user.uid, lastSeen: fb.F.serverTimestamp() }, { merge: true }).catch(() => {});
  };
  beat();
  heartbeat = setInterval(beat, 4000);
}
addEventListener("pagehide", () => { if (room && user) fb.F.deleteDoc(memberRef(room.code, user.uid)).catch(() => {}); });

/* ---------------- shared timer ---------------- */
FS.inRoomTimer = () => !!(room && follow && room.data);
FS.onTimerAction = (action, st) => {
  if (!FS.inRoomTimer()) return;
  const t = room.data.timer || {};
  fb.F.updateDoc(room.ref, {
    timer: { ...t, mode: st.mode, running: st.running, endAt: st.endAt, remaining: st.remaining, total: st.total, seq: (t.seq || 0) + 1, by: myName(), action },
  }).catch((err) => fail(err, "Timer"));
};
FS.onTimerComplete = (mode, skipped) => {
  if (!room) return;
  const ref = room.ref, me = myName();
  fb.F.runTransaction(fb.db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const d = snap.data(), t = d.timer || {};
    if (t.mode !== mode) return; // someone already moved the room on
    if (!skipped && t.running && t.endAt > Date.now() + 4000) return; // not actually finished yet
    let cycle = t.cycleDone || 0, next;
    if (mode === "focus") { cycle += 1; next = cycle >= (d.interval || 4) ? "long" : "short"; }
    else { if (mode === "long") cycle = 0; next = "focus"; }
    const total = (d.durations?.[next] || 25) * 60;
    const run = d.autoContinue !== false;
    tx.update(ref, { timer: { mode: next, running: run, endAt: run ? Date.now() + total * 1000 : 0, remaining: total, total, seq: (t.seq || 0) + 1, cycleDone: cycle, by: me, action: skipped ? "skip" : "next" } });
  }).catch((err) => fail(err, "Timer"));
};
function onRoomTimer(t, mine) {
  if (!t) return;
  const changedBySomeoneElse = lastTimerSeq !== null && t.seq !== lastTimerSeq && t.by !== myName() && !mine;
  lastTimerSeq = t.seq;
  if (!follow) return;
  const L = FS.timerState();
  const differs = L.mode !== t.mode || L.running !== t.running || Math.abs(L.total - t.total) > 1 ||
    (t.running ? Math.abs(L.endAt - t.endAt) > 1500 : Math.abs(L.remaining - t.remaining) > 1.5);
  if (differs && !mine) FS.applyRemoteTimer(t);
  if (changedBySomeoneElse) {
    const who = firstName(t.by);
    const verb = { start: "started the timer", pause: "paused the timer", reset: "reset the timer", add: "added time",
      mode: `switched to ${FS.modeLabels[t.mode]}`, skip: `skipped to ${FS.modeLabels[t.mode]}` }[t.action];
    if (verb) toast(`⏱ ${who} ${verb}`);
  }
}

/* ---------------- shared music ---------------- */
function onRoomMusic(m) {
  const on = m?.on && m.url;
  if (!on) {
    if (roomMusicUrl && FS.currentMusic() === roomMusicUrl) FS.stopMusic();
    roomMusicUrl = null;
    return;
  }
  if (!listen || m.url === roomMusicUrl) return;
  roomMusicUrl = m.url;
  if (FS.currentMusic() !== m.url) {
    FS.loadMusic(m.url, true);
    if (m.byUid !== user?.uid) toast(`🎵 ${firstName(m.by)} is playing music for the room`);
  }
}
function shareMusic() {
  const url = FS.currentMusic();
  if (!url) { toast("Play something in Music first, then share it"); return; }
  roomMusicUrl = url;
  fb.F.updateDoc(room.ref, { music: { url, on: true, by: myName(), byUid: user.uid } }).then(() => toast("Shared with the room 🎵"), (e) => fail(e, "Music"));
}
function roomMusicOff() {
  fb.F.updateDoc(room.ref, { music: { ...(room.data.music || {}), on: false } }).catch((e) => fail(e, "Music"));
}

/* ---------------- chat ---------------- */
function sendMessage(text) {
  text = text.trim().slice(0, 500);
  if (!text || !room) return;
  fb.F.addDoc(msgCol(room.code), { type: "msg", uid: user.uid, name: myName(), photo: user.photoURL || "", text, at: fb.F.serverTimestamp() })
    .catch((e) => fail(e, "Message not sent"));
}
function markRead() {
  const last = messages[messages.length - 1];
  if (last) { lastRead = Math.max(lastRead, ms(last.at)); store.set("roomLastRead", lastRead); }
  setBadge(0);
}
function setBadge(n) {
  const b = $("#roomBadge");
  b.textContent = n > 9 ? "9+" : n;
  b.classList.toggle("hidden", !n);
}

/* ---------------- UI ---------------- */
function render() {
  const el = body();
  $("#roomsTitle").textContent = room ? room.data.name : "Rooms";
  if (!configured) {
    $("#roomsSub").textContent = "Focus together with friends";
    el.innerHTML = `<div class="room-empty">
      <div class="big-ic">${icon("users")}</div>
      <h4>Rooms need a quick one-time setup</h4>
      <p class="muted">Rooms use a free Firebase project for sign-in, chat and the shared timer.
      Follow <b>ROOMS-SETUP.md</b> in your project (about 10 minutes), paste your config into <code>firebase-config.js</code>, and upload it.</p>
      <ul class="muted small feature-list"><li>💬 Live chat</li><li>⏱ Shared timer: focus and take breaks together</li><li>👀 See who's focusing and on what</li><li>🎵 Shared music you can switch on or off</li></ul>
    </div>`;
    return;
  }
  if (!authKnown) { el.innerHTML = `<p class="muted">Connecting…</p>`; return; }
  if (!user) {
    $("#roomsSub").textContent = "Focus together with friends";
    el.innerHTML = `<div class="room-empty">
      <div class="big-ic">${icon("users")}</div>
      <h4>Focus together</h4>
      <p class="muted">Sign in and you're in. Chat, see who's focusing and share a timer and music with your friends.</p>
      <button class="btn primary google-btn" id="rSignIn"><span class="g">G</span> Sign in with Google</button>
    </div>`;
    $("#rSignIn").onclick = signIn;
    return;
  }
  if (!room) return renderLobby();
  renderRoom();
}

function renderLobby() {
  $("#roomsSub").textContent = "Create a room or join one";
  body().innerHTML = `
    <div class="me-row">${avatar(user.photoURL, myName())}<div><b>${esc(myName())}</b><small class="muted">${esc(user.email || "")}</small></div>
      <button class="link-btn" id="rSignOut">${icon("signout")} Sign out</button></div>
    <button class="btn primary" id="rMain">${icon("chat")} Back to the main room</button>
    <div class="room-card">
      <h5>Create your own room</h5>
      <input id="rName" type="text" maxlength="40" placeholder="${esc(firstName(myName()))}'s room" />
      <div class="vis-toggle" id="rVis">
        <button class="active" data-pub="0">${icon("lock")}<span><b>Private</b><small>Invite link or code</small></span></button>
        <button data-pub="1">${icon("globe")}<span><b>Public</b><small>Listed for everyone</small></span></button>
      </div>
      <button class="btn primary small" id="rCreate">Create room</button>
    </div>
    <div class="room-card">
      <h5>Join with a code</h5>
      <form class="row" id="rJoinForm"><input id="rCode" type="text" maxlength="7" placeholder="ABC123" autocomplete="off" class="code-input" /><button class="btn primary small">Join</button></form>
    </div>
    <div class="room-card">
      <div class="row space"><h5>Public rooms</h5><button class="link-btn" id="rRefresh">Refresh</button></div>
      <div id="rPublic" class="public-list"><p class="muted small">Loading…</p></div>
    </div>`;
  let pub = false;
  $("#rVis").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; pub = b.dataset.pub === "1"; $$("#rVis button").forEach((x) => x.classList.toggle("active", x === b)); };
  $("#rCreate").onclick = () => createRoom($("#rName").value.trim(), pub);
  $("#rJoinForm").onsubmit = (e) => { e.preventDefault(); join($("#rCode").value); };
  $("#rSignOut").onclick = signOut;
  $("#rMain").onclick = async () => { browsing = false; await ensureMain(); join(MAIN, { quiet: true }); };
  $("#rRefresh").onclick = loadPublic;
  loadPublic();
}
async function loadPublic() {
  const box = $("#rPublic"); if (!box) return;
  try {
    const { F } = fb;
    const snap = await F.getDocs(F.query(F.collection(fb.db, "rooms"), F.where("public", "==", true), F.limit(30)));
    publicRooms = snap.docs.map((d) => d.data()).sort((a, b) => ms(b.createdAt) - ms(a.createdAt));
    box.innerHTML = publicRooms.length ? publicRooms.map((r) => `
      <div class="pub-room"><div><b>${esc(r.name)}</b><small class="muted">by ${esc(firstName(r.ownerName))} · ${r.timer?.running ? (r.timer.mode === "focus" ? "focusing now" : "on a break") : "waiting"}</small></div>
      <button class="btn ghost small" data-code="${r.code}">Join</button></div>`).join("")
      : `<p class="muted small">No public rooms right now. Create one!</p>`;
    box.onclick = (e) => { const b = e.target.closest("[data-code]"); if (b) join(b.dataset.code); };
  } catch (err) { box.innerHTML = `<p class="muted small">Couldn't load public rooms.</p>`; console.warn(err); }
}

function renderRoom() {
  const isMain = room.code === MAIN;
  body().innerHTML = `
    <div class="invite-bar">
      <div>${isMain ? `<small class="muted">Signed in as</small><b class="room-main">${avatar(user.photoURL, myName(), "sm")} ${esc(firstName(myName()))}</b>`
        : `<small class="muted">Room code</small><b class="room-code">${room.code}</b>`}</div>
      <button class="btn ghost small" id="rCopy">${icon("copy")} Invite</button>
      <button class="btn ghost small" id="rSwitch" title="Other rooms">${icon("users")} Rooms</button>
    </div>
    <div class="seg tabs" id="rTabs"><span class="seg-thumb"></span>
      <button data-t="chat" class="${tab === "chat" ? "active" : ""}">Chat</button>
      <button data-t="people" class="${tab === "people" ? "active" : ""}">People <span id="rOnline"></span></button>
      <button data-t="room" class="${tab === "room" ? "active" : ""}">Timer & music</button>
    </div>
    <div id="rPane" class="r-pane"></div>`;
  $("#rCopy").onclick = () => {
    const link = room.code === MAIN ? `${location.origin}${location.pathname}?room=${MAIN}` : `${location.origin}${location.pathname}?room=${room.code}`;
    navigator.clipboard?.writeText(link).then(() => toast("Invite link copied"), () => toast(link));
  };
  $("#rSwitch").onclick = async () => { browsing = true; await leave({ silent: true }); render(); };
  $("#rTabs").onclick = (e) => { const b = e.target.closest("button[data-t]"); if (b) { tab = b.dataset.t; renderRoom(); } };
  setTimeout(() => placeThumb($("#rTabs")), 0);
  renderRoomHeader();
  if (tab === "chat") {
    $("#rPane").innerHTML = `<div class="chat-list" id="chatList"></div>
      <form class="chat-form" id="chatForm"><input id="chatInput" type="text" maxlength="500" placeholder="Message ${esc(room.data.name)}…" autocomplete="off" /><button class="round sm" aria-label="Send">${icon("send")}</button></form>`;
    $("#chatForm").onsubmit = (e) => { e.preventDefault(); sendMessage($("#chatInput").value); $("#chatInput").value = ""; };
    renderChat(true);
  } else if (tab === "people") renderPeople();
  else renderRoomTab();
}
function placeThumb(seg) {
  const a = seg && $("button.active", seg), th = seg && $(".seg-thumb", seg);
  if (!a || !th) return;
  th.style.width = a.offsetWidth + "px"; th.style.transform = `translateX(${a.offsetLeft - 4}px)`;
}
const isOnline = (m) => Date.now() - ms(m.lastSeen) < 90000;
function renderRoomHeader() {
  if (!room) return;
  const online = members.filter(isOnline).length;
  $("#roomsTitle").textContent = room.data.name;
  const t = room.data.timer || {};
  const state = t.running ? (t.mode === "focus" ? "focusing" : "on a break") : "paused";
  $("#roomsSub").innerHTML = `${room.data.public ? "Public" : "Private"} room · ${online} online · ${state}`;
  const o = $("#rOnline"); if (o) o.textContent = online ? `(${online})` : "";
}

function renderChat(force) {
  const list = $("#chatList"); if (!list) return;
  const nearBottom = force || list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  let lastUid = null, lastT = 0;
  list.innerHTML = messages.length ? messages.map((m) => {
    if (m.type === "system") { lastUid = null; return `<div class="msg-sys">${esc(m.text)}</div>`; }
    const t = ms(m.at), mine = m.uid === user.uid;
    const grouped = m.uid === lastUid && t - lastT < 5 * 60000;
    lastUid = m.uid; lastT = t;
    return `<div class="msg ${mine ? "me" : ""} ${grouped ? "grouped" : ""}">
      ${mine || grouped ? "" : avatar(m.photo, m.name)}
      <div class="bubble-wrap">${grouped || mine ? "" : `<small class="who">${esc(firstName(m.name))}</small>`}
        <div class="bubble" title="${timeOf(t)}">${linkify(m.text)}</div></div></div>`;
  }).join("") : `<div class="msg-sys">Say hi 👋 Messages are only visible to people in this room.</div>`;
  if (nearBottom) list.scrollTop = list.scrollHeight;
  if (panelOpen() && tab === "chat") markRead();
}

function renderPeople() {
  const pane = $("#rPane"); if (!pane || tab !== "people") return;
  const order = { focus: 0, break: 1, paused: 2, idle: 3 };
  const list = [...members].sort((a, b) => (b.uid === user.uid) - (a.uid === user.uid) || isOnline(b) - isOnline(a) || order[a.status] - order[b.status]);
  const label = { focus: "Focusing", break: "On a break", paused: "Paused", idle: "Idle" };
  pane.innerHTML = `<div class="people">${list.map((m) => `
    <div class="person ${isOnline(m) ? "" : "away"}">
      ${avatar(m.photo, m.name)}<span class="dot-online"></span>
      <div class="p-main"><b>${esc(m.name)}${m.uid === user.uid ? " (you)" : ""}${m.uid === room.data.ownerUid ? ` <i class="host">Host</i>` : ""}</b>
        <small>${m.task ? esc(m.task) : isOnline(m) ? "No task set" : "Away"}</small>
        ${m.tag ? `<span class="tag-chip" style="--tag:${esc(m.tagColor || "#fff")}">${esc(m.tag)}</span>` : ""}</div>
      <span class="status s-${m.status}">${isOnline(m) ? label[m.status] || "" : "Away"}</span>
    </div>`).join("")}</div>`;
}

function renderRoomTab() {
  const pane = $("#rPane"); if (!pane || tab !== "room") return;
  const d = room.data, t = d.timer || {}, mu = d.music || {};
  const dots = Array.from({ length: d.interval || 4 }, (_, i) => `<i class="${i < (t.cycleDone || 0) ? "done" : ""}"></i>`).join("");
  pane.innerHTML = `
    <div class="room-card">
      <div class="row space"><h5>${icon("focus")} Shared timer</h5><span class="status s-${t.running ? (t.mode === "focus" ? "focus" : "break") : "paused"}">${FS.modeLabels[t.mode]} · ${t.running ? "running" : "paused"}</span></div>
      <div class="session-dots small-dots">${dots}<span>${t.cycleDone || 0}/${d.interval || 4}</span></div>
      <p class="muted small">Start, pause, skip or change the mode in Focus view: everyone in the room follows. Last change by ${esc(firstName(t.by) || "someone")}.</p>
      <label class="check"><input type="checkbox" id="rFollow" ${follow ? "checked" : ""} /> My timer follows the room</label>
      <label class="check"><input type="checkbox" id="rAuto" ${d.autoContinue !== false ? "checked" : ""} /> Continue automatically after each session</label>
      <div class="grid3">
        <label class="field">Focus <input type="number" min="1" max="180" data-dur="focus" value="${d.durations?.focus || 25}" /></label>
        <label class="field">Short <input type="number" min="1" max="60" data-dur="short" value="${d.durations?.short || 5}" /></label>
        <label class="field">Long <input type="number" min="1" max="90" data-dur="long" value="${d.durations?.long || 15}" /></label>
      </div>
      <button class="btn ghost small" id="rGoFocus">Open the timer</button>
    </div>
    <div class="room-card">
      <div class="row space"><h5>${icon("music")} Room music</h5><span class="status ${mu.on && mu.url ? "s-focus" : "s-idle"}">${mu.on && mu.url ? "On" : "Off"}</span></div>
      <p class="muted small">${mu.on && mu.url ? `Shared by ${esc(firstName(mu.by))}` : "Nobody is sharing music right now."}</p>
      <label class="check"><input type="checkbox" id="rListen" ${listen ? "checked" : ""} /> Play the room's music for me</label>
      <div class="row">
        <button class="btn primary small" id="rShare">${icon("headphones")} Share what I'm playing</button>
        ${mu.on && mu.url ? `<button class="btn ghost small" id="rMusicOff">Turn off for everyone</button>` : ""}
      </div>
    </div>`;
  $("#rFollow").onchange = (e) => {
    follow = e.target.checked; store.set("roomFollow", follow);
    if (follow && room.data.timer) FS.applyRemoteTimer(room.data.timer);
    toast(follow ? "Following the room timer" : "Your timer is now independent");
  };
  $("#rAuto").onchange = (e) => fb.F.updateDoc(room.ref, { autoContinue: e.target.checked }).catch((er) => fail(er, "Settings"));
  $$("[data-dur]", pane).forEach((inp) => inp.onchange = () => {
    const v = Math.max(1, Math.min(+inp.max, Math.round(+inp.value) || 1));
    fb.F.updateDoc(room.ref, { [`durations.${inp.dataset.dur}`]: v }).catch((er) => fail(er, "Settings"));
  });
  $("#rGoFocus").onclick = () => { FS.closePanels(); FS.setView("focus"); };
  $("#rListen").onchange = (e) => {
    listen = e.target.checked; store.set("roomListen", listen);
    if (!listen) { if (roomMusicUrl && FS.currentMusic() === roomMusicUrl) FS.stopMusic(); roomMusicUrl = null; }
    else { roomMusicUrl = null; onRoomMusic(room.data.music); }
  };
  $("#rShare").onclick = shareMusic;
  const off = $("#rMusicOff"); if (off) off.onclick = roomMusicOff;
}

/* re-render when the panel opens; mark chat as read */
new MutationObserver(() => {
  if (panelOpen()) { render(); if (room && tab === "chat") markRead(); }
}).observe($("#roomsPanel"), { attributes: true, attributeFilter: ["class"] });
document.addEventListener("visibilitychange", () => { if (!document.hidden && panelOpen() && room && tab === "chat") markRead(); });

/* invite links: ?room=CODE */
const inviteCode = new URLSearchParams(location.search).get("room");
if (inviteCode) {
  pendingCode = inviteCode;
  history.replaceState(null, "", location.pathname);
  setTimeout(() => FS.openPanel("roomsPanel"), 600);
}
init();
