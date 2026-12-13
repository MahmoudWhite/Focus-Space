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
let messages = [];          // the chat on screen (room chat, or a private chat)
let roomMsgs = [];          // the room's messages (kept even while a private chat is open)
let chatCtx = null;         // null = room chat; { pair, uid } = private chat with a friend
let dmMessages = [], dmSubs = [];
let dmOtherRead = 0;        // when the friend last looked at the private chat
// has someone else seen my message? private chat: the friend opened it after it was sent. room: anyone else read past it.
function seenByOthers(m) {
  const t = ms(m.at); if (!t || m.pending) return false;
  if (chatCtx) return dmOtherRead >= t;
  return members.some((x) => x.uid !== user?.uid && ms(x.readAt) >= t);
}
const typingSeen = new Map();   // uid → { name, t } of people typing (t = when we last heard)
let lastTypingWrite = 0;
const chatNodes = new Map();    // message id → { el, sig } so the list updates without redrawing
let chatNodesList = null;
let replyTo = null;               // { id, name, text } – the message you're answering (always the thread's first message)
let threadId = null;              // the thread that's open, if any
const videoUrls = new Map();    // message id → object URL of an assembled video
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
      renderSignins(); watchFriends();
      if (u) ensureProfile().then(() => { const pf = store.get("pendingFriend", null); if (pf) { store.set("pendingFriend", null); addFriend(pf); } });
      if (u && !room && !browsing) {
        let code = pendingCode || store.get("roomCode", null);
        pendingCode = null;
        if (!code) {
          // first time here: you get a room of your own (not the shared main room). Re-use it on other devices.
          code = await findMyRoom();
          if (!code) { await createRoom(); render(); return; }
        }
        if (code === MAIN) await ensureMain();
        await join(code, { quiet: true });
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
const chatPath = () => (chatCtx ? ["dms", chatCtx.pair] : ["rooms", room.code]);
const chatCol = () => fb.F.collection(fb.db, ...chatPath(), "messages");
const chatOk = () => !!(user && (chatCtx || room));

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
    if (!store.get("myRoom", null)) store.set("myRoom", code);
    await join(code);
  } catch (err) { fail(err, "Couldn't create room"); }
}

async function findMyRoom() {
  const { F } = fb;
  const saved = store.get("myRoom", null);
  try {
    if (saved && (await F.getDoc(roomRef(saved))).exists()) return saved;
    const snap = await F.getDocs(F.query(F.collection(fb.db, "rooms"), F.where("ownerUid", "==", user.uid), F.limit(5)));
    const mine = snap.docs.map((d) => d.data()).find((r) => !r.main && r.code !== MAIN);
    if (mine) { store.set("myRoom", mine.code); return mine.code; }
  } catch {}
  return null;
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
    replyTo = null; threadId = null; tab = "chat"; messages = []; roomMsgs = []; members = []; lastTimerSeq = null; typingSeen.clear(); chatNodes.clear(); chatNodesList = null;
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
  closeDm(true);
  const { F } = fb, code = room.code;
  stopTyping();
  unsubs.forEach((u) => u()); unsubs = []; try { pollWatch.clear(); pollVotes.clear(); } catch {}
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
    if (tab === "chat" && !chatCtx) renderChat();
  }, (err) => fail(err, "Members")));
  unsubs.push(F.onSnapshot(F.query(msgCol(code), F.orderBy("at", "desc"), F.limit(80)), (snap) => {
    const firstLoad = !roomMsgs.length;
    roomMsgs = snap.docs.map((d) => ({ id: d.id, pending: d.metadata.hasPendingWrites, ...d.data({ serverTimestamps: "estimate" }) })).reverse();
    if (!chatCtx) { messages = roomMsgs; if (tab === "chat") renderChat(); }
    const fresh = roomMsgs.filter((m) => m.type !== "system" && m.uid !== user.uid && ms(m.at) > lastRead);
    const reading = panelOpen() && tab === "chat" && !chatCtx && !document.hidden;
    if (reading) markRead();
    else {
      setBadge(fresh.length);
      if (!firstLoad && fresh.length) {
        const m = fresh[fresh.length - 1];
        toast(`💬 ${firstName(m.name)}: ${m.att ? (m.att.kind === "video" ? "🎬 Video" : "📷 Photo") : m.text.slice(0, 60)}`);
      }
    }
  }, (err) => fail(err, "Chat")));
  // who's typing right now
  typingSeen.clear();
  unsubs.push(F.onSnapshot(F.collection(fb.db, "rooms", code, "typing"), (snap) => {
    if (chatCtx) return;
    snap.docChanges().forEach((ch) => {
      if (ch.doc.id === user.uid) return;
      const d = ch.doc.data({ serverTimestamps: "estimate" });
      if (ch.type === "removed") typingSeen.delete(ch.doc.id);
      else if (Date.now() - ms(d.at) < 8000) typingSeen.set(ch.doc.id, { name: d.name, t: Date.now() });
    });
    renderTyping();
  }, () => {})); // older rules may not allow this yet: then there's simply no typing indicator
}

/* presence + status (what I'm doing) */
function profileData() {
  const p = FS.profile();
  return { status: p.status, mode: p.mode, task: p.task, tag: p.tag, tagColor: p.tagColor, todaySec: p.todaySec || 0, day: p.day || "", endAt: p.endAt || 0 };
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
    timer: { ...t, mode: st.mode, running: st.running, endAt: st.endAt, remaining: st.remaining, total: st.total, cycleDone: st.cycleDone ?? t.cycleDone ?? 0, seq: (t.seq || 0) + 1, by: myName(), action },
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
    // the number of focus sessions before a long break = your own setting (kept in sync with the room)
    const N = +FS.settings?.interval || d.interval || 4;
    let cycle = Math.min(t.cycleDone || 0, N), next;
    if (mode === "focus") { cycle += 1; next = cycle >= N ? "long" : "short"; }
    else { if (mode === "long") cycle = 0; next = "focus"; }
    const total = (d.durations?.[next] || 25) * 60;
    const run = d.autoContinue !== false && !!FS.settings?.modeCfg?.[next]?.auto;   // your own "Start … automatically" switch decides too
    tx.update(ref, { interval: N, timer: { mode: next, running: run, endAt: run ? Date.now() + total * 1000 : 0, remaining: total, total, seq: (t.seq || 0) + 1, cycleDone: cycle, by: me, action: skipped ? "skip" : "next" } });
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
function sendMessage(text, att) {
  text = (text || "").trim().slice(0, 500);
  if ((!text && !att) || !chatOk()) return;
  stopTyping();
  const data = { type: "msg", uid: user.uid, name: myName(), photo: user.photoURL || "", text, at: fb.F.serverTimestamp() };
  if (att) data.att = att;
  if (replyTo) data.rt = replyTo;
  clearReply();
  const p = fb.F.addDoc(chatCol(), data).catch((e) => fail(e, "Message not sent"));
  if (chatCtx) dmPreview(chatCtx.uid, text || snippet({ att }));
  return p;
}
const typingRef = () => fb.F.doc(fb.db, ...chatPath(), "typing", user.uid);
function onTyping(val) {
  if (!chatOk()) return;
  if (!val.trim()) { stopTyping(); return; }
  if (Date.now() - lastTypingWrite < 2000) return;
  lastTypingWrite = Date.now();
  fb.F.setDoc(typingRef(), { name: myName(), at: fb.F.serverTimestamp() }).catch(() => {});
}
function stopTyping() {
  if (!lastTypingWrite || !chatOk()) return;
  lastTypingWrite = 0;
  fb.F.deleteDoc(typingRef()).catch(() => {});
}
function renderTyping() {
  const el = $("#chatTyping"); if (!el) return;
  const now = Date.now();
  const who = [...typingSeen.values()].filter((t) => now - t.t < 5000).map((t) => firstName(t.name) || "Someone");
  el.classList.toggle("on", who.length > 0);
  if (who.length) $(".tw", el).textContent = who.length === 1 ? `${who[0]} is typing` : who.length === 2 ? `${who[0]} and ${who[1]} are typing` : `${who.length} people are typing`;
}
setInterval(renderTyping, 1000); // hide it once they've paused for 5 seconds

// photos & videos. Images are shrunk to fit in one message; videos (up to 8 MB) are stored in pieces
const readURL = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
async function shrinkImage(file) {
  const src = await readURL(file);
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  let max = 1600, q = 0.82, out = src, w = img.naturalWidth, h = img.naturalHeight;
  if (file.type === "image/gif" && src.length < 900000) return { data: src, w, h };
  for (let tries = 0; tries < 8; tries++) {
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    w = Math.round(img.naturalWidth * k); h = Math.round(img.naturalHeight * k);
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    c.getContext("2d").drawImage(img, 0, 0, w, h);
    out = c.toDataURL("image/jpeg", q);
    if (out.length < 900000) break;
    max = Math.round(max * 0.8); q = Math.max(0.55, q - 0.07);
  }
  return { data: out, w, h };
}
async function sendFile(file) {
  if (!chatOk() || !file) return;
  const F = fb.F;
  try {
    if (file.type.startsWith("image/")) {
      toast("Sending photo…");
      const { data, w, h } = await shrinkImage(file);
      await sendMessage("", { kind: "image", data, w, h });
    } else if (file.type.startsWith("video/")) {
      if (file.size > 8 * 1024 * 1024) { toast("Videos can be up to 8 MB"); return; }
      const all = await readURL(file), CH = 700000, n = Math.ceil(all.length / CH);
      const ref = F.doc(chatCol()); // pick the message id first, store the pieces under it
      for (let i = 0; i < n; i++) {
        toast(`Sending video… ${Math.round((i / n) * 100)}%`);
        await F.setDoc(F.doc(ref, "chunks", String(i).padStart(3, "0")), { d: all.slice(i * CH, (i + 1) * CH) });
      }
      await F.setDoc(ref, { type: "msg", uid: user.uid, name: myName(), photo: user.photoURL || "", text: "", at: F.serverTimestamp(), att: { kind: "video", chunks: n, size: file.size }, ...(replyTo ? { rt: replyTo } : {}) });
      clearReply();
      toast("Video sent");
    } else toast("You can send photos and videos");
  } catch (e) { fail(e, "Couldn't send that"); }
}
async function loadVideo(id, n, holder) {
  try {
    let url = videoUrls.get(id);
    if (!url) {
      const snap = await fb.F.getDocs(fb.F.collection(fb.db, ...chatPath(), "messages", id, "chunks"));
      const parts = snap.docs.sort((a, b) => a.id.localeCompare(b.id)).map((d) => d.data().d).join("");
      if (!/^data:video\/[\w.+-]+;base64,/.test(parts)) throw new Error("bad video");
      const blob = await (await fetch(parts)).blob();
      url = URL.createObjectURL(blob); videoUrls.set(id, url);
    }
    holder.innerHTML = `<video src="${url}" controls playsinline preload="metadata"></video>`;
  } catch (e) { holder.textContent = "Couldn't load this video"; }
}
function markRead() {
  if (chatCtx) return;
  const last = roomMsgs[roomMsgs.length - 1];
  if (last && room && user && ms(last.at) > (markRead.sent || 0)) { markRead.sent = ms(last.at); fb.F.setDoc(memberRef(room.code, user.uid), { readAt: fb.F.serverTimestamp() }, { merge: true }).catch(() => {}); }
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
      <button data-t="chat" class="${tab === "chat" ? "active" : ""}">Room</button>
      <button data-t="dms" class="${tab === "dms" ? "active" : ""}">Chats</button>
      <button data-t="people" class="${tab === "people" ? "active" : ""}">People <span id="rOnline"></span></button>
      <button data-t="room" class="${tab === "room" ? "active" : ""}">Connectivity</button>
    </div>
    <div id="rPane" class="r-pane"></div>`;
  $("#rCopy").onclick = () => {
    const link = room.code === MAIN ? `${location.origin}${location.pathname}?room=${MAIN}` : `${location.origin}${location.pathname}?room=${room.code}`;
    navigator.clipboard?.writeText(link).then(() => toast("Invite link copied"), () => toast(link));
  };
  $("#rSwitch").onclick = async () => { browsing = true; await leave({ silent: true }); render(); };
  $("#rTabs").onclick = (e) => { const b = e.target.closest("button[data-t]"); if (!b) return; if (chatCtx) closeDm(true); tab = b.dataset.t; renderRoom(); };
  setTimeout(() => placeThumb($("#rTabs")), 0);
  renderRoomHeader();
  if (tab === "chat" || (tab === "dms" && chatCtx)) {
    const dmF = chatCtx ? (friends.find((x) => x.uid === chatCtx.uid) || { name: "Friend" }) : null;
    $("#rPane").innerHTML = (dmF ? `<div class="dm-top"><button type="button" class="icon-btn" data-fr="back" aria-label="All chats">${icon("back")}</button>${avatar(dmF.photo, dmF.name)}<b>${esc(dmF.name)}</b>
        <button type="button" class="btn ghost small" data-fr="invite" ${room ? "" : "disabled"} title="Invite to my room">Invite</button>
        <button type="button" class="btn ghost small" data-fr="share" ${FS.currentMusic() ? "" : "disabled"} title="Share what I'm playing">Share music</button></div>` : "") +
      `<div class="chat-list" id="chatList"></div>
      <div class="chat-thread" id="chatThread" hidden><div class="ct-head"><span>Thread</span><button type="button" class="ct-x" id="ctClose" aria-label="Close thread">Done</button></div><div class="ct-list" id="ctList"></div></div>
      <div class="chat-typing" id="chatTyping"><span class="tbubble"><i class="bfill"></i><span class="tdots"><i></i><i></i><i></i></span></span><span class="tw"></span></div>
      <div class="reply-bar" id="replyBar" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6"/></svg><div><b></b><span></span></div><button type="button" id="replyX" aria-label="Cancel reply">×</button></div>
      <form class="chat-form" id="chatForm">
        <button type="button" class="chat-attach" id="chatAttach" aria-label="More" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg></button>
        <div class="attach-menu" id="attachMenu" hidden>
          <button type="button" data-a="doc"><span class="am-ic am-doc"><svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 13h6M10 17h6"/></svg></span>Document</button>
          <button type="button" data-a="media"><span class="am-ic am-photo"><svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="m4 17 5-5 4 4 2.5-2.5L20 17"/></svg></span>Photos &amp; videos</button>
          <button type="button" data-a="camera"><span class="am-ic am-cam"><svg viewBox="0 0 24 24"><path d="M4 8.5h3.5L9 6h6l1.5 2.5H20V19H4z"/><circle cx="12" cy="13.2" r="3.4"/></svg></span>Camera</button>
          <button type="button" data-a="poll"><span class="am-ic am-poll"><svg viewBox="0 0 24 24"><path d="M6 20V11M12 20V5M18 20v-6"/></svg></span>Poll</button>
          <button type="button" data-a="sticker"><span class="am-ic am-stk"><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-8-8h1a7 7 0 0 0 7 7z"/><path d="M9 14.5s1 1.5 3 1.5 3-1.5 3-1.5"/><circle cx="9.5" cy="10" r=".6"/><circle cx="14.5" cy="10" r=".6"/></svg></span>Stickers</button>
        </div>
        <input type="file" id="chatDoc" hidden />
        <input type="file" id="chatFile" accept="image/*,video/*" hidden />
        <div class="chat-field">
          <input id="chatInput" type="text" maxlength="500" placeholder="Message" autocomplete="off" />
          <button type="button" class="chat-mic" id="chatMic" aria-label="Record a voice message" title="Voice message"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg></button>
          <div class="chat-rec" id="chatRec" hidden>
            <button type="button" class="rec-x" id="recCancel" aria-label="Delete recording" title="Delete"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg></button>
            <span class="rec-dot"></span><span class="rec-time" id="recTime">0:00</span>
            <canvas class="rec-wave" id="recWave" width="400" height="56"></canvas>
            <button type="button" class="rec-send" id="recSend" aria-label="Send voice message" title="Send"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5.5M6.5 11 12 5.5l5.5 5.5"/></svg></button>
          </div>
          <button class="chat-send" id="chatSend" aria-label="Send" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5.5M6.5 11 12 5.5l5.5 5.5"/></svg></button>
        </div>
      </form>`;
    const inp = $("#chatInput"), send = $("#chatSend");
    const syncMic = () => $("#chatForm")?.classList.toggle("has-text", !!inp.value.trim());
    inp.oninput = () => { send.disabled = !inp.value.trim(); syncMic(); onTyping(inp.value); };
    inp.addEventListener("input", syncMic); syncMic();
    $("#chatMic").onclick = startVoice;
    $("#recCancel").onclick = () => stopVoice(false);
    $("#recSend").onclick = () => stopVoice(true);
    inp.onblur = () => { if (!inp.value.trim()) stopTyping(); };
    $("#chatForm").onsubmit = (e) => {
      e.preventDefault(); if (!inp.value.trim()) return;
      sendMessage(inp.value); inp.value = ""; send.disabled = true; $("#chatForm").classList.remove("has-text");
      send.classList.remove("sent"); void send.offsetWidth; send.classList.add("sent");
      inp.focus();
    };
    // + opens a little menu and turns into ×
    const am = $("#attachMenu"), ab = $("#chatAttach");
    const setMenu = (open) => { am.hidden = !open; ab.classList.toggle("open", open); ab.setAttribute("aria-expanded", String(open)); ab.setAttribute("aria-label", open ? "Close" : "More"); };
    ab.onclick = (e) => { e.stopPropagation(); setMenu(am.hidden); };
    am.onclick = (e) => {
      const b = e.target.closest("button[data-a]"); if (!b) return;
      setMenu(false);
      const a = b.dataset.a;
      if (a === "media") $("#chatFile").click();
      else if (a === "doc") $("#chatDoc").click();
      else if (a === "camera") openCamera();
      else if (a === "poll") openPollMaker();
      else if (a === "sticker") openStickers();
    };
    document.addEventListener("click", (e) => { if (!am.hidden && !e.target.closest?.("#attachMenu, #chatAttach")) setMenu(false); });
    $("#chatDoc").onchange = (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) sendDocument(f); };
    $("#chatFile").onchange = (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) sendFile(f); };
    inp.onkeydown = (e) => { if (e.key === "Escape" && replyTo) { e.stopPropagation(); if (threadId) closeThread(); else clearReply(); } };
    $("#replyX").onclick = () => { if (threadId) closeThread(); else clearReply(); };
    $("#ctClose").onclick = closeThread;
    renderChat(true); renderTyping();
    // never let the chat slide sideways (hover times / tails can poke past the edge)
    [$("#chatList"), $("#ctList")].forEach((l) => l && l.addEventListener("scroll", () => { if (l.scrollLeft) l.scrollLeft = 0; }, { passive: true }));
    if (threadId) openThread(threadId);
  } else if (tab === "people") renderPeople();
  else if (tab === "dms") { $("#rPane").innerHTML = `<div id="dmsBox" class="dms-box"></div>`; renderFriends(); }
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

const safeAudio = (d) => typeof d === "string" && d.length < 1100000 && /^data:audio\/[\w.+-]+(;codecs=[\w.,"-]+)?;base64,[A-Za-z0-9+/=]+$/.test(d);
const fmtDur = (s) => { s = Math.max(0, Math.round(+s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
/* ---- voice messages: record, send, play ---- */
let rec = null; // { mr, stream, chunks, ctx, an, t0, peaks, raf, timer }
const VOICE_MAX = 120;
async function startVoice() {
  if (rec || !chatOk()) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { toast("Voice messages aren't supported in this browser"); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
  catch { toast("Allow the microphone to record a voice message"); return; }
  const type = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"].find((t) => MediaRecorder.isTypeSupported?.(t)) || "";
  const mr = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 });
  const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC(), src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
  an.fftSize = 512; src.connect(an);
  rec = { mr, stream, chunks: [], ctx, an, t0: Date.now(), peaks: [], send: false };
  mr.ondataavailable = (e) => { if (e.data.size) rec?.chunks.push(e.data); };
  mr.onstop = () => finishVoice();
  mr.start(250);
  $("#chatForm")?.classList.add("recording"); $("#chatRec").hidden = false;
  const cv = $("#recWave"), g = cv.getContext("2d"), buf = new Uint8Array(an.fftSize);
  const tick = () => {
    if (!rec) return;
    an.getByteTimeDomainData(buf);
    let sum = 0; for (const v of buf) sum += ((v - 128) / 128) ** 2;
    const level = Math.min(1, Math.sqrt(sum / buf.length) * 3.2);
    const el = (Date.now() - rec.t0) / 1000;
    if (!rec.lastPeak || Date.now() - rec.lastPeak > 90) { rec.peaks.push(level); rec.lastPeak = Date.now(); }
    $("#recTime").textContent = fmtDur(el);
    // live waveform: the newest levels scroll in from the right
    const W = cv.width, H = cv.height, n = 46, bw = W / n;
    g.clearRect(0, 0, W, H); g.fillStyle = "rgba(255,255,255,.9)";
    const last = rec.peaks.slice(-n);
    last.forEach((v, i) => { const h = Math.max(4, v * H); const x = W - (last.length - i) * bw; g.beginPath(); g.roundRect?.(x + bw * .22, (H - h) / 2, bw * .56, h, bw * .28) ?? g.rect(x + bw * .22, (H - h) / 2, bw * .56, h); g.fill(); });
    if (el >= VOICE_MAX) { stopVoice(true); return; }
    rec.raf = requestAnimationFrame(tick);
  };
  tick();
}
function stopVoice(send) {
  if (!rec) return;
  rec.send = send;
  cancelAnimationFrame(rec.raf);
  try { rec.mr.state !== "inactive" ? rec.mr.stop() : finishVoice(); } catch { finishVoice(); }
}
async function finishVoice() {
  const r = rec; if (!r) return; rec = null;
  r.stream.getTracks().forEach((t) => t.stop()); r.ctx.close?.();
  $("#chatForm")?.classList.remove("recording"); const box = $("#chatRec"); if (box) box.hidden = true;
  const dur = (Date.now() - r.t0) / 1000;
  if (!r.send) return;
  if (dur < 0.8) { toast("Hold on a little longer to record"); return; }
  const blob = new Blob(r.chunks, { type: r.mr.mimeType || "audio/webm" });
  const data = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  if (data.length > 900000) { toast("That voice message is too long"); return; }
  // squeeze the levels into ~36 bars for the bubble
  const N = 36, p = r.peaks.length ? r.peaks : [.3], wave = [];
  for (let i = 0; i < N; i++) { const a = Math.floor(i * p.length / N), b = Math.max(a + 1, Math.floor((i + 1) * p.length / N)); wave.push(+Math.max(...p.slice(a, b)).toFixed(2)); }
  const mx = Math.max(...wave, .05);
  sendMessage("", { kind: "audio", data: String(data).replace(/^data:audio\/([\w.+-]+)(;codecs=[^;,]*)?;base64,/, (m0, t) => `data:audio/${t};base64,`), dur: Math.round(dur * 10) / 10, wave: wave.map((v) => +(v / mx).toFixed(2)) });
}
const players = new Map(); // message id -> Audio
let playingId = null;
function audioFor(id) {
  if (players.has(id)) return players.get(id);
  const m = messages.find((x) => x.id === id); if (!m?.att?.data) return null;
  const a = new Audio(m.att.data); players.set(id, a);
  const ui = () => document.querySelectorAll(`.att-audio[data-aid="${CSS.escape(id)}"]`);
  const paint = () => {
    const d = isFinite(a.duration) && a.duration ? a.duration : (m.att.dur || 1), f = Math.min(1, a.currentTime / d);
    ui().forEach((el) => {
      el.classList.toggle("playing", !a.paused);
      const bars = el.querySelectorAll(".au-wave i"); const k = Math.round(f * bars.length);
      bars.forEach((b, i) => b.classList.toggle("on", i < k));
      el.querySelector(".au-time").textContent = fmtDur(a.paused && !a.currentTime ? m.att.dur : (m.att.dur || d) - a.currentTime);
    });
  };
  a.ontimeupdate = paint; a.onplay = paint; a.onpause = paint;
  a.onended = () => { a.currentTime = 0; paint(); if (playingId === id) playingId = null; };
  return a;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".att-audio .au-play"); if (!b) return;
  const id = b.closest(".att-audio").dataset.aid, a = audioFor(id); if (!a) return;
  if (playingId && playingId !== id) players.get(playingId)?.pause();
  if (a.paused) { a.play().catch(() => toast("Couldn't play that")); playingId = id; } else a.pause();
});
// tap the waveform to jump
document.addEventListener("click", (e) => {
  const w = e.target.closest?.(".att-audio .au-wave"); if (!w) return;
  const id = w.closest(".att-audio").dataset.aid, a = audioFor(id); if (!a) return;
  const r = w.getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  const d = isFinite(a.duration) && a.duration ? a.duration : (messages.find((x) => x.id === id)?.att?.dur || 0);
  a.currentTime = f * d; if (a.paused) { if (playingId && playingId !== id) players.get(playingId)?.pause(); a.play().catch(() => {}); playingId = id; }
});
/* ---- documents ---- */
const fmtSize = (b) => { b = +b || 0; return b < 1024 ? b + " B" : b < 1048576 ? Math.round(b / 1024) + " KB" : (b / 1048576).toFixed(1) + " MB"; };
async function sendDocument(file) {
  if (!chatOk() || !file) return;
  if (file.size > 5 * 1024 * 1024) { toast("Documents can be up to 5 MB"); return; }
  const F = fb.F;
  try {
    const all = await readURL(file), CH = 700000, n = Math.ceil(all.length / CH);
    const ref = F.doc(chatCol());
    for (let i = 0; i < n; i++) {
      toast(`Sending ${file.name}… ${Math.round((i / n) * 100)}%`);
      await F.setDoc(F.doc(ref, "chunks", String(i).padStart(3, "0")), { d: all.slice(i * CH, (i + 1) * CH) });
    }
    const att = { kind: "file", name: file.name.slice(0, 120), size: file.size, type: (file.type || "").slice(0, 80), chunks: n };
    await F.setDoc(ref, { type: "msg", uid: user.uid, name: myName(), photo: user.photoURL || "", text: "", at: F.serverTimestamp(), att, ...(replyTo ? { rt: replyTo } : {}) });
    clearReply(); toast("Sent " + file.name);
  } catch (e) { fail(e, "Couldn't send that"); }
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest?.(".att-file"); if (!b) return;
  const m = messages.find((x) => x.id === b.dataset.fid); if (!m?.att) return;
  b.classList.add("loading");
  try {
    const snap = await fb.F.getDocs(fb.F.collection(fb.db, ...chatPath(), "messages", m.id, "chunks"));
    const url = snap.docs.sort((a, c) => a.id.localeCompare(c.id)).map((d) => d.data().d).join("");
    if (!/^data:[\w.+-]*\/?[\w.+-]*;base64,/.test(url) && !/^data:;base64,/.test(url)) throw new Error("bad file");
    const blob = await (await fetch(url)).blob();
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([blob], { type: "application/octet-stream" }));
    a.download = m.att.name || "file"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch { toast("Couldn't download that"); }
  b.classList.remove("loading");
});

/* ---- camera ---- */
async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) { toast("No camera available"); return; }
  let stream, facing = "user";
  const box = document.createElement("div"); box.className = "cam-sheet";
  box.innerHTML = `<video autoplay playsinline muted></video><div class="cam-bar"><button type="button" class="cam-x" aria-label="Close">×</button><button type="button" class="cam-shoot" aria-label="Take photo"></button><button type="button" class="cam-flip" aria-label="Switch camera"><svg viewBox="0 0 24 24"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><path d="M9 13.5a3 3 0 0 1 5.2-2M15 12.5a3 3 0 0 1-5.2 2"/></svg></button></div>`;
  $("#rPane").appendChild(box);
  const v = $("video", box);
  const start = async () => {
    stream?.getTracks().forEach((t) => t.stop());
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 } }, audio: false }); v.srcObject = stream; }
    catch { toast("Allow the camera to take a photo"); close(); }
  };
  const close = () => { stream?.getTracks().forEach((t) => t.stop()); box.remove(); };
  $(".cam-x", box).onclick = close;
  $(".cam-flip", box).onclick = () => { facing = facing === "user" ? "environment" : "user"; box.classList.toggle("back", facing !== "user"); start(); };
  $(".cam-shoot", box).onclick = () => {
    if (!v.videoWidth) return;
    const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
    const g = c.getContext("2d"); if (facing === "user") { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(v, 0, 0);
    box.classList.add("flash");
    c.toBlob((blob) => { close(); if (blob) sendFile(new File([blob], "photo.jpg", { type: "image/jpeg" })); }, "image/jpeg", 0.9);
  };
  start();
}

/* ---- polls ---- */
const pollVotes = new Map(), pollWatch = new Set();
function openPollMaker() {
  const box = document.createElement("div"); box.className = "poll-sheet";
  box.innerHTML = `<form class="pm-card"><div class="pm-head"><b>New poll</b><button type="button" class="pm-x" aria-label="Close">×</button></div>
    <input class="pm-q" maxlength="140" placeholder="Ask a question" required />
    <div class="pm-opts"><input maxlength="80" placeholder="Option 1" /><input maxlength="80" placeholder="Option 2" /></div>
    <button type="button" class="pm-add">+ Add option</button>
    <button type="submit" class="pm-send">Send poll</button></form>`;
  $("#rPane").appendChild(box);
  const opts = $(".pm-opts", box);
  $(".pm-q", box).focus();
  $(".pm-x", box).onclick = () => box.remove();
  $(".pm-add", box).onclick = () => {
    if (opts.children.length >= 6) return;
    const i = document.createElement("input"); i.maxLength = 80; i.placeholder = `Option ${opts.children.length + 1}`; opts.appendChild(i); i.focus();
    if (opts.children.length >= 6) $(".pm-add", box).hidden = true;
  };
  $("form", box).onsubmit = (e) => {
    e.preventDefault();
    const q = $(".pm-q", box).value.trim(), list = $$("input", opts).map((i) => i.value.trim()).filter(Boolean);
    if (!q) return;
    if (list.length < 2) { toast("Add at least 2 options"); return; }
    sendMessage("", { kind: "poll", q, opts: list.slice(0, 6) });
    box.remove();
  };
}
function watchPoll(id) {
  if (pollWatch.has(id) || !chatOk()) return;
  pollWatch.add(id);
  (chatCtx ? dmSubs : unsubs).push(fb.F.onSnapshot(fb.F.collection(fb.db, ...chatPath(), "messages", id, "votes"), (snap) => {
    const v = {}; snap.forEach((d) => { v[d.id] = d.data().opt; });
    pollVotes.set(id, v); paintPoll(id);
  }, () => {}));
}
function paintPoll(id) {
  const m = messages.find((x) => x.id === id); if (!m?.att) return;
  const v = pollVotes.get(id) || {}, n = (m.att.opts || []).length, counts = new Array(n).fill(0);
  Object.values(v).forEach((o) => { if (o >= 0 && o < n) counts[o]++; });
  const total = counts.reduce((a, b) => a + b, 0), mine = v[user?.uid];
  document.querySelectorAll(`.att-poll[data-pid="${CSS.escape(id)}"]`).forEach((el) => {
    el.classList.toggle("voted", mine != null);
    el.querySelectorAll(".ap-opt").forEach((b) => {
      const i = +b.dataset.i, pct = total ? Math.round((counts[i] / total) * 100) : 0;
      b.classList.toggle("mine", mine === i);
      b.style.setProperty("--pct", (mine != null ? pct : 0) + "%");
      b.querySelector(".ap-n").textContent = mine != null ? pct + "%" : "";
    });
    el.querySelector(".ap-total").textContent = total ? `${total} vote${total === 1 ? "" : "s"}` : "No votes yet";
  });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest?.(".att-poll .ap-opt"); if (!b || !chatOk()) return;
  const id = b.closest(".att-poll").dataset.pid, i = +b.dataset.i;
  const ref = fb.F.doc(fb.db, ...chatPath(), "messages", id, "votes", user.uid);
  const cur = (pollVotes.get(id) || {})[user.uid];
  (cur === i ? fb.F.deleteDoc(ref) : fb.F.setDoc(ref, { opt: i, at: fb.F.serverTimestamp() })).catch((err) => fail(err, "Vote"));
});

/* ---- stickers (an original focuspace pack) ---- */
const STICKERS = [
  { id: "lockin", e: "🔒", t: "lock in", c: "#7c6cff" }, { id: "brb", e: "☕", t: "brb", c: "#c98a5a" },
  { id: "gotthis", e: "💪", t: "you got this", c: "#ff8a3d" }, { id: "done", e: "✅", t: "done!", c: "#34c759" },
  { id: "gn", e: "🌙", t: "gn", c: "#5a7cff" }, { id: "letsgo", e: "🚀", t: "let's go", c: "#ff5f7a" },
  { id: "help", e: "😭", t: "help", c: "#4fb3ff" }, { id: "break", e: "🍕", t: "break time", c: "#ffb020" },
  { id: "focus", e: "🎧", t: "focus mode", c: "#a35cff" }, { id: "same", e: "🤝", t: "same", c: "#2ec4b6" },
  { id: "proud", e: "🥹", t: "so proud", c: "#ff7eb6" }, { id: "hundred", e: "💯", t: "100%", c: "#ff4d4d" },
  { id: "sleepy", e: "😴", t: "sleepy", c: "#8e9aaf" }, { id: "brain", e: "🧠", t: "big brain", c: "#ff6fae" },
  { id: "coffee2", e: "🫠", t: "melting", c: "#ffb347" }, { id: "fire", e: "🔥", t: "on fire", c: "#ff6a00" },
];
const stickerHTML = (st, big) => `<div class="sticker ${big ? "big" : ""}" style="--sc:${st.c}" data-sid="${st.id}"><span class="st-e">${st.e}</span><b class="st-t">${esc(st.t)}</b></div>`;
function openStickers() {
  const old = $("#stickerSheet"); if (old) { old.remove(); return; }
  const box = document.createElement("div"); box.className = "sticker-sheet"; box.id = "stickerSheet";
  box.innerHTML = `<div class="ss-head"><b>Stickers</b><button type="button" class="pm-x" aria-label="Close">×</button></div><div class="ss-grid">${STICKERS.map((st) => `<button type="button" data-st="${st.id}" aria-label="${esc(st.t)}">${stickerHTML(st)}</button>`).join("")}</div>`;
  $("#chatForm").appendChild(box);
  $(".pm-x", box).onclick = () => box.remove();
  box.onclick = (e) => { const b = e.target.closest("button[data-st]"); if (!b) return; sendMessage("", { kind: "sticker", id: b.dataset.st }); box.remove(); };
  setTimeout(() => document.addEventListener("click", function off(ev) { if (!ev.target.closest?.("#stickerSheet, #attachMenu, #chatAttach")) { box.remove(); document.removeEventListener("click", off); } }), 0);
}

const safeImg = (d) => typeof d === "string" && d.length < 1100000 && /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(d);
function attHTML(m) {
  const a = m.att; if (!a) return "";
  if (a.kind === "image" && safeImg(a.data)) {
    const r = a.w && a.h ? `aspect-ratio:${+a.w}/${+a.h}` : "";
    return `<img class="att-img" src="${a.data}" style="${r}" alt="Photo" loading="lazy" data-zoom="1" />`;
  }
  if (a.kind === "audio" && safeAudio(a.data)) {
    const wave = (Array.isArray(a.wave) ? a.wave : []).slice(0, 48).map((v) => Math.max(.12, Math.min(1, +v || 0)));
    while (wave.length < 28) wave.push(.25);
    return `<div class="att-audio" data-aid="${esc(m.id)}"><button type="button" class="au-play" aria-label="Play voice message"><svg class="i-pl" viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg><svg class="i-pa" viewBox="0 0 24 24"><rect x="6.5" y="5" width="3.6" height="14" rx="1.2"/><rect x="13.9" y="5" width="3.6" height="14" rx="1.2"/></svg></button><span class="au-wave">${wave.map((v) => `<i style="--h:${v.toFixed(2)}"></i>`).join("")}</span><span class="au-time">${fmtDur(a.dur)}</span></div>`;
  }
  if (a.kind === "sticker") { const st = STICKERS.find((x) => x.id === a.id); return st ? stickerHTML(st, true) : ""; }
  if (a.kind === "file") {
    const ext = (String(a.name || "").split(".").pop() || "file").slice(0, 4).toUpperCase();
    return `<button type="button" class="att-file" data-fid="${esc(m.id)}" title="Download"><span class="af-ic" data-ext="${esc(ext)}"><svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/></svg><b>${esc(ext)}</b></span><span class="af-text"><b>${esc(String(a.name || "File").slice(0, 80))}</b><small>${fmtSize(a.size)} · ${esc(ext)}</small></span><span class="af-dl"><svg viewBox="0 0 24 24"><path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/></svg></span></button>`;
  }
  if (a.kind === "poll") {
    const opts = (Array.isArray(a.opts) ? a.opts : []).slice(0, 6);
    return `<div class="att-poll" data-pid="${esc(m.id)}"><div class="ap-q">${esc(String(a.q || "").slice(0, 140))}</div><div class="ap-sub">Poll · tap to vote</div>${opts.map((o, i) => `<button type="button" class="ap-opt" data-i="${i}"><span class="ap-fill"></span><span class="ap-check"></span><span class="ap-txt">${esc(String(o).slice(0, 80))}</span><span class="ap-n"></span></button>`).join("")}<div class="ap-total"></div></div>`;
  }
  if (a.kind === "invite") return `<div class="att-card"><span class="ac-ic">🏠</span><span class="ac-txt"><b>${esc(String(a.roomName || "A room").slice(0, 60))}</b><small>Room invite · ${esc(a.code || "")}</small></span>${m.uid !== user?.uid ? `<button type="button" class="btn primary small" data-fr="join" data-code="${esc(a.code || "")}">Join</button>` : ""}</div>`;
  if (a.kind === "music") return `<div class="att-card"><span class="ac-ic">🎵</span><span class="ac-txt"><b>${esc(String(a.title || "Some music").slice(0, 80))}</b><small>Shared music</small></span><button type="button" class="btn primary small" data-fr="play" data-url="${esc(a.url || "")}">Play</button></div>`;
  if (a.kind === "video") return `<div class="att-video" data-vid="${esc(m.id)}" data-n="${+a.chunks || 0}">Loading video…</div>`;
  return "";
}
const snippet = (m) => (m.text || (m.att ? ({ video: "🎬 Video", audio: "🎤 Voice message", file: "📄 " + (m.att.name || "Document"), poll: "📊 " + (m.att.q || "Poll"), sticker: "✨ Sticker", invite: "🏠 Room invite", music: "🎵 Shared music" }[m.att.kind] || "📷 Photo") : "")).slice(0, 90);
function msgHTML(m, mine, grouped, replies, inThread) {
  if (m.type === "system") return `<div class="msg-sys">${esc(m.text)}</div>`;
  const rt = m.rt && !inThread ? `<button type="button" class="rquote" data-thread="${esc(m.rt.id)}"><b>${esc(firstName(m.rt.name || ""))}</b> ${esc(m.rt.text || "")}</button>` : "";
  const more = replies && !inThread ? `<button type="button" class="rcount" data-thread="${esc(m.id)}">${replies} ${replies === 1 ? "Reply" : "Replies"}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>` : "";
  const rbtn = `<button type="button" class="rbtn" data-reply="${esc(m.id)}" aria-label="Reply" title="Reply"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6"/></svg></button>`;
  const seen = mine && seenByOthers(m);
  const tick = mine ? (seen
    ? `<b class="tick seen" title="Seen"><svg viewBox="0 0 28 24"><path d="M3 12.5l4.5 4.5L17 7.5"/><path d="M11.5 16.2l.8.8L21.8 7.5"/></svg></b>`
    : `<b class="tick" title="Sent"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></b>`) : "";
  return `<div class="msg ${mine ? "me" : ""} ${grouped ? "grouped" : ""} ${m.att && ["image", "video", "sticker"].includes(m.att.kind) ? "has-att" : ""} ${m.att ? "k-" + esc(m.att.kind) : ""} ${m.att?.kind === "audio" ? "has-audio" : ""}">
      ${mine ? "" : avatar(m.photo, m.name)}
      <div class="bubble-wrap">${(grouped && !rt) || mine ? "" : `<small class="who">${esc(firstName(m.name))}</small>`}${rt}
        <div class="bubble"><i class="bfill"></i>${attHTML(m)}${m.text ? `<span class="txt">${linkify(m.text)}</span>` : ""}${tick}${rbtn}<span class="meta"><time></time></span></div>${more}</div></div>`;
}
function sepLabel(t) {
  const d = new Date(t), now = new Date(), day = 86400000;
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const when = t >= midnight ? "Today" : t >= midnight - day ? "Yesterday" : t >= midnight - 6 * day ? d.toLocaleDateString([], { weekday: "long" }) : d.toLocaleDateString([], { month: "short", day: "numeric" });
  return `${when} ${timeOf(t)}`;
}
function renderChat(force) {
  const list = $("#chatList"); if (!list) return;
  if (chatNodesList !== list) { chatNodes.clear(); chatNodesList = list; list.innerHTML = ""; force = true; }
  const nearBottom = force || list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  if (!messages.length) { chatNodes.clear(); list.innerHTML = `<div class="msg-sys">Say hi 👋 ${chatCtx ? "Only the two of you can see these messages." : "Messages are only visible to people in this room."}</div>`; return; }
  list.querySelectorAll(":scope > .msg-sys.empty, :scope > .msg-sys:not([data-id])").forEach((e) => { if (!e.dataset.id) e.remove(); });
  let lastUid = null, lastT = 0, prev = null;
  const keep = new Set();
  const label = (m) => timeOf(ms(m.at));
  const counts = replyCounts();
  messages.forEach((m, i) => {
    const t = ms(m.at), mine = m.uid === user.uid;
    const grouped = m.type !== "system" && m.uid === lastUid && t - lastT < 5 * 60000;
    lastUid = m.type === "system" ? null : m.uid; lastT = t;
    const sig = `${m.type}|${mine}|${mine && seenByOthers(m)}|${grouped}|${counts.get(m.id) || 0}|${m.rt ? m.rt.id : ""}|${m.text}|${m.att ? m.att.kind + (m.att.data ? m.att.data.length : m.att.chunks) : ""}|${m.name}`;
    let n = chatNodes.get(m.id);
    if (!n || n.sig !== sig) {
      const tmp = document.createElement("div"); tmp.innerHTML = msgHTML(m, mine, grouped, counts.get(m.id) || 0);
      const el = tmp.firstElementChild; el.dataset.id = m.id;
      if (!force && !n) el.classList.add("enter");
      if (n) n.el.replaceWith(el);
      n = { el, sig }; chatNodes.set(m.id, n);
      const v = el.querySelector(".att-video"); if (v) loadVideo(m.id, +v.dataset.n, v);
    }
    n.el.classList.toggle("pending", !!m.pending);
    const tm = n.el.querySelector("time"); if (tm) tm.textContent = label(m);
    // the time shows once, under the last of the messages someone sent in the same minute
    const nx = messages[i + 1];
    const sameRun = nx && nx.type !== "system" && m.type !== "system" && nx.uid === m.uid && label(nx) === label(m);
    n.el.classList.toggle("show-time", !sameRun || !!m.pending);
    // like iMessage: a centred time above a message that comes 10+ minutes after the previous one
    const pv = messages[i - 1];
    const gap = !pv || ms(m.at) - ms(pv.at) >= 10 * 60000;
    n.el.classList.toggle("sep", gap && m.type !== "system");
    if (gap) n.el.dataset.sep = sepLabel(ms(m.at)); else delete n.el.dataset.sep;
    const sameSender = nx && nx.type !== "system" && m.type !== "system" && nx.uid === m.uid && ms(nx.at) - ms(m.at) < 5 * 60000;
    n.el.classList.toggle("tail", !sameSender);
    const want = prev ? prev.nextSibling : list.firstChild;
    if (n.el !== want) list.insertBefore(n.el, want);
    prev = n.el; keep.add(m.id);
  });
  for (const [id, n] of chatNodes) if (!keep.has(id)) { n.el.remove(); chatNodes.delete(id); }
  if (nearBottom) list.scrollTop = list.scrollHeight;
  if (panelOpen() && tab === "chat") markRead();
  if (threadId) renderThread();
  messages.forEach((m) => { if (m.att?.kind === "poll") { watchPoll(m.id); paintPoll(m.id); } });
}
function replyCounts() {
  const c = new Map();
  for (const m of messages) if (m.rt && m.rt.id) c.set(m.rt.id, (c.get(m.rt.id) || 0) + 1);
  return c;
}
/* ---- replies ---- */
function startReply(id) {
  const m = messages.find((x) => x.id === id); if (!m || m.type === "system") return;
  const root = m.rt && m.rt.id ? (messages.find((x) => x.id === m.rt.id) || { id: m.rt.id, name: m.rt.name, text: m.rt.text }) : m;
  replyTo = { id: root.id, name: root.name || "", text: root.rt ? root.rt.text : snippet(root) };
  const bar = $("#replyBar"); if (!bar) return;
  const nb = $("b", bar); nb.textContent = threadId ? "Reply in thread · " : "Replying to ";
  const who = document.createElement("strong"); who.textContent = firstName(root.name || ""); nb.append(who);
  $("span", bar).textContent = replyTo.text;
  bar.hidden = false; bar.classList.remove("in"); void bar.offsetWidth; bar.classList.add("in");
  $("#chatInput")?.focus();
}
function clearReply() {
  if (threadId) return; // inside a thread every message is a reply
  replyTo = null; const bar = $("#replyBar"); if (bar) bar.hidden = true;
}
function openThread(id) {
  threadId = id;
  const sheet = $("#chatThread"); if (!sheet) return;
  sheet.hidden = false; sheet.classList.remove("in"); void sheet.offsetWidth; sheet.classList.add("in");
  renderThread(); startReply(id);
}
function closeThread() {
  threadId = null; const sheet = $("#chatThread"); if (sheet) sheet.hidden = true;
  clearReply();
}
function renderThread() {
  const list = $("#ctList"); if (!list || !threadId) return;
  const root = messages.find((m) => m.id === threadId);
  const items = messages.filter((m) => m.id === threadId || (m.rt && m.rt.id === threadId));
  const near = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
  list.innerHTML = (root ? "" : `<div class="msg-sys">The first message is too old to show</div>`) + items.map((m, i) => {
    const nx = items[i + 1], mine = m.uid === user.uid;
    const tail = !(nx && nx.uid === m.uid);
    const grouped = i > 0 && items[i - 1].uid === m.uid;
    return msgHTML(m, mine, grouped, 0, true).replace('<div class="msg ', `<div data-id="${esc(m.id)}" class="msg show-time ${tail ? "tail" : ""} ${i === 0 ? "root" : ""} `);
  }).join("");
  list.querySelectorAll("time").forEach((t, i) => { t.textContent = timeOf(ms(items[i]?.at)); });
  list.querySelectorAll(".att-video").forEach((v) => loadVideo(v.dataset.vid, +v.dataset.n, v));
  if (near) list.scrollTop = list.scrollHeight;
}
document.addEventListener("click", (e) => {
  const r = e.target.closest?.("#rPane .rbtn"); if (r) { startReply(r.dataset.reply); return; }
  const t = e.target.closest?.("#rPane [data-thread]"); if (t) { openThread(t.dataset.thread); return; }
});
// double-click a bubble to reply, like double-tapping in iMessage
document.addEventListener("dblclick", (e) => {
  const b = e.target.closest?.("#rPane .bubble"); if (!b) return;
  const id = b.closest(".msg")?.dataset.id; if (id) { e.preventDefault(); window.getSelection()?.removeAllRanges(); startReply(id); }
});
// tap a photo to see it big
document.addEventListener("click", (e) => {
  const img = e.target.closest?.("#chatList img[data-zoom]");
  if (img) {
    const lb = document.createElement("div"); lb.className = "chat-lightbox";
    lb.innerHTML = `<img src="${img.src}" alt="" />`; lb.onclick = () => lb.remove();
    document.body.appendChild(lb); return;
  }
});

/* ---- studying together: room total today, shared goal, group streak ---- */
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fmtM = (sec) => { const m = Math.round((sec || 0) / 60); return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? " " + (m % 60) + "m" : ""}` : `${m}m`; };
let lastDaysPush = 0;
function togetherNow() {
  const today = dayKey();
  const sum = members.filter((m) => m.day === today).reduce((a, m) => a + (+m.todaySec || 0), 0);
  const days = room?.data?.days || {};
  const total = Math.max(sum, +days[today] || 0);
  // keep the room's daily total up to date (only ever goes up), at most once a minute
  if (room && sum > (+days[today] || 0) + 59 && Date.now() - lastDaysPush > 60000) {
    lastDaysPush = Date.now();
    const keep = {}; Object.keys(days).sort().slice(-60).forEach((k) => (keep[k] = days[k])); keep[today] = sum;
    fb.F.updateDoc(room.ref, { days: keep }).catch(() => {});
  }
  // group streak: days in a row the room focused at least 25 minutes together
  let streak = 0; const d = new Date();
  const dayTotal = (k) => (k === today ? total : +days[k] || 0);
  if (dayTotal(dayKey(d)) < 1500) d.setDate(d.getDate() - 1);
  while (dayTotal(dayKey(d)) >= 1500) { streak++; d.setDate(d.getDate() - 1); }
  const focusing = members.filter((m) => isOnline(m) && m.status === "focus").length;
  return { total, streak, focusing, goal: +room?.data?.goal || 0 };
}
function togetherHTML() {
  const t = togetherNow(), g = t.goal * 60, pct = g ? Math.min(1, t.total / g) : 0;
  return `<div class="together">
    <div class="tg-top">
      <div><b>${t.focusing}</b><small>focusing now</small></div>
      <div><b>${fmtM(t.total)}</b><small>together today</small></div>
      <div><b>🔥 ${t.streak}</b><small>group streak</small></div>
    </div>
    <div class="tg-goal">
      <div class="tg-goal-row"><span>${g ? `Room goal · <b>${fmtM(t.total)}</b> of ${fmtM(g)}` : "Set a goal to reach together"}</span>
        <select id="rGoal" aria-label="Room goal"><option value="0">No goal</option>${[120, 300, 600, 1200, 2400].map((m) => `<option value="${m}" ${m === t.goal ? "selected" : ""}>${fmtM(m * 60)} today</option>`).join("")}</select></div>
      ${g ? `<div class="tg-bar ${pct >= 1 ? "done" : ""}"><i style="width:${(pct * 100).toFixed(1)}%"></i></div>${pct >= 1 ? `<p class="tg-win">Goal reached together 🎉</p>` : ""}` : ""}
    </div>
  </div>`;
}
document.addEventListener("change", (e) => {
  if (e.target.id !== "rGoal" || !room) return;
  fb.F.updateDoc(room.ref, { goal: +e.target.value }).catch((err) => fail(err, "Goal"));
});
// keep "12m left" ticking on the People tab
setInterval(() => { if (room && tab === "people" && panelOpen()) renderPeople(); }, 30000);

function renderPeople() {
  const pane = $("#rPane"); if (!pane || tab !== "people") return;
  const order = { focus: 0, break: 1, paused: 2, idle: 3 };
  const list = [...members].sort((a, b) => (b.uid === user.uid) - (a.uid === user.uid) || isOnline(b) - isOnline(a) || order[a.status] - order[b.status]);
  const label = { focus: "Focusing", break: "On a break", paused: "Paused", idle: "Idle" };
  const left = (m) => { const s = m.endAt ? Math.round((m.endAt - Date.now()) / 60000) : 0; return m.status === "focus" || m.status === "break" ? (s > 0 ? `${s}m left` : "") : ""; };
  const today = dayKey();
  pane.innerHTML = togetherHTML() + `<div class="people">${list.map((m) => `
    <div class="person ${isOnline(m) ? "" : "away"} ${m.uid !== user.uid ? "tappable" : ""}" data-puid="${m.uid}" data-pname="${esc(m.name)}" data-pphoto="${esc(m.photo || "")}" ${m.uid !== user.uid ? `aria-label="Chat privately with ${esc(firstName(m.name))}"` : ""}>
      <span class="av-wrap">${avatar(m.photo, m.name)}<span class="dot-online"></span></span>
      <div class="p-main"><b>${esc(m.name)}${m.uid === user.uid ? " (you)" : ""}${m.uid === room.data.ownerUid ? ` <i class="host">Host</i>` : ""}</b>
        <small>${m.task ? esc(m.task) : isOnline(m) ? "No task set" : "Away"}</small>
        <small class="p-meta">${[left(m), m.day === today && m.todaySec >= 60 ? fmtM(m.todaySec) + " today" : ""].filter(Boolean).join(" · ")}</small>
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

/* ================= sign-ins (Settings → Sign-ins) ================= */
function renderSignins() {
  const box = $("#signinList"); if (!box) return;
  const yt = FS.yt || {}, g = FS.gcal || {};
  const row = (ic, title, sub, on, btn) => `<div class="si-row ${on ? "on" : ""}"><span class="si-ic">${ic}</span><span class="si-txt"><b>${title}</b><small>${sub}</small></span>${btn}</div>`;
  const G = '<svg viewBox="0 0 24 24"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"/><path fill="#FBBC05" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14z"/><path fill="#EA4335" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.8-2.8A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 6 12 6z"/></svg>';
  const YT = '<svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="4" fill="#FF0033"/><path d="M10 9l5 3-5 3z" fill="#fff"/></svg>';
  const CAL = '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="17" rx="3" fill="#fff"/><rect x="3" y="4" width="18" height="5" rx="2" fill="#4285F4"/><text x="12" y="18.5" font-size="8" font-weight="700" text-anchor="middle" fill="#4285F4" font-family="Inter,sans-serif">31</text></svg>';
  box.innerHTML =
    row(G, "Google account", !configured ? "Rooms aren't set up on this site" : user ? `${esc(user.displayName || myName())} · ${esc(user.email || "")}` : "For Rooms and Friends", !!user,
      !configured ? "" : user ? `<button class="btn ghost small" data-si="g-out">Sign out</button>` : `<button class="btn primary small" data-si="g-in">Sign in</button>`) +
    row(YT, "YouTube", yt.signedIn?.() ? (yt.name?.() ? `Signed in as ${esc(yt.name())}` : "Signed in") : "Your playlists, liked videos and search", !!yt.signedIn?.(),
      yt.signedIn?.() ? `<button class="btn ghost small" data-si="yt-out">Sign out</button>` : `<button class="btn primary small" data-si="yt-in">Sign in</button>`) +
    row(CAL, "Google Calendar", g.connected?.() ? "Connected · your events show in the calendar" : "Show your upcoming events", !!g.connected?.(),
      g.connected?.() ? `<button class="btn ghost small" data-si="cal-out">Disconnect</button>` : `<button class="btn primary small" data-si="cal-in">Connect</button>`);
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-si]"); if (!b) return;
  const a = b.dataset.si;
  if (a === "g-in") { await loadFirebase(); await signIn(); }
  if (a === "g-out") { await signOut(); }
  if (a === "yt-in") FS.yt?.connect();
  if (a === "yt-out") FS.yt?.signOut();
  if (a === "cal-in") FS.gcal?.connect();
  if (a === "cal-out") FS.gcal?.disconnect();
  setTimeout(renderSignins, 400); setTimeout(renderSignins, 2500);
});

/* ================= friends ================= */
// users/{uid}: { name, photo, code }   users/{uid}/friends/{fid}: { uid, name, photo, status: in|out|friends, lastAt, lastText, lastBy }
// dms/{a_b}: { members: [a, b] }   dms/{a_b}/messages: { uid, name, text, kind: text|invite|music, code?, roomName?, url?, at }
let friends = [], friendsUnsub = null, myCode = null, dmWith = null, dmUnsub = null, dmMsgs = [];
const dmRead = store.get("dmRead", {});
const pairOf = (a, b) => [a, b].sort().join("_");
const userRef = (uid) => fb.F.doc(fb.db, "users", uid);
const friendRef = (uid, fid) => fb.F.doc(fb.db, "users", uid, "friends", fid);

async function ensureProfile() {
  if (!user) return;
  const { F } = fb;
  try {
    const snap = await F.getDoc(userRef(user.uid));
    myCode = snap.exists() && snap.data().code;
    if (!myCode) myCode = Array.from({ length: 6 }, () => ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)]).join("");
    await F.setDoc(userRef(user.uid), { name: myName(), photo: user.photoURL || "", code: myCode, updatedAt: F.serverTimestamp() }, { merge: true });
  } catch (err) { console.warn("profile", err); }
  renderFriends();
}
function watchFriends() {
  friendsUnsub?.(); friendsUnsub = null; friends = [];
  if (!user) { renderFriends(); return; }
  friendsUnsub = fb.F.onSnapshot(fb.F.collection(fb.db, "users", user.uid, "friends"), (snap) => {
    const before = new Map(friends.map((f) => [f.uid, f]));
    friends = snap.docs.map((d) => d.data());
    friends.forEach((f) => {
      const old = before.get(f.uid);
      if (old && f.status === "in" && old.status !== "in") toast(`${firstName(f.name)} wants to be friends`);
      if (old && f.status === "friends" && old.status === "out") toast(`${firstName(f.name)} accepted your friend request`);
      if (old && f.lastBy === f.uid && ms(f.lastAt) > ms(old.lastAt) && !(dmWith === f.uid && panelOpen())) toast(`💬 ${firstName(f.name)}: ${f.lastText}`);
    });
    updateFriendBadge(); renderFriends();
  }, (err) => console.warn("friends", err));
}
function unreadOf(f) { return f.status === "friends" && f.lastBy === f.uid && ms(f.lastAt) > (dmRead[f.uid] || 0); }
function updateFriendBadge() {
  const n = friends.filter((f) => f.status === "in" || unreadOf(f)).length;
  const t = $('#settingsPanel .set-tabs button[data-st="friends"]'); if (t) t.dataset.badge = n || "";
  const c = $('#rTabs button[data-t="dms"]'); if (c) c.dataset.badge = n || "";
}
async function addFriend(code) {
  code = (code || "").trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) { toast("Friend codes are 6 letters or numbers"); return; }
  if (code === myCode) { toast("That's your own code 🙂"); return; }
  const { F } = fb;
  try {
    const q = await F.getDocs(F.query(F.collection(fb.db, "users"), F.where("code", "==", code), F.limit(1)));
    if (q.empty) { toast("No one has that code. Check it and try again"); return; }
    const them = q.docs[0], t = them.data();
    if (friends.some((f) => f.uid === them.id && f.status === "friends")) { toast(`You're already friends with ${firstName(t.name)}`); return; }
    const incoming = friends.find((f) => f.uid === them.id && f.status === "in");
    if (incoming) { await acceptFriend(incoming); return; }
    await F.setDoc(friendRef(user.uid, them.id), { uid: them.id, name: t.name || "Friend", photo: t.photo || "", status: "out", at: F.serverTimestamp() });
    await F.setDoc(friendRef(them.id, user.uid), { uid: user.uid, name: myName(), photo: user.photoURL || "", status: "in", at: F.serverTimestamp() });
    toast(`Request sent to ${firstName(t.name)}`);
  } catch (err) { fail(err, "Couldn't send the request"); }
}
async function addFriendByUid(uid, name, photo) {
  const { F } = fb;
  try {
    const incoming = friends.find((f) => f.uid === uid && f.status === "in");
    if (incoming) { await acceptFriend(incoming); return; }
    await F.setDoc(friendRef(user.uid, uid), { uid, name: name || "Friend", photo: photo || "", status: "out", at: F.serverTimestamp() });
    await F.setDoc(friendRef(uid, user.uid), { uid: user.uid, name: myName(), photo: user.photoURL || "", status: "in", at: F.serverTimestamp() });
    toast(`Friend request sent to ${firstName(name)}. You can chat once they accept`);
  } catch (err) { fail(err, "Couldn't send the request"); }
}
document.addEventListener("click", (e) => {
  const p = e.target.closest("#roomsPanel .person.tappable"); if (!p || !user) return;
  const uid = p.dataset.puid, f = friends.find((x) => x.uid === uid);
  if (f?.status === "friends") { openDm(uid); return; }
  if (f?.status === "out") { toast(`Waiting for ${firstName(f.name)} to accept your request`); return; }
  if (confirm(`Add ${p.dataset.pname} as a friend so you can chat privately?`)) addFriendByUid(uid, p.dataset.pname, p.dataset.pphoto);
});
async function acceptFriend(f) {
  const { F } = fb;
  try {
    await F.setDoc(friendRef(user.uid, f.uid), { status: "friends", at: F.serverTimestamp() }, { merge: true });
    await F.updateDoc(friendRef(f.uid, user.uid), { status: "friends", name: myName(), photo: user.photoURL || "" });
    toast(`You and ${firstName(f.name)} are friends now`);
  } catch (err) { fail(err, "Couldn't accept"); }
}
async function removeFriend(f) {
  const { F } = fb;
  try { await F.deleteDoc(friendRef(user.uid, f.uid)); } catch {}
  try { await F.deleteDoc(friendRef(f.uid, user.uid)); } catch {}
  if (dmWith === f.uid) closeDm();
}
// last-message preview on both friend entries (drives the unread dot + toast)
function dmPreview(uid, text) {
  const { F } = fb, meta = { lastAt: F.serverTimestamp(), lastText: String(text || "").slice(0, 80), lastBy: user.uid };
  F.setDoc(friendRef(user.uid, uid), meta, { merge: true }).catch(() => {});
  F.updateDoc(friendRef(uid, user.uid), meta).catch(() => {});
}
// open a private chat: same chat as the room (bubbles, replies, voice, photos, polls…), in Rooms → Chats
function openDm(uid) {
  if (!user) return;
  if (!room) { toast("Open Rooms first, then pick the chat"); if (!panelOpen()) FS.openPanel("roomsPanel"); return; }
  closeDm(true);
  const pair = pairOf(user.uid, uid), { F } = fb;
  chatCtx = { pair, uid }; dmWith = uid; dmMessages = []; messages = dmMessages; dmOtherRead = 0; dmMarkSeen.t = 0;
  replyTo = null; threadId = null; typingSeen.clear(); chatNodes.clear(); chatNodesList = null;
  F.setDoc(F.doc(fb.db, "dms", pair), { members: [user.uid, uid].sort() }, { merge: true }).catch(() => {});
  dmSubs.push(F.onSnapshot(F.query(F.collection(fb.db, "dms", pair, "messages"), F.orderBy("at", "desc"), F.limit(80)), (snap) => {
    dmMessages = snap.docs.map((d) => ({ id: d.id, pending: d.metadata.hasPendingWrites, ...d.data({ serverTimestamps: "estimate" }) })).reverse()
      .map((m) => (m.type ? m : { ...m, type: "msg" }));
    if (chatCtx?.pair === pair) { messages = dmMessages; if (tab === "dms") renderChat(); dmMarkSeen(); }
    dmRead[uid] = Date.now(); store.set("dmRead", dmRead); updateFriendBadge();
  }, (err) => fail(err, "Chat")));
  dmSubs.push(F.onSnapshot(F.doc(fb.db, "dms", pair), (snap) => {
    const r = snap.data()?.read || {}; const t = ms(r[uid]);
    if (t !== dmOtherRead) { dmOtherRead = t; if (chatCtx?.pair === pair && tab === "dms") { chatNodes.clear(); chatNodesList = null; renderChat(true); } }
  }, () => {}));
  dmSubs.push(F.onSnapshot(F.collection(fb.db, "dms", pair, "typing"), (snap) => {
    snap.docChanges().forEach((ch) => {
      if (ch.doc.id === user.uid) return;
      const d = ch.doc.data({ serverTimestamps: "estimate" });
      if (ch.type === "removed") typingSeen.delete(ch.doc.id); else if (Date.now() - ms(d.at) < 8000) typingSeen.set(ch.doc.id, { name: d.name, t: Date.now() });
    });
    renderTyping();
  }, () => {}));
  tab = "dms"; if (!panelOpen()) FS.openPanel("roomsPanel"); renderRoom();
}
function dmMarkSeen() {
  if (!chatCtx || !panelOpen() || document.hidden || tab !== "dms") return;
  const last = dmMessages[dmMessages.length - 1]; if (!last || last.uid === user.uid || ms(last.at) <= (dmMarkSeen.t || 0)) return;
  dmMarkSeen.t = ms(last.at);
  fb.F.setDoc(fb.F.doc(fb.db, "dms", chatCtx.pair), { read: { [user.uid]: fb.F.serverTimestamp() } }, { merge: true }).catch(() => {});
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) dmMarkSeen(); });
function closeDm(quiet) {
  if (!chatCtx && !dmWith) return;
  stopTyping();
  dmSubs.forEach((u) => u()); dmSubs = []; try { pollWatch.clear(); } catch {}
  chatCtx = null; dmWith = null; dmMessages = []; messages = roomMsgs;
  replyTo = null; threadId = null; typingSeen.clear(); chatNodes.clear(); chatNodesList = null;
  if (!quiet) renderRoom();
}

function renderFriends() { ["#friendsBox", "#dmsBox"].forEach((sel) => { const b = $(sel); if (b) renderFriendsInto(b); }); updateFriendBadge(); }
function renderFriendsInto(box) {
  const chats = box.id === "dmsBox";
  if (!configured) { box.innerHTML = `<p class="set-hint">Friends need Rooms to be set up on this site (see ROOMS-SETUP.md).</p>`; return; }
  if (!user) {
    box.innerHTML = `<div class="fr-empty"><b>Study with your friends</b><p>Add friends with a code, chat privately, invite them to your room and share what you're listening to.</p><button class="btn primary" data-si="g-in">Sign in with Google</button></div>`;
    return;
  }
  const req = friends.filter((f) => f.status === "in"), sent = friends.filter((f) => f.status === "out"),
    fr = friends.filter((f) => f.status === "friends").sort((a, b) => ms(b.lastAt || b.at) - ms(a.lastAt || a.at));
  const person = (f, actions, sub = "", open = false) => `<div class="fr-row ${open ? "fr-open" : ""}" ${open ? `data-fr="chat" data-uid="${f.uid}" role="button" tabindex="0"` : ""}>${avatar(f.photo, f.name)}<span class="fr-txt"><b>${esc(f.name)}</b>${sub ? `<small>${sub}</small>` : ""}</span>${actions}</div>`;
  if (chats) {
    // Rooms → Chats: every friend you can chat with, newest conversation first
    box.innerHTML = fr.length
      ? `<div class="chat-rows">${fr.map((f) => person(f, `${f.lastAt ? `<small class="fr-when">${timeOf(ms(f.lastAt))}</small>` : ""}${unreadOf(f) ? '<i class="fr-dot"></i>' : ""}`,
          f.lastText ? esc((f.lastBy === user.uid ? "You: " : "") + f.lastText) : "Say hi 👋", true)).join("")}</div>`
      : `<div class="fr-empty"><b>No chats yet</b><p>Add friends in Settings → Friends, or tap someone's name in People.</p><button class="btn ghost small" data-fr="manage">Add friends</button></div>`;
    return;
  }
  // Settings → Friends: add, accept, remove. Tap a friend to chat (opens Rooms → Chats).
  box.innerHTML = `
    <div class="fr-code"><span><small>Your friend code</small><b>${myCode || "······"}</b></span>
      <button class="btn ghost small" data-fr="copy">Copy</button><button class="btn ghost small" data-fr="link">Share link</button></div>
    <form class="fr-add"><input name="c" maxlength="6" placeholder="Friend's code" autocapitalize="characters" autocomplete="off" /><button class="btn primary small">Add</button></form>
    ${req.length ? `<h5 class="fr-h">Requests</h5>` + req.map((f) => person(f, `<button class="btn primary small" data-fr="accept" data-uid="${f.uid}">Accept</button><button class="btn ghost small" data-fr="remove" data-uid="${f.uid}">Decline</button>`, "wants to be friends")).join("") : ""}
    <h5 class="fr-h">Friends${fr.length ? ` · ${fr.length}` : ""}</h5>
    ${fr.length ? fr.map((f) => person(f, `<button class="btn ghost small fr-unf" data-fr="remove" data-uid="${f.uid}">Unfriend</button>`, "Tap to chat", true)).join("")
      : `<p class="set-hint">No friends yet. Send someone your code, or type theirs above.</p>`}
    ${sent.length ? `<h5 class="fr-h">Waiting for them</h5>` + sent.map((f) => person(f, `<button class="btn ghost small" data-fr="remove" data-uid="${f.uid}">Cancel</button>`, "request sent")).join("") : ""}`;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-fr]"); if (!b || !b.closest("#friendsBox, #dmsBox, #roomsPanel")) return;
  if (e.target.closest("button") && e.target.closest("button") !== b && b.classList.contains("fr-row")) return; // a button inside the row
  const f = friends.find((x) => x.uid === b.dataset.uid);
  switch (b.dataset.fr) {
    case "copy": navigator.clipboard?.writeText(myCode || "").then(() => toast("Code copied")); break;
    case "link": { const url = `${location.origin}${location.pathname}?friend=${myCode}`; if (navigator.share) navigator.share({ title: "Add me on focuspace", url }).catch(() => {}); else navigator.clipboard?.writeText(url).then(() => toast("Link copied")); break; }
    case "accept": if (f) acceptFriend(f); break;
    case "remove": if (f && (f.status !== "friends" || confirm(`Remove ${f.name} from your friends?`))) removeFriend(f); break;
    case "chat": if (f) openDm(f.uid); break;
    case "back": closeDm(); break;
    case "manage": FS.showSettingsTab?.("friends"); break;
    case "invite": if (chatCtx && room) await sendMessage("", { kind: "invite", code: room.code, roomName: room.data?.name || "my room" }); break;
    case "share": { const url = FS.currentMusic(); if (chatCtx && url) await sendMessage("", { kind: "music", url, title: ($(".pb-text b")?.textContent || "").slice(0, 80) }); break; }
    case "join": { const code = b.dataset.code; browsing = false; await join(code); if (!panelOpen()) FS.openPanel("roomsPanel"); break; }
    case "play": FS.loadMusic(b.dataset.url, true); toast("Playing"); break;
  }
});
document.addEventListener("submit", async (e) => {
  const fAdd = e.target.closest(".fr-add");
  if (fAdd) { e.preventDefault(); await addFriend(fAdd.c.value); fAdd.c.value = ""; }
});
/* ?friend=CODE links: open Friends and send a request after sign-in */
const friendCode = new URLSearchParams(location.search).get("friend");
if (friendCode) { history.replaceState(null, "", location.pathname); store.set("pendingFriend", friendCode); setTimeout(() => FS.showSettingsTab?.("friends"), 800); }
setInterval(() => { if (!$("#settingsPanel")?.classList.contains("open")) return; renderSignins(); }, 3000);
document.addEventListener("click", (e) => { if (e.target.closest('[data-st="signins"], [data-panel="settingsPanel"]')) setTimeout(renderSignins, 50); });
renderSignins(); renderFriends();

init();
