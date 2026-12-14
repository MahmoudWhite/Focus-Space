/* Focus Space: a calm focus dashboard. Everything is saved in localStorage. */
(() => {
  "use strict";

  // ---------- helpers ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const store = {
    get(k, fallback) {
      try { const v = localStorage.getItem("fs_" + k); return v === null ? fallback : JSON.parse(v); }
      catch { return fallback; }
    },
    set(k, v) {
      let val; try { val = JSON.stringify(v); } catch { return false; }
      try { localStorage.setItem("fs_" + k, val); return true; }
      catch {
        // storage full (big custom pictures, caches…): drop throw-away caches and try again, so sign-ins and settings still save
        try {
          Object.keys(localStorage).filter((x) => /^fs_(ghls_|lofiLive|thumb|cache|mixkit|chatCache)/i.test(x) && x !== "fs_" + k).forEach((x) => localStorage.removeItem(x));
          localStorage.setItem("fs_" + k, val); return true;
        } catch { console.warn("focuspace: storage is full, couldn't save", k); return false; }
      }
    },
  };
  const pad = (n) => String(n).padStart(2, "0");
  const todayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2400);
  }

  // ---------- settings ----------
  const defaults = {
    name: "", focus: 25, short: 5, long: 15, interval: 4, timerType: "pomodoro", countdownMin: 30, countDir: "down",
    h24: false, autoStart: false, chime: true, showQuote: true, quoteEvery: 10, notify: false, sceneColors: true, ytShuffle: false, musicRepeat: false, lyrics: true, recStyle: "marble", recSpeed: 14, recSize: "medium", recArm: false, recPulse: true, barCount: 9, barWidth: "regular", barColor: "cover", barHeight: 26, barMirror: false, glassTone: "dark", glassBlur: 22, glassTint: 26, calm: true, calmKeep: "progress", calmMusic: "record", calmLines: true, confetti: true, drift: true, night: "off", perfBlur: true, perfYtGlass: true, perfVideo: true, perfAnim: true, perfLand: true, perfFxFull: true,
    theme: "u:1761319914911-71b059a655d8", customBg: null, dim: 0.3,
    tags: "Study, Work, Reading, Coding, Personal", videoBg: null,
    fx: "none", motion: true, rainLevel: 0.5, accent: "white",
    timerStyle: "default", font: "system", alarmVol: 0.7, currentTag: "",
    modeCfg: {
      focus: { sound: "airplane", auto: false },
      short: { sound: "marimba", auto: false },
      long:  { sound: "train", auto: false },
    },
    tagList: null,
  };
  // first visit ever: a bright, welcoming look (white glass over a sunny Santorini photo). Saved settings always win.
  const firstVisit = store.get("settings", null) == null;
  const settings = Object.assign({}, defaults, firstVisit ? { glassTone: "liquid", glassBlur: 26, glassTint: 8, theme: "u:1477757133081-f2aa9c66b398", dim: 0.12, fx: "none" } : {}, store.get("settings", {}));
  if (window.GOOGLE_CLIENT_ID) settings.gClientId = window.GOOGLE_CLIENT_ID.trim(); // set by the site owner in firebase-config.js
  settings.modeCfg = Object.assign({}, defaults.modeCfg, settings.modeCfg || {});
  if (!Array.isArray(settings.tagList)) { // migrate old comma-separated tags
    const palette = ["#ff9f0a", "#30d158", "#0a84ff", "#bf5af2", "#ff375f", "#64d2ff", "#ffd60a"];
    settings.tagList = (settings.tags || "").split(",").map((t) => t.trim()).filter(Boolean)
      .map((name, i) => ({ name, color: palette[i % palette.length] }));
  }
  const saveSettings = () => store.set("settings", settings);

  // ---------- clock & greeting ----------
  // Fonts draw their digits differently (italic ones lean past their box, tall ones poke above it),
  // so measure the real ink and centre that, with a steady gap under the greeting.
  const fitCv = document.createElement("canvas");
  function fitClock() {
    const el = document.getElementById("clock"); if (!el || !el.textContent || !el.offsetWidth) return;
    const cs = getComputedStyle(el), size = parseFloat(cs.fontSize) || 100, text = el.textContent;
    // italic/oblique fonts here are slanted by the browser: work out how much it leans
    let k = 0;
    const ob = /oblique\s+(-?[\d.]+)deg/.exec(cs.fontStyle);
    if (ob) k = Math.tan((+ob[1] * Math.PI) / 180); else if (/oblique|italic/.test(cs.fontStyle)) k = 0.25;
    const st = parseFloat(cs.fontStretch) || 100;
    const setFont = (ctx) => {
      ctx.font = `normal ${cs.fontWeight} ${size}px ${cs.fontFamily}`;
      try { ctx.fontStretch = st >= 125 ? "expanded" : st >= 112 ? "semi-expanded" : st <= 75 ? "condensed" : "normal"; } catch {}
      try { ctx.letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing; } catch {}
    };
    let ctx = fitCv.getContext("2d", { willReadFrequently: true });
    setFont(ctx);
    const m = ctx.measureText(text);
    const pad = Math.ceil(size * 0.6), base = Math.round(size * 1.2);
    fitCv.width = Math.ceil(m.width + pad * 2); fitCv.height = Math.ceil(size * 1.7);
    setFont(ctx); ctx.fillStyle = "#000"; ctx.fillText(text, pad, base);
    const { data } = ctx.getImageData(0, 0, fitCv.width, fitCv.height), W = fitCv.width;
    let L = Infinity, R = -Infinity, T = Infinity, B = -Infinity;
    for (let y = 0; y < fitCv.height; y++) {
      let a = -1, b = -1;
      for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 60) { if (a < 0) a = x; b = x; }
      if (a < 0) continue;
      const lean = k * (base - y);
      L = Math.min(L, a + lean); R = Math.max(R, b + 1 + lean); T = Math.min(T, y); B = Math.max(B, y + 1);
    }
    if (!isFinite(L)) return;
    const inkL = L - pad, inkR = R - pad, ascent = base - T, descent = B - base; // (ascent used below)
    // slanted digits look further right than they measure (their tops lean toward the greeting) — nudge them back for the eye
    const shift = m.width / 2 - (inkL + inkR) / 2 - k * ascent * 0.25;
    const fA = m.fontBoundingBoxAscent || ascent, fD = m.fontBoundingBoxDescent || 0;
    const baseline = (size - (fA + fD)) / 2 + fA;      // line-height: 1
    const inkTop = baseline - ascent, inkBottom = baseline + descent;
    const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--csize")) || 1;
    const g = document.getElementById("greeting"), gap = (g ? parseFloat(getComputedStyle(g).fontSize) * 1.5 : 44) / zoom;
    el.style.setProperty("--cx", `${shift.toFixed(1)}px`);
    el.style.setProperty("--cmt", `${(gap - inkTop).toFixed(1)}px`);
    el.style.setProperty("--cmb", `${(inkBottom - size).toFixed(1)}px`);
  }
  // run at most once per frame, never from inside itself
  let fitQueued = false;
  const queueFit = () => { if (fitQueued) return; fitQueued = true; requestAnimationFrame(() => { fitQueued = false; try { fitClock(); } catch {} }); };
  addEventListener("resize", queueFit);
  document.fonts?.ready.then(queueFit);
  setTimeout(queueFit, 1500); setTimeout(queueFit, 4000);
  function updateClock() {
    const now = new Date();
    let h = now.getHours();
    const m = pad(now.getMinutes());
    let text;
    if (settings.h24) text = `${pad(h)}:${m}`;
    else { const h12 = h % 12 || 12; text = `${h12}:${m}`; }
    const ce = $("#clock"); if (ce.textContent !== text) { ce.textContent = text; queueFit(); }

    const part = h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : h < 22 ? "Good evening" : "Good night";
    const g = $("#greeting"); g.textContent = settings.name ? `${part}, ` : `${part}.`;
    if (settings.name) { const b = document.createElement("b"); b.textContent = settings.name.split(" ")[0]; g.append(b, "."); }
    const fl = $(".focus-label");
    if (fl) fl.textContent = settings.name ? `What are you working towards today, ${settings.name.split(" ")[0]}?` : "What's your one focus today?";
  }
  updateClock();
  setInterval(updateClock, 1000);

  // ---------- main focus ----------
  function renderFocus() {
    const f = store.get("mainFocus", null);
    const valid = f && f.date === todayKey();
    $("#focusInput").classList.toggle("hidden", !!valid);
    $(".focus-label").classList.toggle("hidden", !!valid);
    $("#focusDisplay").classList.toggle("hidden", !valid);
    if (valid) {
      $("#focusText").textContent = f.text;
      $("#focusDone").checked = f.done;
      $("#focusDisplay").classList.toggle("done", f.done);
    }
  }
  $("#focusInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.value.trim()) {
      store.set("mainFocus", { text: e.target.value.trim(), done: false, date: todayKey() });
      e.target.value = "";
      renderFocus();
    }
  });
  $("#focusDone").addEventListener("change", (e) => {
    const f = store.get("mainFocus");
    f.done = e.target.checked;
    store.set("mainFocus", f);
    renderFocus();
    if (f.done) toast("Nice work! 🎉");
  });
  $("#focusClear").addEventListener("click", () => { store.set("mainFocus", null); renderFocus(); });
  renderFocus();

  // ---------- quotes ----------
  const quotes = [
    ["The secret of getting ahead is getting started.", "Mark Twain"],
    ["It does not matter how slowly you go as long as you do not stop.", "Confucius"],
    ["Well done is better than well said.", "Benjamin Franklin"],
    ["We suffer more often in imagination than in reality.", "Seneca"],
    ["You have power over your mind, not outside events.", "Marcus Aurelius"],
    ["Nothing will work unless you do.", "Maya Angelou"],
    ["Simplicity is the ultimate sophistication.", "Leonardo da Vinci"],
    ["Little by little, one travels far.", "J.R.R. Tolkien"],
    ["Begin, be bold, and venture to be wise.", "Horace"],
    ["Energy and persistence conquer all things.", "Benjamin Franklin"],
    ["Where focus goes, energy flows.", "Tony Robbins"],
    ["Do what you can, with what you have, where you are.", "Theodore Roosevelt"],
    ["Quality is not an act, it is a habit.", "Aristotle"],
    ["The journey of a thousand miles begins with one step.", "Lao Tzu"],
    ["Focus on being productive instead of busy.", "Tim Ferriss"],
    ["Action is the foundational key to all success.", "Pablo Picasso"],
    ["Small deeds done are better than great deeds planned.", "Peter Marshall"],
    ["Dream big. Start small. Act now.", "Robin Sharma"],
    ["The best way out is always through.", "Robert Frost"],
    ["What we think, we become.", "Buddha"],
    ["Fall seven times, stand up eight.", "Japanese proverb"],
    ["Slow progress is still progress.", "Unknown"],
    ["You don't have to see the whole staircase, just take the first step.", "Martin Luther King Jr."],
    ["Discipline is choosing what you want most over what you want now.", "Abraham Lincoln (attributed)"],
    ["Make each day your masterpiece.", "John Wooden"],
    ["Waste no more time arguing what a good man should be. Be one.", "Marcus Aurelius"],
    ["He who has a why to live can bear almost any how.", "Friedrich Nietzsche"],
    ["The man who moves a mountain begins by carrying away small stones.", "Confucius"],
    ["Patience is bitter, but its fruit is sweet.", "Aristotle"],
    ["Luck is what happens when preparation meets opportunity.", "Seneca"],
    ["Stay hungry, stay foolish.", "Stewart Brand"],
    ["Either you run the day or the day runs you.", "Jim Rohn"],
  ];
  // a new quote every few minutes (Settings → New quote every …)
  let quoteIdx = -1, quoteTimer = null;
  function pickQuote() {
    const every = Math.max(1, +settings.quoteEvery || 10) * 60000;
    const slot = Math.floor(Date.now() / every);
    // spread the order so neighbouring slots don't give neighbouring quotes
    return (slot * 7 + 3) % quotes.length;
  }
  function renderQuote(animate) {
    const q = $("#quote");
    q.classList.toggle("hidden", !settings.showQuote);
    const idx = pickQuote();
    if (idx !== quoteIdx) {
      const [text, who] = quotes[idx];
      const put = () => { q.innerHTML = `“${escapeHtml(text)}”<cite>— ${escapeHtml(who)}</cite>`; q.classList.remove("q-out"); };
      if (animate && quoteIdx >= 0) { q.classList.add("q-out"); setTimeout(put, 500); } else put();
      quoteIdx = idx;
    }
    clearTimeout(quoteTimer);
    const every = Math.max(1, +settings.quoteEvery || 10) * 60000;
    quoteTimer = setTimeout(() => renderQuote(true), every - (Date.now() % every) + 50);
  }
  renderQuote();

  // ---------- audio context (shared) ----------
  let ctx = null;
  const getCtx = () => {
    if (!ctx || ctx.state === "closed") ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    return ctx;
  };
  // always play to the speakers/headphones you're using *now* (the audio engine otherwise sticks to the device it started on)
  const followDevice = () => { try { if (ctx && ctx.state !== "closed" && ctx.setSinkId) ctx.setSinkId("").catch(() => {}); } catch {} };
  navigator.mediaDevices?.addEventListener?.("devicechange", () => setTimeout(followDevice, 300));
  document.addEventListener("pointerdown", () => { if (ctx && ctx.state === "interrupted" || (ctx && ctx.state === "suspended" && document.querySelector(".sound.on"))) { try { ctx.resume(); } catch {} } }, true);

  // ---------- end-of-session sounds (all generated live, no audio files) ----------
  const endSounds = {
    none:     { name: "None" },
    airplane: { name: "Airplane chime" },
    train:    { name: "Train station" },
    marimba:  { name: "Marimba" },
    bell:     { name: "Temple bell" },
    bowl:     { name: "Singing bowl" },
    gong:     { name: "Gong" },
    harp:     { name: "Harp" },
    chime:    { name: "Soft chime" },
    birds:    { name: "Birdsong" },
    digital:  { name: "Digital beep" },
    kitchen:  { name: "Kitchen timer" },
  };
  function playSound(name, vol = settings.alarmVol) {
    if (!name || name === "none" || vol <= 0) return;
    const ac = getCtx(), t0 = ac.currentTime + 0.05;
    const out = ac.createGain(); out.gain.value = vol;
    // a little room reverb (feedback delay) for warmth
    const dly = ac.createDelay(); dly.delayTime.value = 0.12;
    const fb = ac.createGain(); fb.gain.value = 0.28;
    const wet = ac.createGain(); wet.gain.value = 0.35;
    out.connect(ac.destination); out.connect(dly); dly.connect(fb).connect(dly); dly.connect(wet).connect(ac.destination);
    const note = (f, t, dur, { type = "sine", gain = 0.3, attack = 0.005, partials = [[1, 1]], bend = 0 } = {}) => {
      partials.forEach(([ratio, amp]) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = type; o.frequency.setValueAtTime(f * ratio, t);
        if (bend) o.frequency.exponentialRampToValueAtTime(f * ratio * bend, t + dur);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain * amp, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
      });
    };
    const N = (n) => 440 * Math.pow(2, (n - 69) / 12); // midi → Hz
    switch (name) {
      case "airplane": // classic two-tone cabin "bing–bong"
        note(N(82), t0, 2.2, { partials: [[1, 1], [2, .25], [3, .08]], gain: .32 });
        note(N(78), t0 + .7, 2.6, { partials: [[1, 1], [2, .25], [3, .08]], gain: .32 }); break;
      case "train": // four-note station announcement jingle
        [72, 76, 79, 84].forEach((n, i) => note(N(n), t0 + i * .32, 1.6, { partials: [[1, 1], [4, .2], [10, .05]], gain: .26 }));
        note(N(60), t0 + 1.28, 2.4, { partials: [[1, .6], [2, .3]], gain: .18 }); break;
      case "marimba":
        [[76, 0], [79, .16], [84, .32], [79, .5], [88, .66]].forEach(([n, d]) => note(N(n), t0 + d, .9, { partials: [[1, 1], [4, .35], [9.2, .08]], gain: .3 })); break;
      case "bell":
        note(N(57), t0, 5, { partials: [[.5, .5], [1, 1], [1.19, .6], [1.56, .45], [2, .35], [2.51, .2], [3.01, .1]], gain: .22 }); break;
      case "bowl":
        note(528, t0, 7, { partials: [[1, 1], [1.004, .9], [2.71, .25], [5.4, .08]], gain: .2, attack: .08 }); break;
      case "gong":
        note(98, t0, 7, { partials: [[1, 1], [1.48, .6], [2.11, .5], [2.83, .35], [3.9, .2]], gain: .26, attack: .03, bend: .985 }); break;
      case "harp":
        [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84].forEach((n, i) => note(N(n), t0 + i * .07, 2.2, { type: "triangle", gain: .16 })); break;
      case "chime":
        [523.25, 659.25, 783.99].forEach((f, i) => note(f, t0 + i * .18, 1.5, { gain: .25 })); break;
      case "birds":
        for (let i = 0; i < 9; i++) { const b = 2600 + Math.random() * 1800, t = t0 + i * .14 + (i > 4 ? .4 : 0); note(b, t, .1, { gain: .14, bend: 1.35 }); } break;
      case "digital":
        for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) note(1046, t0 + r * .9 + i * .14, .08, { type: "square", gain: .08, attack: .002 }); break;
      case "kitchen":
        for (let i = 0; i < 22; i++) note(2900, t0 + i * .06, .05, { type: "triangle", gain: .12, attack: .002 }); break;
    }
  }
  function playEnd(mode) { playSound(settings.modeCfg[mode]?.sound); }

  // ---------- stats ----------
  const stats = Object.assign({ days: {}, totalSec: 0, history: [] }, store.get("stats", {}));
  stats.history = stats.history || [];
  const saveStats = () => store.set("stats", stats);
  const currentTag = () => settings.currentTag || "None";
  const tagColor = (name) => settings.tagList.find((t) => t.name === name)?.color || "rgba(255,255,255,.5)";
  function addFocusSeconds(sec) {
    const k = todayKey();
    stats.days[k] = stats.days[k] || { sec: 0, sessions: 0 };
    stats.days[k].sec += sec;
    stats.days[k].tags = stats.days[k].tags || {};
    const tag = currentTag();
    stats.days[k].tags[tag] = (stats.days[k].tags[tag] || 0) + sec;
    stats.totalSec += sec;
  }
  function logSession(sec) {
    if (sec < 60) return;
    stats.history.unshift({ t: Date.now(), sec: Math.round(sec), tag: currentTag(), text: $("#workingOn").value.trim() });
    stats.history = stats.history.slice(0, 50);
    saveStats();
  }
  function addSession() {
    const k = todayKey();
    stats.days[k] = stats.days[k] || { sec: 0, sessions: 0 };
    stats.days[k].sessions += 1;
    saveStats();
  }
  function streak() {
    let n = 0;
    const d = new Date();
    if (!(stats.days[todayKey(d)]?.sec >= 60)) d.setDate(d.getDate() - 1); // today not started yet: count from yesterday
    while (stats.days[todayKey(d)]?.sec >= 60) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  const fmtMin = (sec) => {
    const m = Math.round(sec / 60);
    return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
  };
  function renderStats() {
    const t = stats.days[todayKey()] || { sec: 0, sessions: 0 };
    $("#statToday").textContent = fmtMin(t.sec);
    $("#statSessions").textContent = t.sessions;
    $("#statTotal").textContent = (stats.totalSec / 3600).toFixed(1) + "h";
    const s = streak();
    $("#statStreak").textContent = s;
    const sb = $("#streakBadge"); if (sb) sb.textContent = `🔥 ${s}`;

    const days = [];
    for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
    const vals = days.map((d) => (stats.days[todayKey(d)]?.sec || 0) / 60);
    const max = Math.max(30, ...vals);
    $("#weekChart").innerHTML = days.map((d, i) => `
      <div class="col">
        <span class="val">${Math.round(vals[i])}m</span>
        <div class="bar" style="height:${(vals[i] / max) * 100}%"></div>
        <small>${d.toLocaleDateString(undefined, { weekday: "short" })}</small>
      </div>`).join("");

    const byTag = {};
    days.forEach((d) => {
      const tg = stats.days[todayKey(d)]?.tags || {};
      for (const [k, v] of Object.entries(tg)) byTag[k] = (byTag[k] || 0) + v;
    });
    const entries = Object.entries(byTag).filter(([, v]) => v >= 30).sort((a, b) => b[1] - a[1]);
    const tmax = Math.max(1, ...entries.map((e) => e[1]));
    $("#tagStats").innerHTML = entries.length ? entries.map(([k, v]) => `
      <div class="tag-row"><span><i class="kind-dot" style="background:${tagColor(k)}"></i> ${escapeHtml(k)}</span><div class="track"><div class="fill" style="width:${(v / tmax) * 100}%;background:${tagColor(k)}"></div></div><span>${fmtMin(v)}</span></div>`).join("")
      : `<p class="muted small">No tagged focus time yet.</p>`;

    $("#history").innerHTML = stats.history.length ? stats.history.slice(0, 15).map((h) => {
      const d = new Date(h.t);
      const when = d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      return `<li><span><span class="tag-chip" style="--tag:${tagColor(h.tag)}">${escapeHtml(h.tag)}</span>${escapeHtml(h.text || "Focus session")}</span><em>${fmtMin(h.sec)} · ${when}</em></li>`;
    }).join("") : `<li class="muted small">Finish a focus session to see it here.</li>`;
  }
  $("#resetStats").addEventListener("click", () => {
    if (!confirm("Reset all focus stats? This cannot be undone.")) return;
    stats.days = {}; stats.totalSec = 0; stats.history = []; saveStats(); renderStats();
  });
  renderStats();

  // ---------- timer ----------
  const timer = {
    mode: "focus",
    remaining: settings.focus * 60,
    total: settings.focus * 60,
    running: false,
    endAt: 0,
    lastTick: 0,
    session: store.get("sessionCount", 1),
    cycleDone: store.get("cycleDone", 0), // focus sessions finished since the last long break
    elapsed: store.get("cuElapsed", 0), base: 0, startedAt: 0, // count-up
    handle: null,
  };
  const modeLabels = { focus: "Focus", short: "Short break", long: "Long break" };
  const modeMsgs = { focus: "Let's get to work", short: "Breathe. Stretch. Hydrate.", long: "Take a real break, you earned it" };

  // one timer: focus + short/long breaks. It can count down (time left) or up (time spent).
  if (settings.timerType !== "pomodoro") { if (settings.timerType === "countdown") settings.countDir = settings.countDir || "down"; settings.timerType = "pomodoro"; }
  const ttype = () => settings.timerType || "pomodoro";
  function durationFor(mode) { return ttype() === "countdown" ? (+settings.countdownMin || 30) * 60 : settings[mode] * 60; }
  const fmtDur = (r) => r >= 3600 ? `${Math.floor(r / 3600)}:${pad(Math.floor(r / 60) % 60)}:${pad(r % 60)}` : `${pad(Math.floor(r / 60))}:${pad(r % 60)}`;
  let marks = store.get("cuMarks", []);

  // --- visual timer styles ---
  const C_GAUGE = 2 * Math.PI * 54, C_PIE = 2 * Math.PI * 28, DOTS = 60;
  $("#gaugeArc").style.strokeDasharray = C_GAUGE;
  $("#pieArc").style.strokeDasharray = `${C_PIE} ${C_PIE}`;
  $("#tvDots").innerHTML = Array.from({ length: DOTS }, () => "<i></i>").join("");
  $("#tvFlip").innerHTML = `<span class="fd"><span class="fh fu"><b></b></span><span class="fh fl"><b></b></span><span class="fh ff1"><b></b></span><span class="fh ff2"><b></b></span></span><span class="fd"><span class="fh fu"><b></b></span><span class="fh fl"><b></b></span><span class="fh ff1"><b></b></span><span class="fh ff2"><b></b></span></span><span class="fcolon"><i></i><i></i></span><span class="fd"><span class="fh fu"><b></b></span><span class="fh fl"><b></b></span><span class="fh ff1"><b></b></span><span class="fh ff2"><b></b></span></span><span class="fd"><span class="fh fu"><b></b></span><span class="fh fl"><b></b></span><span class="fh ff1"><b></b></span><span class="fh ff2"><b></b></span></span>`;
  let lastFlip = "";
  function renderVisual(text, frac) {
    const st = settings.timerStyle;
    if (st === "gauge") $("#gaugeArc").style.strokeDashoffset = C_GAUGE * (1 - frac);
    else if (st === "pie") $("#pieArc").style.strokeDasharray = `${C_PIE * frac} ${C_PIE}`;
    else if (st === "dots") {
      const lit = Math.ceil(frac * DOTS);
      $$("#tvDots i").forEach((d, i) => d.classList.toggle("on", i < lit));
    } else if (st === "flip") {
      const digits = text.replace(":", "");
      if (digits.length === 4 && digits !== lastFlip) {
        $$("#tvFlip .fd").forEach((el, i) => {
          if (lastFlip[i] === digits[i]) return;
          const nw = digits[i], ol = lastFlip[i];
          const [up, lo, f1, f2] = [".fu", ".fl", ".ff1", ".ff2"].map((c) => $(c + " b", el));
          clearTimeout(el._t);
          if (ol == null || document.hidden) { up.textContent = lo.textContent = f1.textContent = f2.textContent = nw; el.classList.remove("flip"); return; }
          // split-flap: the old top folds down, the new bottom lands
          f1.textContent = ol; f2.textContent = nw; up.textContent = nw; lo.textContent = ol;
          el.classList.remove("flip"); void el.offsetWidth; el.classList.add("flip");
          el._t = setTimeout(() => { lo.textContent = nw; el.classList.remove("flip"); }, 620);
        });
        lastFlip = digits;
      }
    }
  }
  function applyTimerStyle() {
    document.body.dataset.tstyle = settings.timerStyle;
    lastFlip = "";
    renderTimer();
  }

  function renderSessionDots() {
    const n = settings.interval, done = Math.min(timer.cycleDone, n);
    $("#sessionDots").innerHTML = Array.from({ length: n }, (_, i) =>
      `<i class="${i < done ? "done" : ""} ${i === done && timer.mode === "focus" ? "current" : ""}"></i>`).join("") +
      `<span>${done}/${n}</span>`;
  }

  function renderTimer() {
    document.body.dataset.ttype = ttype();
    $("#typePill").textContent = { countdown: "Countdown", countup: "Count-up" }[ttype()] || "";
    if (ttype() === "countup") {
      const r = Math.floor(timer.elapsed), text = fmtDur(r);
      $("#time").textContent = text;
      $("#progressBar").style.width = "0%";
      renderVisual(text, 1 - (timer.elapsed % 60) / 60);
      $("#startBtn .lbl").textContent = timer.running ? "Pause" : timer.elapsed > 0 ? "Resume" : "Start";
      $("#startBtn").classList.toggle("is-running", timer.running);
      document.body.dataset.mode = "focus";
      updateIsland(text);
      $("#sessionInfo").textContent = marks.length ? `${marks.length} mark${marks.length > 1 ? "s" : ""} · ${modeMsgs.focus}` : `Counting up · ${modeMsgs.focus}`;
      document.title = timer.running || timer.elapsed > 0 ? `${text} · Count-up` : "focuspace";
      return;
    }
    const up = settings.countDir === "up";
    const r = up ? Math.max(0, Math.min(timer.total, Math.floor(timer.total - timer.remaining))) : Math.max(0, Math.ceil(timer.remaining));
    const text = r >= 3600 ? `${Math.floor(r / 3600)}:${pad(Math.floor(r / 60) % 60)}:${pad(r % 60)}` : `${pad(Math.floor(r / 60))}:${pad(r % 60)}`;
    const frac = timer.total ? Math.max(0, timer.remaining) / timer.total : 1;
    $("#time").textContent = text;
    $("#progressBar").style.width = `${(1 - frac) * 100}%`;
    renderVisual(text, frac);
    $("#startBtn .lbl").textContent = timer.running ? "Pause" : timer.remaining < timer.total ? "Resume" : "Start";
    $("#startBtn").classList.toggle("is-running", timer.running);
    document.body.classList.toggle("timer-running", timer.running);
    $$(".modes .mode").forEach((b) => b.classList.toggle("active", b.dataset.mode === timer.mode));
    document.body.dataset.mode = timer.mode;
    placeThumb($(".modes"));
    updateIsland(text);
    renderSessionDots();
    const n = settings.interval;
    $("#sessionInfo").textContent = ttype() === "countdown" ? `Countdown · ${modeMsgs.focus}` : timer.mode === "focus"
      ? `Session ${Math.min(timer.cycleDone + 1, n)} of ${n} · ${modeMsgs.focus}`
      : modeMsgs[timer.mode];
    document.title = timer.running || timer.remaining < timer.total ? `${text} · ${modeLabels[timer.mode]}` : "focuspace";
  }

  function updateIsland(text) {
    const isl = $("#island");
    if (!isl) return;
    const active = timer.running;   // the tag + time pill on Home & Ambient only shows while the timer runs
    isl.classList.toggle("hidden", !active || document.body.dataset.view === "focus");
    isl.classList.toggle("running", timer.running);
    isl.classList.toggle("paused", !timer.running);
    if (text) $("#islandTime").textContent = text;
    $("#islandMode").textContent = (ttype() === "pomodoro" ? modeLabels[timer.mode] : ttype() === "countdown" ? "Countdown" : "Count-up") + (timer.mode === "focus" && settings.currentTag ? ` · ${settings.currentTag}` : "");
    isl.style.setProperty("--tag", settings.currentTag ? tagColor(settings.currentTag) : "var(--ui)");
  }

  function setMode(mode, autostart = false) {
    stopTimer();
    // a full cycle is done (all your sessions + the long break, or you skipped/left the long break): start again at 0/N
    if (mode === "focus" && timer.cycleDone >= (+settings.interval || 4)) { timer.cycleDone = 0; store.set("cycleDone", 0); }
    timer.mode = mode;
    timer.total = timer.remaining = durationFor(mode);
    renderTimer();
    if (autostart) startTimer();
  }

  function tick() {
    const now = Date.now();
    const delta = (now - timer.lastTick) / 1000;
    timer.lastTick = now;
    if (ttype() === "countup") {
      timer.elapsed = timer.base + (now - timer.startedAt) / 1000;
      addFocusSeconds(delta);
      if (Math.floor(now / 15000) !== Math.floor((now - delta * 1000) / 15000)) { saveStats(); store.set("cuElapsed", timer.elapsed); }
      renderTimer(); return;
    }
    if (timer.mode === "focus") {
      addFocusSeconds(delta);
      if (Math.floor(now / 15000) !== Math.floor((now - delta * 1000) / 15000)) saveStats();
    }
    timer.remaining = (timer.endAt - now) / 1000;
    if (timer.remaining <= 0) { timer.remaining = 0; complete(); return; }
    renderTimer();
  }

  function startTimer() {
    getCtx(); // unlock audio on user gesture
    timer.running = true;
    if (ttype() === "countup") { timer.startedAt = Date.now(); timer.base = timer.elapsed; }
    timer.endAt = Date.now() + timer.remaining * 1000;
    timer.lastTick = Date.now();
    clearInterval(timer.handle);
    timer.handle = setInterval(tick, 250);
    renderTimer();
  }
  function stopTimer() {
    if (timer.running) tick();
    timer.running = false;
    try { if (document.body.classList.contains("calm-idle") && document.body.dataset.view === "focus") calmExit(); } catch {}   // focus calm only while the timer runs
    if (ttype() === "countup") store.set("cuElapsed", timer.elapsed);
    clearInterval(timer.handle);
    saveStats();
    renderTimer();
  }

  function notify(title, body) {
    if (settings.notify && "Notification" in window && Notification.permission === "granted") {
      try { new Notification(title, { body }); } catch {}
    }
  }
  const saveCycle = () => { store.set("cycleDone", timer.cycleDone); store.set("sessionCount", timer.session); };

  function complete(skipped = false) {
    timer.running = false;
    clearInterval(timer.handle);
    if (!skipped) playEnd(timer.mode);
    if (ttype() === "countdown") {
      if (!skipped) { addSession(); celebrate(); toast("Time's up ⏰"); notify("Countdown finished", "Time's up."); }
      logSession(timer.total - Math.max(0, timer.remaining));
      saveStats(); renderStats(); setMode("focus"); return;
    }
    let next;
    if (timer.mode === "focus") {
      if (!skipped) addSession();
      logSession(timer.total - Math.max(0, timer.remaining));
      timer.cycleDone += 1;
      next = timer.cycleDone >= settings.interval ? "long" : "short";
      if (!skipped) {
        celebrate();
        toast(next === "long" ? "Cycle complete! Time for a long break 🌿" : "Session done! Take a short break ☕");
        notify("Focus session complete", next === "long" ? "Time for a long break." : "Time for a short break.");
      }
    } else {
      if (timer.mode === "long") timer.cycleDone = 0;
      timer.session += 1;
      next = "focus";
      if (!skipped) { toast("Break over. Back to focus ✨"); notify("Break is over", "Ready for the next session?"); }
    }
    saveCycle(); saveStats(); renderStats();
    if (window.FS?.inRoomTimer?.()) { renderTimer(); window.FS.onTimerComplete(timer.mode, skipped); return; }
    setMode(next, !!settings.modeCfg[next]?.auto);
  }

  // tell an open Room (if any) about timer changes the user made
  const timerState = () => ({ mode: timer.mode, running: timer.running, endAt: timer.endAt, remaining: Math.max(0, timer.remaining), total: timer.total, cycleDone: timer.cycleDone || 0 });
  const pushTimer = (action) => { if (ttype() === "pomodoro") window.FS?.onTimerAction?.(action, timerState()); };
  $("#startBtn").addEventListener("click", () => { timer.running ? stopTimer() : startTimer(); pushTimer(timer.running ? "start" : "pause"); });
  function resetSessions() {
    timer.cycleDone = 0; saveCycle();
    if (ttype() === "pomodoro" && timer.mode !== "focus") setMode("focus");
    renderTimer(); toast(`Sessions reset to 0/${settings.interval}`);
    pushTimer("reset");   // in a Room: the room's count resets too, so finishing a session doesn't bring the old number back
  }
  function resetCountup() {
    if (timer.running) stopTimer();
    if (timer.elapsed >= 60) { logSession(timer.elapsed); addSession(); saveStats(); renderStats(); }
    timer.elapsed = 0; timer.base = 0; marks = []; store.set("cuMarks", marks); store.set("cuElapsed", 0);
    renderMarks(); renderTimer();
  }
  let holdT = null, held = false;
  $("#resetBtn").addEventListener("pointerdown", () => {
    held = false; $("#resetBtn").classList.add("holding");
    holdT = setTimeout(() => { held = true; $("#resetBtn").classList.remove("holding"); resetSessions(); if (ttype() === "countup") resetCountup(); else setMode(ttype() === "pomodoro" ? "focus" : timer.mode); }, 700);
  });
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => $("#resetBtn").addEventListener(ev, () => { clearTimeout(holdT); $("#resetBtn").classList.remove("holding"); }));
  $("#resetBtn").addEventListener("click", () => {
    if (held) { held = false; return; }
    if (ttype() === "countup") { resetCountup(); return; }
    setMode(timer.mode); pushTimer("reset");
  });
  $("#resetSessions").addEventListener("click", resetSessions);
  // ---------- stopwatch (its own page in Focus: swipe right). Runs alongside the focus timer ----------
  const sw = Object.assign({ running: false, base: 0, startedAt: 0, marks: [], tenths: true, stats: false }, store.get("sw", {}));
  const saveSw = () => store.set("sw", sw);
  const swElapsed = () => sw.base + (sw.running ? (Date.now() - sw.startedAt) / 1000 : 0);
  const clockAt = (t) => new Date(t).toLocaleTimeString([], settings.h24 ? { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false } : { hour: "numeric", minute: "2-digit", second: "2-digit" });
  let swLoop = null, swLast = 0;
  function renderSw() {
    const e = swElapsed(), whole = Math.floor(e);
    $("#swTime").innerHTML = fmtDur(whole) + (sw.tenths ? `<small>.${Math.floor((e * 10) % 10)}</small>` : "");
    $("#swStart .lbl").textContent = sw.running ? "Pause" : e > 0 ? "Resume" : "Start";
    $("#swStart").classList.toggle("is-running", sw.running);
    $('.fp-dot[data-p="1"]')?.classList.toggle("live", sw.running);
  }
  function renderMarks() {
    const el = $("#swMarks");
    el.innerHTML = sw.marks.map((m, i) => {
      const prev = i ? sw.marks[i - 1].e : 0;
      return `<li><b>#${i + 1}</b><span class="mk-e">${fmtDur(Math.floor(m.e))}</span><span class="mk-d">+${fmtDur(Math.floor(m.e - prev))}</span><span class="mk-at">${clockAt(m.at)}</span></li>`;
    }).reverse().join("");
    el.classList.toggle("has", sw.marks.length > 0);
    $("#swInfo").textContent = sw.marks.length ? `${sw.marks.length} mark${sw.marks.length > 1 ? "s" : ""}` : "Runs on its own, even while your focus timer is going.";
  }
  function swTick() {
    const now = Date.now();
    // counts toward stats only if you asked for it, and not on top of a running focus session
    if (sw.stats && sw.running && !(timer.running && timer.mode === "focus")) addFocusSeconds((now - swLast) / 1000);
    swLast = now;
    renderSw();
  }
  function swStartLoop() { clearInterval(swLoop); swLast = Date.now(); if (sw.running) swLoop = setInterval(swTick, 100); }
  function swToggle() {
    if (sw.running) { sw.base = swElapsed(); sw.running = false; saveStats(); }
    else { sw.startedAt = Date.now(); sw.running = true; }
    saveSw(); swStartLoop(); renderSw();
  }
  function swReset() {
    if (sw.stats && swElapsed() >= 60) { logSession(swElapsed()); saveStats(); renderStats(); }
    Object.assign(sw, { running: false, base: 0, startedAt: 0, marks: [] }); saveSw(); swStartLoop(); renderSw(); renderMarks();
  }
  function addMark() {
    const e = swElapsed(); if (e <= 0) return;
    sw.marks.push({ e, at: Date.now() }); if (sw.marks.length > 99) sw.marks.shift();
    saveSw(); renderMarks(); $("#swMarks li")?.classList.add("new");
  }
  $("#swStart").addEventListener("click", swToggle);
  $("#swReset").addEventListener("click", swReset);
  $("#swMark").addEventListener("click", addMark);
  $("#swTenths").checked = sw.tenths; $("#swStats").checked = sw.stats;
  $("#swTenths").addEventListener("change", (e) => { sw.tenths = e.target.checked; saveSw(); renderSw(); });
  $("#swStats").addEventListener("change", (e) => { sw.stats = e.target.checked; saveSw(); });
  renderSw(); renderMarks(); swStartLoop();
  // pages: swipe, drag, dots or ← →
  let fpPage = 0;
  function setFocusPage(n) {
    fpPage = Math.max(0, Math.min(1, n));
    document.body.classList.toggle("sw-page", fpPage === 1);
    $$(".fp-dot").forEach((d) => d.classList.toggle("active", +d.dataset.p === fpPage));
  }
  // drag the little page switcher left / right to change page
  (() => {
    const nav = $(".fp-nav"); let x0 = null;
    nav.addEventListener("pointerdown", (e) => { x0 = e.clientX; nav.setPointerCapture?.(e.pointerId); });
    nav.addEventListener("pointermove", (e) => { if (x0 == null) return; const dx = e.clientX - x0; if (Math.abs(dx) > 18) { setFocusPage(fpPage + (dx < 0 ? 1 : -1)); x0 = null; nav.dataset.dragged = "1"; setTimeout(() => delete nav.dataset.dragged, 50); } });
    ["pointerup", "pointercancel"].forEach((t) => nav.addEventListener(t, () => { x0 = null; }));
  })();
  $(".fp-nav").addEventListener("click", (e) => {
    if ($(".fp-nav").dataset.dragged) return;
    const d = e.target.closest("[data-p]"); if (d) setFocusPage(+d.dataset.p);
  });
  let wheelX = 0, wheelT = 0;
  $(".view-focus").addEventListener("wheel", (e) => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    const now = Date.now(); if (now - wheelT > 400) wheelX = 0; wheelT = now;
    wheelX += e.deltaX;
    if (Math.abs(wheelX) > 80) { setFocusPage(fpPage + (wheelX > 0 ? 1 : -1)); wheelX = -9999 * Math.sign(wheelX); }
  }, { passive: true });
  let dragX = null;
  $(".view-focus").addEventListener("pointerdown", (e) => { if (e.target.closest("button, input, select, textarea, a, .tp-menu, .tag-menu, .marks")) return; dragX = e.clientX; });
  addEventListener("pointerup", (e) => { if (dragX === null) return; const dx = e.clientX - dragX; dragX = null; if (Math.abs(dx) > 70) setFocusPage(fpPage + (dx < 0 ? 1 : -1)); });
  // timer type (Settings)
  const typeHelp = { down: "Shows the time left: 25:00 → 0:00. Focus sessions and breaks work the same either way.", up: "Shows the time you've spent: 0:00 → 25:00. Focus sessions and breaks work the same either way." };
  function renderTypeTabs() {
    const dir = settings.countDir === "up" ? "up" : "down";
    $$("#typeTabs button").forEach((b) => b.classList.toggle("active", b.dataset.t === dir));
    $("#typeHelp").textContent = typeHelp[dir];
    $("#timerSettings").dataset.ttype = ttype();
    $("#cdMin").value = settings.countdownMin || 30;
    setTimeout(() => placeThumb($("#typeTabs")), 0);
  }
  function setTimerType(t) {
    if (t === ttype()) return;
    if (timer.running) stopTimer();
    settings.timerType = t; saveSettings();
    if (t === "countup") { timer.running = false; renderMarks(); renderTimer(); }
    else setMode("focus");
    renderTypeTabs();
  }
  $("#typeTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (!b) return; settings.countDir = b.dataset.t; saveSettings(); renderTypeTabs(); renderTimer(); });
  const setCd = (v) => { settings.countdownMin = Math.max(1, Math.min(600, Math.round(+v || 30))); saveSettings(); $("#cdMin").value = settings.countdownMin; if (ttype() === "countdown" && !timer.running) setMode("focus"); };
  $("#cdMin").addEventListener("change", (e) => setCd(e.target.value));
  $$("[data-cd]").forEach((b) => b.addEventListener("click", () => setCd((+settings.countdownMin || 30) + +b.dataset.cd)));
  $("#typePill").addEventListener("click", () => { openPanel("settingsPanel"); setTimeout(() => $("#timerSettings").scrollIntoView({ behavior: "smooth" }), 250); });
  renderTypeTabs();
  $("#skipBtn").addEventListener("click", () => {
    stopTimer();
    if (window.FS?.inRoomTimer?.()) { window.FS.onTimerComplete(timer.mode, true); return; }
    complete(true);
  });
  $$(".modes .mode").forEach((b) => b.addEventListener("click", () => { setMode(b.dataset.mode); pushTimer("mode"); }));

  // quick add minutes
  $$(".quick-add button").forEach((b) => b.addEventListener("click", () => {
    const add = +b.dataset.add * 60;
    timer.remaining += add;
    timer.total += add;
    if (timer.running) timer.endAt += add * 1000;
    renderTimer();
    pushTimer("add");
  }));

  // working on
  $("#workingOn").value = store.get("workingOn", "");

  // --- coloured tags ---
  function renderTagPill() {
    const t = settings.currentTag;
    $("#tagPillName").textContent = t || "Add a tag";
    $("#tagPill").classList.toggle("empty", !t);
    $("#tagPill").style.setProperty("--tag", t ? tagColor(t) : "rgba(255,255,255,.35)");
    $("#tagMenu").innerHTML =
      settings.tagList.map((tg) => `<button data-tag="${escapeHtml(tg.name)}" class="${tg.name === t ? "on" : ""}"><i style="background:${tg.color}"></i>${escapeHtml(tg.name)}${tg.name === t ? icon("check", "solid") : ""}</button>`).join("") +
      `<button data-tag="" class="${!t ? "on" : ""}"><i class="none"></i>No tag</button><hr /><button data-act="manage">${icon("tag")}Edit tags…</button>`;
    updateIsland();
  }
  $("#tagPill").addEventListener("click", (e) => { e.stopPropagation(); $("#tagMenu").classList.toggle("hidden"); });
  document.addEventListener("click", (e) => { if (!e.target.closest("#tagMenu")) $("#tagMenu").classList.add("hidden"); });
  $("#tagMenu").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    $("#tagMenu").classList.add("hidden");
    if (b.dataset.act === "manage") { openPanel("settingsPanel"); setTimeout(() => $("#tagSettings").scrollIntoView({ behavior: "smooth" }), 250); return; }
    settings.currentTag = b.dataset.tag; saveSettings(); renderTagPill();
  });
  renderTagPill();
  applyTimerStyle();

  // ---------- tasks (with subtasks + links) ----------
  let tasks = store.get("tasks", []).map((t) => ({ subs: [], link: "", open: true, ...t }));
  const saveTasks = () => store.set("tasks", tasks);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const URL_RE = /(https?:\/\/[^\s]+)/i;
  const hostOf = (l) => { try { return new URL(l).hostname.replace(/^www\./, ""); } catch { return l; } };
  let linkEditing = null;

  // "Read chapter 3 https://site.com" → text + link
  function splitLink(text) {
    const m = text.match(URL_RE);
    if (!m) return { text, link: "" };
    const rest = text.replace(m[0], "").replace(/\s{2,}/g, " ").trim();
    return { text: rest || hostOf(m[0]), link: m[0] };
  }

  // amounts: "12 / 20 slides" on a task or subtask; reaching the total ticks it off
  let goalEditing = null; // "taskId" or "taskId:subId"
  const goalOf = (t) => (t.goal && t.goal.total > 0 ? { ...t.goal, own: true } : null);   // only the amount you set on this task itself
  const goalChip = (g, small) => {
    if (!g) return "";
    const pct = Math.min(100, Math.round((g.done / g.total) * 100));
    return `<span class="goal ${small ? "sm" : ""} ${g.done >= g.total ? "full" : ""}">
      ${g.own !== false ? `<button type="button" data-act="gminus" aria-label="One less">−</button>` : ""}
      <span class="goal-bar"><i style="width:${pct}%"></i></span>
      <b data-act="goal">${g.done}/${g.total}</b>${g.unit ? `<em>${escapeHtml(g.unit)}</em>` : ""}
      ${g.own !== false ? `<button type="button" data-act="gplus" aria-label="One more">+</button>` : ""}</span>`;
  };
  // amount picker: tap what you're tracking, then tap − / + (no typing needed)
  const GOAL_UNITS = ["pages", "slides", "questions", "chapters", "problems", "videos", "cards", "lessons"];
  // a sensible starting amount for each kind of thing (you can still change it)
  const GOAL_START = { pages: 30, slides: 20, questions: 15, chapters: 3, problems: 10, videos: 5, cards: 50, lessons: 4 };
  const goalForm = (g) => {
    const unit = g ? (g.unit || "") : "pages", custom = unit && !GOAL_UNITS.includes(unit);
    const stepper = (name, val, label, min) => `<div class="gf-step"><small>${label}</small><div class="gf-num">
        <button type="button" data-gf="dec" data-n="${name}" aria-label="Less">−</button>
        <input type="number" inputmode="numeric" name="${name}" min="${min}" value="${val}" aria-label="${label}" />
        <button type="button" data-gf="inc" data-n="${name}" aria-label="More">+</button></div></div>`;
    return `<form class="goal-form v2" data-act="goalform">
      <label class="gf-cat"><small>What are you counting?</small>
        <select class="gf-unitsel" aria-label="What are you counting?">
          ${GOAL_UNITS.map((u) => `<option value="${u}" ${u === unit ? "selected" : ""}>${u[0].toUpperCase() + u.slice(1)}</option>`).join("")}
          <option value="__other" ${custom ? "selected" : ""}>Other…</option>
        </select></label>
      <input type="text" name="unit" class="gf-other ${custom ? "" : "hidden"}" maxlength="20" value="${escapeHtml(unit)}" placeholder="e.g. exercises" aria-label="What" />
      <div class="gf-steps">${stepper("total", g ? g.total : (GOAL_START[unit] || 10), "How many", 1)}${stepper("done", g ? g.done : 0, "Done so far", 0)}</div>
      <div class="gf-actions"><button class="btn primary small">Save</button>${g ? `<button type="button" class="link-btn" data-act="goalclear">Remove</button>` : `<button type="button" class="link-btn" data-gf="cancel">Cancel</button>`}</div></form>`;
  };
  document.addEventListener("change", (e) => {
    const sel = e.target.closest?.(".goal-form .gf-unitsel"); if (!sel) return;
    const f = sel.closest(".goal-form"), unitIn = f.querySelector("input[name=unit]"), tot = f.querySelector("input[name=total]"), done = f.querySelector("input[name=done]");
    if (sel.value === "__other") { if (GOAL_UNITS.includes(unitIn.value)) unitIn.value = ""; unitIn.classList.remove("hidden"); unitIn.focus(); }
    else {
      unitIn.value = sel.value; unitIn.classList.add("hidden");
      if (!tot.dataset.touched) { tot.value = GOAL_START[sel.value] || 10; if (+done.value > +tot.value) done.value = tot.value; }
    }
  });
  document.addEventListener("input", (e) => { if (e.target.matches?.(".goal-form input[name=total]")) e.target.dataset.touched = "1"; });
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".goal-form [data-gf]"); if (!b) return;
    if (b.dataset.n === "total") { const t = b.closest(".goal-form")?.querySelector("input[name=total]"); if (t) t.dataset.touched = "1"; }
    e.preventDefault(); e.stopPropagation();
    const f = b.closest(".goal-form"), kind = b.dataset.gf, unitIn = f.querySelector("input[name=unit]");
    if (kind === "unit" || kind === "other") {
      f.querySelectorAll(".gf-units button").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); });
      if (kind === "unit") { unitIn.value = b.dataset.u; unitIn.classList.add("hidden"); }
      else { if (GOAL_UNITS.includes(unitIn.value)) unitIn.value = ""; unitIn.classList.remove("hidden"); unitIn.focus(); }
    } else if (kind === "inc" || kind === "dec") {
      const inp = f.querySelector(`input[name=${b.dataset.n}]`), tot = +f.querySelector("input[name=total]").value || 1;
      let v = (+inp.value || 0) + (kind === "inc" ? 1 : -1);
      v = Math.max(+inp.min || 0, v); if (b.dataset.n === "done") v = Math.min(tot, v);
      inp.value = v;
      if (b.dataset.n === "total") { const d = f.querySelector("input[name=done]"); if (+d.value > v) d.value = v; }
    } else if (kind === "cancel") { goalEditing = null; renderTasks(); }
  }, true);
  // hold − / + to keep counting
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest(".goal-form [data-gf=inc], .goal-form [data-gf=dec]"); if (!b) return;
    let n = 0; const tick = () => { n++; if (n > 2) b.click(); };
    const iv = setInterval(tick, 110), stop = () => { clearInterval(iv); removeEventListener("pointerup", stop); removeEventListener("pointercancel", stop); };
    addEventListener("pointerup", stop); addEventListener("pointercancel", stop);
  });
  function stepGoal(t, st, d) {
    const it = st || t; if (!it.goal) return;
    it.goal.done = Math.max(0, Math.min(it.goal.total, it.goal.done + d));
    const full = it.goal.done >= it.goal.total;
    if (st) {
      const was = st.done; st.done = full;
      t.done = t.subs.length > 0 && t.subs.every((x) => x.done);
      if (full && !was) toast(`✓ ${st.text}`);
    } else {
      const was = t.done; t.done = full; if (full) t.subs.forEach((x) => (x.done = true));
      if (full && !was) { toast(`✓ Done: ${t.text} 🎉`); playSound("chime", Math.min(settings.alarmVol, 0.4)); celebrate(); }
    }
  }

  function renderTasks() {
    const list = $("#taskList");
    if (!tasks.length) {
      list.innerHTML = `<li class="empty">No tasks yet. Add one above.<br><span class="small">Tip: paste a link in a task to attach it.</span></li>`;
    } else {
      list.innerHTML = tasks.map((t) => {
        const doneSubs = t.subs.filter((s) => s.done).length;
        return `
        <li class="task ${t.done ? "done" : ""} ${t.open ? "open" : ""} ${store.get("curTask", null)?.id === t.id && !store.get("curTask", null)?.sid ? "now" : ""} ${store.get("curTask", null)?.id === t.id && store.get("curTask", null)?.sid ? "has-now" : ""}" data-id="${t.id}">
          <div class="task-row" draggable="${goalEditing === t.id || linkEditing === t.id ? "false" : "true"}">
            <span class="grip" title="Drag to reorder">${icon("dotssixvertical")}</span>
            <input type="checkbox" data-act="done" ${t.done ? "checked" : ""} aria-label="Done" />
            <div class="task-main">
              <span class="task-text" data-act="edit" title="Double-click to edit">${escapeHtml(t.text)}</span>
              ${(t.link || t.subs.length || goalOf(t)) ? `<div class="task-meta">
                ${goalChip(goalOf(t))}
                ${t.link ? `<a class="link-chip" href="${escapeHtml(t.link)}" target="_blank" rel="noopener">${icon("link")}<span>${escapeHtml(hostOf(t.link))}</span></a>` : ""}
                ${t.subs.length ? `<button class="sub-count" data-act="toggle">${icon("caretright", "caret")}${doneSubs}/${t.subs.length}</button>` : ""}
              </div>` : ""}
              ${linkEditing === t.id ? `<form class="link-form" data-act="linkform"><input type="text" inputmode="url" placeholder="https://…" value="${escapeHtml(t.link)}" /><button class="btn primary small">Save</button>${t.link ? `<button type="button" class="link-btn" data-act="unlink">Remove</button>` : ""}</form>` : ""}
            </div>
            <div class="task-actions">
              <button data-act="focuson" title="Focus on this">${icon("target")}</button>
              <button data-act="setgoal" title="${t.goal ? "Edit amount" : "Add an amount (pages, slides…)"}">${icon("pages")}</button>
              <button data-act="addsub" title="Add subtask">${icon("plus")}</button>
              <button data-act="link" title="${t.link ? "Edit link" : "Add link"}">${icon("link")}</button>
              <button data-act="del" title="Delete">${icon("trash")}</button>
            </div>
          </div>
          ${goalEditing === t.id ? goalForm(t.goal) : ""}
          ${t.open && (t.subs.length || t.adding) ? `<ul class="subtasks">
            ${t.subs.map((st) => `<li class="sub ${st.done ? "done" : ""} ${store.get("curTask", null)?.id === t.id && store.get("curTask", null)?.sid === st.id ? "now" : ""}" data-sid="${st.id}">
              <input type="checkbox" data-act="subdone" ${st.done ? "checked" : ""} aria-label="Done" />
              <div class="sub-main"><span class="sub-text" data-act="subedit">${escapeHtml(st.text)}</span>
              ${st.goal ? goalChip({ ...st.goal, own: true }, true) : ""}</div>
              <button data-act="focuson" class="sub-focus-btn" aria-label="Focus on this">${icon("target")}</button>
              <button data-act="subgoal" class="sub-goal-btn" title="${st.goal ? "Edit amount" : "Add an amount"}">${icon("pages")}</button>
              <button data-act="subdel" title="Delete">${icon("x")}</button>
              ${goalEditing === t.id + ":" + st.id ? goalForm(st.goal) : ""}</li>`).join("")}
            <li class="sub-add"><form data-act="subform"><input type="text" placeholder="Add a subtask…" maxlength="120" /></form></li>
          </ul>` : ""}
        </li>`;
      }).join("");
    }
    const left = tasks.filter((t) => !t.done).length;
    $("#taskCount").textContent = `${left} of ${tasks.length} left`;
    if (typeof renderWorking === "function" && document.getElementById("taskPick")) try { renderWorking(); } catch {}
    if (typeof renderFocusGoal === "function") try { renderFocusGoal(); } catch {}
  }

  $("#taskForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("#taskInput").value.trim();
    if (!v) return;
    const { text, link } = splitLink(v);
    tasks.push({ id: uid(), text, link, done: false, subs: [], open: true });
    $("#taskInput").value = "";
    saveTasks(); renderTasks();
  });

  $("#taskList").addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]"); if (!el) return;
    const li = e.target.closest(".task"); if (!li) return;
    const t = tasks.find((x) => x.id === li.dataset.id);
    const act = el.dataset.act;
    const sid = e.target.closest(".sub")?.dataset.sid;
    const st = sid && t.subs.find((x) => x.id === sid);
    if (act === "done") { t.done = el.checked; if (t.done) celebrate(); if (t.done) { t.subs.forEach((x) => { x.done = true; if (x.goal) x.goal.done = x.goal.total; }); if (t.goal) t.goal.done = t.goal.total; } }
    else if (act === "del") tasks = tasks.filter((x) => x !== t);
    else if (act === "toggle") t.open = !t.open;
    else if (act === "addsub") { t.open = true; t.adding = true; saveTasks(); renderTasks(); $(`.task[data-id="${t.id}"] .sub-add input`)?.focus(); return; }
    else if (act === "link") { linkEditing = linkEditing === t.id ? null : t.id; renderTasks(); $(`.task[data-id="${t.id}"] .link-form input`)?.focus(); return; }
    else if (act === "unlink") { t.link = ""; linkEditing = null; }
    else if (act === "setgoal" || (act === "goal" && !st)) { goalEditing = goalEditing === t.id ? null : t.id; renderTasks(); $(`.task[data-id="${t.id}"] .goal-form input[name=total]`)?.focus(); return; }
    else if (act === "subgoal" || (act === "goal" && st)) { const k = t.id + ":" + st.id; goalEditing = goalEditing === k ? null : k; renderTasks(); $(`.sub[data-sid="${st.id}"] .goal-form input[name=total]`)?.focus(); return; }
    else if (act === "gplus" || act === "gminus") stepGoal(t, st, act === "gplus" ? 1 : -1);
    else if (act === "goalclear") { if (st) delete st.goal; else delete t.goal; goalEditing = null; }
    else if (act === "subdone") { st.done = el.checked; if (st.goal && st.done) st.goal.done = st.goal.total; t.done = t.subs.length > 0 && t.subs.every((x) => x.done); }
    else if (act === "subdel") t.subs = t.subs.filter((x) => x !== st);
    else return;
    saveTasks(); renderTasks();
  });
  $("#taskList").addEventListener("submit", (e) => {
    e.preventDefault();
    const li = e.target.closest(".task"); const t = tasks.find((x) => x.id === li.dataset.id);
    if (e.target.dataset.act === "goalform") {
      const f = new FormData(e.target), total = Math.max(1, Math.round(+f.get("total") || 0));
      const done = Math.max(0, Math.min(total, Math.round(+f.get("done") || 0)));
      const sid = e.target.closest(".sub")?.dataset.sid, st = sid && t.subs.find((x) => x.id === sid);
      const it = st || t; it.goal = { total, done, unit: String(f.get("unit") || "").trim().slice(0, 20) };
      goalEditing = null; stepGoal(t, st, 0); saveTasks(); renderTasks(); return;
    }
    const input = $("input", e.target); const v = input.value.trim();
    if (e.target.dataset.act === "subform") {
      if (!v) return;
      t.subs.push({ id: uid(), text: v, done: false }); t.done = false; t.adding = true;
      saveTasks(); renderTasks(); $(`.task[data-id="${t.id}"] .sub-add input`)?.focus();
    } else if (e.target.dataset.act === "linkform") {
      t.link = v ? (/^https?:\/\//.test(v) ? v : "https://" + v) : "";
      linkEditing = null; saveTasks(); renderTasks();
    }
  });
  // double-click to edit a task or subtask inline
  $("#taskList").addEventListener("dblclick", (e) => {
    const span = e.target.closest('[data-act="edit"], [data-act="subedit"]'); if (!span) return;
    const li = span.closest(".task"); const t = tasks.find((x) => x.id === li.dataset.id);
    const st = span.dataset.act === "subedit" ? t.subs.find((x) => x.id === span.closest(".sub").dataset.sid) : null;
    span.contentEditable = "true"; span.focus();
    document.getSelection().selectAllChildren(span);
    const finish = () => {
      span.contentEditable = "false";
      const v = span.textContent.trim();
      if (v) { if (st) st.text = v; else { const sp = splitLink(v); t.text = sp.text; if (sp.link) t.link = sp.link; } }
      saveTasks(); renderTasks();
    };
    span.addEventListener("blur", finish, { once: true });
    span.addEventListener("keydown", (k) => { if (k.key === "Enter") { k.preventDefault(); span.blur(); } if (k.key === "Escape") { span.textContent = st ? st.text : t.text; span.blur(); } });
  });
  $("#clearDone").addEventListener("click", () => {
    tasks = tasks.filter((t) => !t.done);
    tasks.forEach((t) => (t.subs = t.subs.filter((s) => !s.done)));
    saveTasks(); renderTasks();
  });

  // drag to reorder (top-level tasks)
  let dragId = null;
  $("#taskList").addEventListener("dragstart", (e) => {
    const li = e.target.closest(".task"); if (!li) return;
    dragId = li.dataset.id; li.classList.add("dragging");
  });
  $("#taskList").addEventListener("dragend", (e) => { e.target.closest(".task")?.classList.remove("dragging"); });
  $("#taskList").addEventListener("dragover", (e) => {
    e.preventDefault();
    const over = e.target.closest(".task");
    if (!over || !dragId || over.dataset.id === dragId) return;
    const from = tasks.findIndex((t) => t.id === dragId);
    const to = tasks.findIndex((t) => t.id === over.dataset.id);
    const [moved] = tasks.splice(from, 1);
    tasks.splice(to, 0, moved);
    saveTasks(); renderTasks();
    $(`.task[data-id="${dragId}"]`)?.classList.add("dragging");
  });
  renderTasks();


  // ---------- "What are you working on?" = pick one of your tasks ----------
  let curTask = store.get("curTask", null); // { id, sid? }
  const wo = $("#workingOn");
  function findCur(ct = curTask) {
    if (!ct) return null;
    const t = tasks.find((x) => x.id === ct.id); if (!t) return null;
    if (ct.sid) { const st = t.subs.find((x) => x.id === ct.sid); return st ? { t, st, label: st.text, sub: t.text } : null; }
    return { t, label: t.text };
  }
  // the current task's amount, as a bar under the timer
  function renderFocusGoal() {
    const row = $("#focusGoal"); if (!row) return;
    const c = findCur();
    const g = c ? (c.st ? (c.st.goal ? { ...c.st.goal, own: true } : null) : goalOf(c.t)) : null;
    $("#taskCard").classList.toggle("has-goal", !!g);
    $("#taskCard").classList.toggle("full", !!g && g.done >= g.total);
    row.classList.toggle("hidden", !g);
    $("#tcAmount").textContent = g ? `${g.done} / ${g.total}${g.unit ? ` ${g.unit}` : ""}` : "";
    if (!g) return;
    const pct = Math.min(100, (g.done / g.total) * 100);
    row.innerHTML = `${g.own ? `<button data-fg="-1" aria-label="One less">−</button>` : ""}<span class="fg-bar"><i style="width:${pct}%"></i></span>${g.own ? `<button data-fg="1" aria-label="One more">+</button>` : ""}`;
  }
  $("#focusGoal").addEventListener("click", (e) => {
    const b = e.target.closest("[data-fg]"); if (!b) return;
    const c = findCur(); if (!c) return;
    stepGoal(c.t, c.st || null, +b.dataset.fg); saveTasks(); renderTasks();
  });
  // clicking anywhere on the task box (not just the text) starts typing / opens your task list
  $("#taskCard")?.addEventListener("click", (e) => {
    if (e.target.closest("button, input, a, .tp-menu, [data-fg]")) return;
    const w = $("#workingOn"); if (!w) return;
    w.focus(); try { w.dispatchEvent(new MouseEvent("click", { bubbles: true })); } catch {}
  });
  function renderWorking() {
    const c = findCur();
    const par = $("#tcParent");
    if (par) { par.textContent = c?.st ? c.t.text : ""; par.classList.toggle("hidden", !c?.st); $("#taskCard").classList.toggle("has-parent", !!c?.st); }
    if (curTask && !c) { curTask = null; store.set("curTask", null); }
    $("#taskPick").classList.toggle("has-task", !!c);
    if (c && document.activeElement !== wo) wo.value = c.label;
    if (!c && document.activeElement !== wo && !wo.value) wo.placeholder = tasks.some((t) => !t.done) ? "Pick a task, or type a new one" : "Type a task and press Enter";
    store.set("workingOn", wo.value);
  }
  function setCurrent(ct) {
    curTask = ct; store.set("curTask", ct);
    const c = findCur(); wo.value = c ? c.label : "";
    store.set("workingOn", wo.value);
    $("#tpMenu").classList.add("hidden");
    renderWorking(); renderTasks(); renderFocusGoal();
  }
  function openTaskMenu() {
    const q = wo.value.trim().toLowerCase();
    const c = findCur();
    const filter = c && c.label.toLowerCase() === q ? "" : q;
    const items = [];
    tasks.filter((t) => !t.done).forEach((t) => {
      const subs = t.subs.filter((st) => !st.done);
      const hit = (x) => !filter || x.toLowerCase().includes(filter);
      if (hit(t.text) || subs.some((st) => hit(st.text))) {
        items.push(`<button class="tp-item ${curTask?.id === t.id && !curTask.sid ? "on" : ""}" data-id="${t.id}"><i></i><span>${escapeHtml(t.text)}</span>${t.link ? icon("link", "tp-ic") : ""}</button>`);
        subs.filter((st) => hit(st.text) || hit(t.text)).forEach((st) => items.push(`<button class="tp-item sub ${curTask?.sid === st.id ? "on" : ""}" data-id="${t.id}" data-sid="${st.id}"><i></i><span>${escapeHtml(st.text)}</span></button>`));
      }
    });
    const typed = wo.value.trim();
    const exact = typed && tasks.some((t) => t.text.toLowerCase() === typed.toLowerCase());
    $("#tpMenu").innerHTML = (items.length ? `<h6>Your tasks</h6>` + items.join("") : `<p class="tp-empty">${tasks.some((t) => !t.done) ? "No matching tasks" : "No tasks yet"}</p>`) +
      (typed && !exact && !(c && c.label === typed) ? `<button class="tp-item add" data-add="1">${icon("plus")}<span>Add “${escapeHtml(typed)}” as a task</span></button>` : "") +
      (c ? `<button class="tp-item clear" data-clear="1"><span>Clear current task</span></button>` : "");
    $("#tpMenu").classList.remove("hidden");
  }
  function addTaskFromBox(text) {
    const { text: tx, link } = splitLink(text);
    const t = { id: uid(), text: tx, link, done: false, subs: [], open: true };
    tasks.push(t); saveTasks();
    setCurrent({ id: t.id });
    toast(`Added to your tasks: ${tx}`);
  }
  wo.addEventListener("focus", () => { wo.select(); openTaskMenu(); });
  wo.addEventListener("input", () => { store.set("workingOn", wo.value); openTaskMenu(); });
  wo.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { $("#tpMenu").classList.add("hidden"); wo.blur(); return; }
    if (e.key !== "Enter") return;
    e.preventDefault();
    const typed = wo.value.trim(); if (!typed) { setCurrent(null); wo.blur(); return; }
    const first = $("#tpMenu .tp-item[data-id]");
    const exact = tasks.find((t) => !t.done && t.text.toLowerCase() === typed.toLowerCase());
    if (exact) setCurrent({ id: exact.id });
    else if (first && !$("#tpMenu .tp-item.add")) setCurrent({ id: first.dataset.id, sid: first.dataset.sid });
    else addTaskFromBox(typed);
    wo.blur();
  });
  wo.addEventListener("blur", () => setTimeout(() => {
    if (document.activeElement === wo) return;
    $("#tpMenu").classList.add("hidden");
    const c = findCur();
    if (c && wo.value.trim() !== c.label) wo.value = c.label; // keep showing the chosen task
    if (!wo.value.trim() && curTask) setCurrent(null);
  }, 150));
  $("#tpMenu").addEventListener("mousedown", (e) => e.preventDefault()); // keep focus while clicking
  $("#tpMenu").addEventListener("click", (e) => {
    const b = e.target.closest(".tp-item"); if (!b) return;
    if (b.dataset.add) addTaskFromBox(wo.value.trim());
    else if (b.dataset.clear) { setCurrent(null); wo.value = ""; }
    else setCurrent({ id: b.dataset.id, sid: b.dataset.sid || undefined });
    wo.blur();
  });
  $("#tpDone").addEventListener("click", () => {
    const c = findCur(); if (!c) return;
    if (c.st) { c.st.done = true; c.t.done = c.t.subs.every((x) => x.done); } else { c.t.done = true; c.t.subs.forEach((x) => (x.done = true)); }
    saveTasks(); toast(`✓ Done: ${c.label}`); playSound("chime", Math.min(settings.alarmVol, 0.4)); celebrate();
    setCurrent(null); wo.value = ""; renderTasks();
    setTimeout(() => { if (tasks.some((t) => !t.done)) { wo.focus(); } }, 400);
  });
  // "Focus on this" from the Tasks panel
  $("#taskList").addEventListener("click", (e) => {
    const b = e.target.closest('[data-act="focuson"]'); if (!b) return;
    e.stopPropagation();
    const id = b.closest(".task").dataset.id, sid = b.closest(".sub")?.dataset.sid;
    setCurrent(sid ? { id, sid } : { id }); closePanels(); setView("focus");
  }, true);
  renderWorking(); renderFocusGoal();

  // ---------- focuspace menu (click the name) ----------
  const MENU = [
    { panel: "tasksPanel", label: "Tasks", key: "T", ic: "tasks" },
    { panel: "calendarPanel", label: "Calendar", key: "C", ic: "calendar" },
    { panel: "soundsPanel", label: "Ambient sounds", key: "S", ic: "sounds" },
    { btn: "#ytAppBtn", label: "Music apps", ic: "yt" },
    { panel: "statsPanel", label: "Stats", ic: "stats" },
    { sep: true },
    { panel: "themesPanel", label: "Backgrounds", key: "B", ic: "bg" },
    { panel: "settingsPanel", label: "Settings", ic: "settings" },
  ];
  const menuIcon = (m) => {
    const src = m.btn ? $(m.btn) : $(`.cbtn[data-panel="${m.panel}"]`);
    return src?.querySelector("svg")?.outerHTML || "";
  };
  function renderBrandMenu() {
    let i = 0;
    $("#brandMenu").innerHTML = MENU.filter((m) => !m.needs || document.body.classList.contains(m.needs)).map((m) => m.sep ? `<hr>` :
      `<button class="bm-item" role="menuitem" style="--i:${i++}" ${m.panel ? `data-panel-open="${m.panel}"` : `data-btn="${m.btn}"`}>${menuIcon(m)}<span>${m.label}</span>${m.key ? `<kbd>${m.key}</kbd>` : ""}</button>`).join("");
  }
  function toggleBrandMenu(open) {
    const menu = $("#brandMenu"), btn = $("#brandBtn");
    open = open ?? menu.classList.contains("hidden");
    if (open) { renderBrandMenu(); menu.classList.remove("hidden", "closing"); }
    else if (!menu.classList.contains("hidden")) { menu.classList.add("closing"); setTimeout(() => menu.classList.add("hidden"), 180); }
    btn.setAttribute("aria-expanded", open); document.body.classList.toggle("brand-open", open);
  }
  $("#brandBtn").addEventListener("click", (e) => { e.stopPropagation(); toggleBrandMenu(); });
  $("#brandMenu").addEventListener("click", (e) => {
    const b = e.target.closest(".bm-item"); if (!b) return;
    toggleBrandMenu(false);
    if (b.dataset.panelOpen) openPanel(b.dataset.panelOpen); else $(b.dataset.btn)?.click();
  });
  document.addEventListener("click", (e) => { if (!e.target.closest("#brandWrap")) toggleBrandMenu(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") toggleBrandMenu(false); });

  // ---------- ambient sounds (generated with Web Audio) ----------
  function noiseBuffer(ac, type, seconds = 6) {
    const len = ac.sampleRate * seconds;
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        if (type === "white") d[i] = w * 0.5;
        else if (type === "pink") {
          b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
          b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
          b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
          d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
        } else if (type === "brown") {
          last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5;
        } else if (type === "crackle") {
          last = (last + 0.02 * w) / 1.02;
          let v = last * 1.2;
          if (Math.random() < 0.0004) b0 = (Math.random() * 0.8 + 0.2) * (Math.random() < 0.5 ? -1 : 1);
          b0 *= 0.985; v += b0 * (Math.random() * 2 - 1);
          d[i] = v;
        }
      }
      // crossfade edges so the loop is seamless
      const fade = Math.floor(ac.sampleRate * 0.05);
      for (let i = 0; i < fade; i++) { const g = i / fade; d[i] *= g; d[len - 1 - i] *= g; }
    }
    return buf;
  }

  function lfo(ac, target, freq, depth, base) {
    const o = ac.createOscillator(); const g = ac.createGain();
    o.frequency.value = freq; g.gain.value = depth;
    target.value = base;
    o.connect(g).connect(target); o.start();
    return o;
  }

  // continuous filtered noise bed; returns the source so it can be stopped
  const bufCache = {};
  function bed(ac, out, type, filter, freq, vol, q = 1) {
    const s = ac.createBufferSource();
    s.buffer = bufCache[type] || (bufCache[type] = noiseBuffer(ac, type));
    s.loop = true;
    const f = ac.createBiquadFilter(); f.type = filter; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); g.gain.value = vol;
    s.connect(f).connect(g).connect(out); s.start();
    return s;
  }
  // short pitched blip
  function tone(ac, out, f1, f2, t, dur, vol, type) {
    const o = ac.createOscillator(); const g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }
  // short filtered noise click/scratch
  function burst(ac, out, t, dur, vol, freq) {
    const s = ac.createBufferSource();
    s.buffer = bufCache.white || (bufCache.white = noiseBuffer(ac, "white"));
    const f = ac.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 1.5;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random() * 4); s.stop(t + dur + 0.02);
  }
  // run fn at random intervals; returns an object with stop()
  function every(minMs, maxMs, fn) {
    let id;
    const loop = () => { fn(); id = setTimeout(loop, minMs + Math.random() * (maxMs - minMs)); };
    id = setTimeout(loop, Math.random() * minMs);
    return { stop: () => clearTimeout(id) };
  }

  // Each builder connects its sources to `out` and returns things with a stop() method
  const soundDefs = [
    { id: "rain", icon: "🌧", name: "Rain", build(ac, out) {
      // two layers crossfaded by the rain level: soft patter and heavy roar
      const light = ac.createGain(); const heavy = ac.createGain();
      light.connect(out); heavy.connect(out);
      const a = bed(ac, light, "pink", "highpass", 1200, 0.55);
      const b = bed(ac, heavy, "pink", "lowpass", 6000, 0.7);
      const c = bed(ac, heavy, "brown", "lowpass", 700, 0.9);
      const drops = every(20, 90, () => {
        if (Math.random() < 0.25 + 0.6 * (1 - settings.rainLevel))
          burst(ac, light, ac.currentTime, 0.02 + Math.random() * 0.03, 0.12 + Math.random() * 0.15, 2500 + Math.random() * 4000);
      });
      rainCtl = (lvl) => {
        light.gain.setTargetAtTime(0.5 + 0.5 * (1 - lvl), ac.currentTime, 0.4);
        heavy.gain.setTargetAtTime(Math.pow(lvl, 1.4) * 1.1, ac.currentTime, 0.4);
      };
      rainCtl(settings.rainLevel);
      return [a, b, c, drops, { stop: () => { rainCtl = null; } }];
    }, extra: true },
    { id: "storm", icon: "⛈", name: "Thunderstorm", build(ac, out) {
      const s = ac.createBufferSource(); s.buffer = noiseBuffer(ac, "brown", 8); s.loop = true;
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 400;
      const g = ac.createGain(); const o = lfo(ac, g.gain, 0.05, 0.6, 0.7);
      const r = ac.createBufferSource(); r.buffer = noiseBuffer(ac, "white"); r.loop = true;
      const rhp = ac.createBiquadFilter(); rhp.type = "highpass"; rhp.frequency.value = 1500;
      const rg = ac.createGain(); rg.gain.value = 0.35;
      s.connect(lp).connect(g).connect(out); r.connect(rhp).connect(rg).connect(out);
      s.start(); r.start(); return [s, r, o];
    } },
    { id: "waves", icon: "🌊", name: "Ocean waves", build(ac, out) {
      const s = ac.createBufferSource(); s.buffer = noiseBuffer(ac, "pink"); s.loop = true;
      const lp = ac.createBiquadFilter(); lp.type = "lowpass";
      const g = ac.createGain();
      const o1 = lfo(ac, g.gain, 0.09, 0.45, 0.5);
      const o2 = lfo(ac, lp.frequency, 0.09, 600, 900);
      s.connect(lp).connect(g).connect(out); s.start(); return [s, o1, o2];
    } },
    { id: "wind", icon: "🍃", name: "Wind", build(ac, out) {
      const s = ac.createBufferSource(); s.buffer = noiseBuffer(ac, "pink"); s.loop = true;
      const bp = ac.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 1.2;
      const o = lfo(ac, bp.frequency, 0.13, 350, 600);
      const g = ac.createGain(); const o2 = lfo(ac, g.gain, 0.07, 0.3, 0.8);
      s.connect(bp).connect(g).connect(out); s.start(); return [s, o, o2];
    } },
    { id: "fire", icon: "🔥", name: "Fireplace", build(ac, out) {
      const s = ac.createBufferSource(); s.buffer = noiseBuffer(ac, "crackle", 8); s.loop = true;
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 3000;
      s.connect(lp).connect(out); s.start(); return [s];
    } },
    { id: "stream", icon: "💧", name: "Stream", build(ac, out) {
      const s = ac.createBufferSource(); s.buffer = noiseBuffer(ac, "white"); s.loop = true;
      const bp = ac.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 0.8;
      const o = lfo(ac, bp.frequency, 0.7, 500, 1800);
      const g = ac.createGain(); g.gain.value = 0.6;
      s.connect(bp).connect(g).connect(out); s.start(); return [s, o];
    } },
    { id: "birds", icon: "🐦", name: "Birds", build(ac, out) {
      const amb = bed(ac, out, "pink", "bandpass", 3000, 0.05);
      const ev = every(400, 2200, () => {
        const t = ac.currentTime; const base = 2200 + Math.random() * 2200; const n = 1 + Math.floor(Math.random() * 4);
        for (let i = 0; i < n; i++) {
          const s = t + i * (0.09 + Math.random() * 0.06);
          tone(ac, out, base * (0.9 + Math.random() * 0.3), base * (1.2 + Math.random() * 0.4), s, 0.07 + Math.random() * 0.06, 0.12, "sine");
        }
      });
      return [amb, ev];
    } },
    { id: "night", icon: "🌙", name: "Night crickets", build(ac, out) {
      const amb = bed(ac, out, "brown", "lowpass", 300, 0.4);
      const ev = every(250, 900, () => {
        const t = ac.currentTime; const f = 4200 + Math.random() * 600;
        for (let i = 0; i < 3; i++) tone(ac, out, f, f, t + i * 0.045, 0.03, 0.05, "sine");
      });
      return [amb, ev];
    } },
    { id: "drops", icon: "💦", name: "Water drops", build(ac, out) {
      const ev = every(150, 900, () => {
        const f = 900 + Math.random() * 1400;
        tone(ac, out, f * 1.6, f, ac.currentTime, 0.12, 0.18, "sine");
      });
      return [ev];
    } },
    { id: "bubbles", icon: "🫧", name: "Bubbles", build(ac, out) {
      const amb = bed(ac, out, "brown", "lowpass", 500, 0.3);
      const ev = every(60, 400, () => {
        const f = 300 + Math.random() * 700;
        tone(ac, out, f, f * 2.2, ac.currentTime, 0.06, 0.12, "sine");
      });
      return [amb, ev];
    } },
    { id: "cafe", icon: "☕", name: "Coffee shop", build(ac, out) {
      const murmur = bed(ac, out, "pink", "bandpass", 500, 0.6, 0.6);
      const ev = every(1500, 6000, () => {
        const f = 2500 + Math.random() * 2500;
        tone(ac, out, f, f, ac.currentTime, 0.4, 0.04, "triangle");
        tone(ac, out, f * 1.5, f * 1.5, ac.currentTime, 0.3, 0.02, "sine");
      });
      return [murmur, ev];
    } },
    { id: "city", icon: "🏙", name: "City", build(ac, out) {
      const s = ac.createBufferSource(); s.buffer = noiseBuffer(ac, "brown", 8); s.loop = true;
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 700;
      const g = ac.createGain(); const o = lfo(ac, g.gain, 0.12, 0.25, 0.7);
      s.connect(lp).connect(g).connect(out); s.start();
      const ev = every(5000, 14000, () => {
        const f = 380 + Math.random() * 120;
        tone(ac, out, f, f, ac.currentTime, 0.35, 0.03, "sawtooth");
      });
      return [s, o, ev];
    } },
    { id: "train", icon: "🚆", name: "Train", build(ac, out) {
      const rumble = bed(ac, out, "brown", "lowpass", 250, 0.8);
      let n = 0;
      const ev = every(260, 260, () => {
        n++; if (n % 4 === 2 || n % 4 === 0) return;
        burst(ac, out, ac.currentTime, 0.05, 0.35, 1500);
      });
      return [rumble, ev];
    } },
    { id: "plane", icon: "✈", name: "Airplane cabin", build(ac, out) {
      const a = bed(ac, out, "brown", "lowpass", 450, 0.9);
      const b = bed(ac, out, "pink", "bandpass", 180, 0.3, 2);
      return [a, b];
    } },
    { id: "keyboard", icon: "⌨", name: "Keyboard", build(ac, out) {
      const ev = every(70, 260, () => {
        if (Math.random() < 0.08) return; // small pauses
        burst(ac, out, ac.currentTime, 0.025, 0.4, 2500 + Math.random() * 2000);
      });
      return [ev];
    } },
    { id: "pencil", icon: "✏", name: "Pencil writing", build(ac, out) {
      const ev = every(120, 500, () => {
        burst(ac, out, ac.currentTime, 0.08 + Math.random() * 0.2, 0.12, 4000 + Math.random() * 2000);
      });
      return [ev];
    } },
    { id: "brown", icon: "🟤", name: "Brown noise", build(ac, out) {
      const s = ac.createBufferSource(); s.buffer = noiseBuffer(ac, "brown"); s.loop = true;
      s.connect(out); s.start(); return [s];
    } },
    { id: "pink", icon: "🌸", name: "Pink noise", build(ac, out) {
      const s = ac.createBufferSource(); s.buffer = noiseBuffer(ac, "pink"); s.loop = true;
      s.connect(out); s.start(); return [s];
    } },
    { id: "white", icon: "⚪", name: "White noise", build(ac, out) {
      const s = ac.createBufferSource(); s.buffer = noiseBuffer(ac, "white"); s.loop = true;
      const g = ac.createGain(); g.gain.value = 0.4;
      s.connect(g).connect(out); s.start(); return [s];
    } },
  ];

  let rainCtl = null;
  const rainNames = ["Drizzle", "Light rain", "Rain", "Heavy rain", "Downpour"];
  function setRainLevel(v) {
    settings.rainLevel = v; saveSettings();
    if (rainCtl) rainCtl(v);
    const label = rainNames[Math.min(4, Math.floor(v * 5))];
    $$(".rain-level").forEach((el) => { el.value = v; });
    $$(".rain-label").forEach((el) => { el.textContent = label; });
  }

  const soundVols = store.get("soundVols", {});
  const active = {}; // id -> { gain, nodes }
  let master = null;
  const getMaster = () => {
    const ac = getCtx();
    if (!master) { master = ac.createGain(); master.gain.value = +$("#masterVol").value; master.connect(ac.destination); }
    return master;
  };

  // a fresh audio engine if the old one got stuck (and nothing is playing on it)
  async function healAudio() {
    if (Object.keys(active).length) { followDevice(); return; }
    if (ctx && ctx.state !== "closed") {
      followDevice();
      try { await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 400))]); } catch {}
      if (ctx.state === "running") return;
      try { ctx.close(); } catch {}
    }
    ctx = null; master = null; getCtx(); followDevice();
  }
  // iPhone/iPad: web sound is muted by the ring/silent switch unless the page is treated as "media playback".
  // Playing a tiny silent <audio> loop (started by your tap) and asking for the playback session fixes that.
  let unlockEl = null;
  function unlockAudio() {
    try { if (navigator.audioSession) navigator.audioSession.type = "playback"; } catch {}
    try {
      if (!unlockEl) {
        // 0.1 s of silence as a WAV, made on the spot
        const n = 4410, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
        w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
        v.setUint32(24, 44100, true); v.setUint32(28, 88200, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
        unlockEl = new Audio(URL.createObjectURL(new Blob([b], { type: "audio/wav" })));
        unlockEl.loop = true; unlockEl.setAttribute("playsinline", ""); unlockEl.volume = 0.01;
      }
      unlockEl.play().catch(() => {});
    } catch {}
  }
  function toggleSound(def, row) {
    // everything here runs inside your tap, which is the only moment browsers allow sound to start
    if (!active[def.id] && !Object.keys(active).length) {
      unlockAudio();
      if (ctx && ctx.state !== "running" && ctx.state !== "closed") {
        // a stuck engine: replace it right now (not after a delay, or the new one would start muted)
        try { ctx.close(); } catch {}
        ctx = null; master = null;
      }
      getCtx(); followDevice();
    }
    startSound(def, row);
    if (!Object.keys(active).length && unlockEl) { try { unlockEl.pause(); } catch {} }
  }
  function startSound(def, row) {
    if (active[def.id]) {
      const { gain, nodes } = active[def.id];
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      setTimeout(() => { nodes.forEach((n) => { try { n.stop(); } catch {} }); gain.disconnect(); }, 800);
      delete active[def.id];
      row.classList.remove("on");
    } else {
      const ac = getCtx();
      const gain = ac.createGain();
      gain.gain.value = 0;
      gain.connect(getMaster());
      const nodes = def.build(ac, gain);
      gain.gain.setTargetAtTime(soundVols[def.id] ?? 0.5, ac.currentTime, 0.3);
      active[def.id] = { gain, nodes };
      row.classList.add("on");
    }
    $('[data-panel="soundsPanel"]').classList.toggle("playing", Object.keys(active).length > 0);
  }

  // line icons for each sound (24×24, drawn with strokes)
  const SND_IC = {
    rain: '<path d="M7 15a4 4 0 1 1 .9-7.9A5.5 5.5 0 0 1 18.5 9 3.5 3.5 0 0 1 18 16H7"/><path d="M8 19l-1 2M12 19l-1 2M16 19l-1 2"/>',
    storm: '<path d="M7 14a4 4 0 1 1 .9-7.9A5.5 5.5 0 0 1 18.5 8 3.5 3.5 0 0 1 18 15h-1"/><path d="M12 12l-2 4h4l-2 5"/>',
    waves: '<path d="M2 15c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2"/><path d="M2 19c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2"/><path d="M5 10c1-3 4-5 7-5"/>',
    wind: '<path d="M3 9h11a3 3 0 1 0-3-3"/><path d="M3 15h15a3 3 0 1 1-3 3"/><path d="M3 12h7"/>',
    fire: '<path d="M12 21c-3.9 0-7-2.7-7-6.5C5 10 9 8 9.5 3c3 2 4.5 4.5 4.5 7 1-.6 1.6-1.7 1.8-2.8 1.9 1.7 3.2 4 3.2 6.8 0 3.8-3.1 7-7 7z"/><path d="M12 21c-1.7 0-3-1.2-3-2.9 0-1.9 1.6-2.6 2.2-4.6 1.6 1 3.8 2.6 3.8 4.6 0 1.7-1.3 2.9-3 2.9z"/>',
    stream: '<path d="M12 3s6 6.4 6 11a6 6 0 0 1-12 0c0-4.6 6-11 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
    birds: '<path d="M3 11c2-2 4.5-2 6 0 1.5-2 4-2 6 0"/><path d="M11 17c1.5-1.5 3.5-1.5 5 0 1.2-1.5 3-1.5 4.5 0"/><path d="M14 6c1.2-1.2 2.8-1.2 4 0"/>',
    night: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/><path d="M17 4v3M15.5 5.5h3"/>',
    drops: '<path d="M8 4s4 4.3 4 7.5a4 4 0 0 1-8 0C4 8.3 8 4 8 4z"/><path d="M17 11s3 3.2 3 5.5a3 3 0 0 1-6 0c0-2.3 3-5.5 3-5.5z"/>',
    bubbles: '<circle cx="9" cy="14" r="5"/><circle cx="17" cy="7" r="3"/><circle cx="18.5" cy="16.5" r="1.8"/><path d="M7 12a2.5 2.5 0 0 1 2-1.5"/>',
    cafe: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9z"/><path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M8 3c-1 1 1 2 0 3M12 3c-1 1 1 2 0 3"/>',
    city: '<path d="M3 21V10l5-3v14M8 21V4l7 3v14M15 21v-9h6v9M2 21h20"/><path d="M11 10v1M11 14v1M18 15v1"/>',
    train: '<rect x="5" y="3" width="14" height="13" rx="3"/><path d="M5 11h14M9 20l-2 2M15 20l2 2M8.5 16v.5M15.5 16v.5"/>',
    plane: '<path d="M10 14l-7 2v-2l7-5V4.5a2 2 0 0 1 4 0V9l7 5v2l-7-2v4l2.5 2v1.5L12 20l-4.5 1.5V20L10 18v-4z"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M6 14h.01M18 14h.01M9 14h6"/>',
    pencil: '<path d="M4 20l1.2-4.6L15.8 4.8a2 2 0 0 1 2.9 0l.5.5a2 2 0 0 1 0 2.9L8.6 18.8 4 20z"/><path d="M14 6.5l3.5 3.5"/>',
    brown: '<path d="M2 12c1.5-3 3-3 4.5 0s3 3 4.5 0 3-3 4.5 0 3 3 4.5 0"/>',
    pink: '<path d="M2 12c1-2 2-2 3 0s2 2 3 0 2-2 3 0 2 2 3 0 2-2 3 0 2 2 3 0 2-2 2-2"/>',
    white: '<path d="M3 12h1l1-4 1.5 8L8 9l1.5 6 1.5-9 1.5 12 1.5-8 1.5 5 1.5-6 1.5 4 1-2h1"/>',
  };
  $("#soundList").innerHTML = soundDefs.map((d) => `
    <div class="sound" data-id="${d.id}" role="button" tabindex="0" aria-pressed="false" aria-label="${d.name}">
      <button class="snd-ic" title="Play / stop" tabindex="-1"><svg viewBox="0 0 24 24" aria-hidden="true">${SND_IC[d.id] || ""}</svg></button>
      <b>${d.name}</b>
      <span class="snd-wave" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <input type="range" min="0" max="1" step="0.01" value="${soundVols[d.id] ?? 0.5}" aria-label="${d.name} volume" />
      ${d.extra ? `<div class="rain-ctl"><span>Light</span><input class="rain-level" type="range" min="0" max="1" step="0.01" aria-label="Rain strength" /><span>Heavy</span></div>` : ""}
    </div>`).join("");
  $$(".rain-level").forEach((el) => el.addEventListener("input", (e) => setRainLevel(+e.target.value)));
  setRainLevel(settings.rainLevel);
  $$(".sound").forEach((row) => {
    const def = soundDefs.find((d) => d.id === row.dataset.id);
    // tap anywhere on the tile (not the sliders) to start or stop it
    row.addEventListener("click", (e) => { if (e.target.closest("input, .rain-ctl")) return; toggleSound(def, row); row.setAttribute("aria-pressed", row.classList.contains("on")); });
    row.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target === row) { e.preventDefault(); toggleSound(def, row); } });
    $("input", row).addEventListener("input", (e) => {
      soundVols[def.id] = +e.target.value;
      store.set("soundVols", soundVols);
      if (active[def.id]) active[def.id].gain.gain.setTargetAtTime(+e.target.value, ctx.currentTime, 0.05);
    });
  });
  $("#masterVol").addEventListener("input", (e) => { if (master) master.gain.value = +e.target.value; });
  $("#stopAllSounds").addEventListener("click", () => {
    Object.keys(active).forEach((id) => toggleSound(soundDefs.find((d) => d.id === id), $(`.sound[data-id="${id}"]`)));
  });

  // ---------- music embeds ----------
  // set when you sign in to YouTube (Music → YouTube); kept across reloads until it expires
  const ytAuth = (() => { const s = store.get("ytTok", null); return s && s.token && Date.now() < s.exp - 60000 ? { token: s.token, exp: s.exp } : { token: null, exp: 0 }; })();
  const ytSignedIn = () => !!ytAuth.token && Date.now() < ytAuth.exp - 60000;
  // Google only hands a website 1-hour passes, so we remember your channel + playlists and keep showing them;
  // playing them needs no pass. The pass is quietly renewed the next time you search or refresh.
  const ytLinked = () => ytSignedIn() || (!!store.get("ytConnected") && !!store.get("ytCache", null));

  // Turns a YouTube / YouTube Music / Spotify / Apple Music link into an embeddable player
  function embedUrl(url) {
    let u;
    try { u = new URL(url.trim()); } catch { return { error: "Please paste a full link (starting with https://)" }; }
    const host = u.hostname.replace(/^(www|m)\./, "");
    if (["youtube.com", "youtu.be", "music.youtube.com", "youtube-nocookie.com"].includes(host)) {
      const list = u.searchParams.get("list");
      let id = u.searchParams.get("v");
      if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
      const m = u.pathname.match(/^\/(live|embed|shorts|v)\/([\w-]{6,})/);
      if (m && m[2] !== "videoseries") id = m[2];
      const p = `autoplay=1&rel=0&modestbranding=1&playsinline=1&origin=${encodeURIComponent(location.origin)}`;
      if (list === "LL" && !id && !ytSignedIn() && store.get("ytCache", null)?.liked?.length) return { kind: "youtube", ids: store.get("ytCache").liked.map((v) => v.id), index: 0, list: null, vid: null, h: 210 };
      if (list === "LL" && !id) return ytSignedIn() ? { kind: "youtube", list: "LL", vid: null, h: 210 } : { error: "Sign in to YouTube (Music → YouTube tab) to play your liked videos" };
      if (list && /^(RD(?!CLAK)|LL|WL)/.test(list) && !id) {
        return { error: "YouTube Mixes, Liked videos and Watch Later can't be embedded. Use a normal public playlist" };
      }
      if (id) {
        // a video that is part of a playlist: start at that video and continue the list
        const keepList = list && !/^(RD(?!CLAK)|LL|WL)/.test(list);
        return { src: `https://www.youtube.com/embed/${id}?${p}${keepList ? "&list=" + list : ""}`, h: 210, kind: "youtube", vid: id, list: keepList ? list : null };
      }
      if (list) return { src: `https://www.youtube.com/embed/videoseries?list=${list}&${p}`, h: 210, kind: "youtube", vid: null, list };
      return { error: "That YouTube link has no video or playlist in it" };
    }
    if (host === "open.spotify.com") {
      const m = u.pathname.match(/(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]+)/);
      if (m) return { src: `https://open.spotify.com/embed/${m[1]}/${m[2]}?utm_source=generator`, h: m[1] === "track" || m[1] === "episode" ? 152 : 380, kind: "spotify" };
    }
    if (host === "music.apple.com" || host === "embed.music.apple.com") {
      // https://music.apple.com/us/album/name/123?i=456  →  https://embed.music.apple.com/us/album/name/123?i=456
      const isSong = u.searchParams.has("i") || /\/song\//.test(u.pathname);
      return { src: `https://embed.music.apple.com${u.pathname}${u.search}`, h: isSong ? 175 : 450, kind: "apple" };
    }
    return { error: "Paste a YouTube, Spotify or Apple Music link" };
  }
  // ----- mini player + history -----
  const kindNames = { youtube: "YouTube", spotify: "Spotify", apple: "Apple Music", soundcloud: "SoundCloud" };
  let musicResume = null;   // where to continue the music after a reload
  let embedAutoplay = 0;    // a pasted Apple Music / Spotify link waiting to start
  let appAutoplay = null;   // an app window (Apple Music / Spotify…) opened from focuspace, waiting to start
  let history = store.get("musicHistory", []);
  const saveHistory = () => store.set("musicHistory", history.slice(0, 60));

  function guessTitle(url, kind) {
    try {
      const u = new URL(url);
      if (kind === "apple") {
        const parts = u.pathname.split("/").filter(Boolean); // [cc, type, slug, id]
        const slug = decodeURIComponent(parts[2] || "");
        if (slug && !/^\d+$/.test(slug)) return slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        return "Apple Music " + (parts[1] || "");
      }
      if (kind === "spotify") return "Spotify " + (u.pathname.split("/")[1] || "");
      if (kind === "soundcloud") return u.pathname.split("/").filter(Boolean).map((x) => decodeURIComponent(x).replace(/-/g, " ")).join(" · ") || "SoundCloud";
      if (kind === "youtube") return u.searchParams.get("list") && !u.searchParams.get("v") ? "YouTube playlist" : "YouTube video";
    } catch {}
    return "Music";
  }
  async function fetchTitle(url, kind) {
    const endpoints = {
      youtube: `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`,
      spotify: `https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`,
    };
    if (!endpoints[kind]) return null;
    try {
      const r = await fetch(endpoints[kind]);
      if (!r.ok) return null;
      const j = await r.json();
      return j.title ? (j.author_name && kind === "youtube" ? `${j.title}` : j.title) : null;
    } catch { return null; }
  }
  function addToHistory(url, kind) {
    const old = history.find((h) => h.url === url);
    history = history.filter((h) => h.url !== url);
    const item = old || { url, kind, title: guessTitle(url, kind), fav: false };
    item.t = Date.now(); item.plays = (item.plays || 0) + 1;
    history.unshift(item);
    saveHistory(); renderHistory();
    if (!old || /^(YouTube|Spotify) (video|playlist|track|album|playlist|episode|show|artist)$/.test(item.title)) {
      fetchTitle(url, kind).then((title) => {
        if (title) { item.title = title; saveHistory(); renderHistory(); if (store.get("music") === url) $("#playerTitle").textContent = title; }
      });
    }
    return item;
  }
  const ago = (t) => {
    const m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return "just now"; if (m < 60) return m + "m ago";
    const h = Math.round(m / 60); if (h < 24) return h + "h ago";
    const d = Math.round(h / 24); return d === 1 ? "yesterday" : d + "d ago";
  };
  function renderHistory() {
    const list = [...history].sort((a, b) => (b.fav - a.fav) || (b.t - a.t));
    $("#musicHistory").innerHTML = list.length ? list.map((h) => `
      <li class="mh ${store.get("music") === h.url && !$("#player").classList.contains("hidden") ? "now" : ""}" data-url="${escapeHtml(h.url)}">
        <button class="mh-play" data-act="play" title="Play">${icon("play")}</button>
        <div class="mh-main"><b>${escapeHtml(h.title)}</b><small><span class="kind-dot k-${h.kind}"></span>${kindNames[h.kind] || ""} · ${ago(h.t)}</small></div>
        <button class="mh-btn ${h.fav ? "on" : ""}" data-act="fav" title="${h.fav ? "Unpin" : "Pin to top"}">${icon("star")}</button>
        <button class="mh-btn" data-act="del" title="Remove">${icon("trash")}</button>
      </li>`).join("") : `<li class="empty">Songs, videos and playlists you play show up here.</li>`;
    $("#historyCount").textContent = history.length ? `${history.length} saved` : "";
  }
  $("#musicHistory").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const url = b.closest(".mh").dataset.url; const h = history.find((x) => x.url === url);
    if (b.dataset.act === "play") loadMusic(url);   // plays the same way as last time (decided inside loadMusic)
    else if (b.dataset.act === "fav") { h.fav = !h.fav; saveHistory(); renderHistory(); }
    else if (b.dataset.act === "del") { history = history.filter((x) => x !== h); saveHistory(); renderHistory(); }
  });
  $("#clearHistory").addEventListener("click", () => { history = history.filter((h) => h.fav); saveHistory(); renderHistory(); toast("History cleared (pinned items kept)"); });

  // tabs inside the music panel
  $("#musicTabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]"); if (!b) return;
    $$("#musicTabs button").forEach((x) => x.classList.toggle("active", x === b));
    $$("#musicPanel .tab-pane").forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== b.dataset.tab));
    placeThumb($("#musicTabs"));
    if (b.dataset.tab === "history") renderHistory();
    if (b.dataset.tab === "yt") renderYt();
    if (b.dataset.tab === "lofi") { renderLofi(); refreshLofi(); }
  });

  // YouTube: use the official IFrame Player API so we can see *why* something won't play
  let ytApi = null, ytPlayer = null, ytSkips = 0;
  function loadYtApi() {
    if (ytApi) return ytApi;
    ytApi = new Promise((res, rej) => {
      if (window.YT?.Player) return res();
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { prev?.(); res(); };
      const sc = document.createElement("script"); sc.src = "https://www.youtube.com/iframe_api";
      sc.onerror = () => { ytApi = null; rej(new Error("Couldn't reach YouTube. Check your internet connection")); };
      document.head.appendChild(sc);
    });
    return ytApi;
  }
  function playerNote(html) {
    let n = $("#playerNote");
    if (!n) { n = document.createElement("p"); n.id = "playerNote"; n.className = "player-note"; $("#musicEmbed").appendChild(n); }
    n.innerHTML = html; n.classList.toggle("hidden", !html);
  }
  function ytWatchUrl(e) {
    return e.vid ? `https://www.youtube.com/watch?v=${e.vid}${e.list ? "&list=" + e.list : ""}` : `https://www.youtube.com/playlist?list=${e.list}`;
  }
  function showYouTube(e, autoplay) {
    if (location.protocol === "file:") {
      $("#musicEmbed").innerHTML = `<p class="player-note">YouTube only plays on your live website (GitHub Pages / Render), not when the page is opened as a file.</p>`;
      return;
    }
    $("#musicEmbed").innerHTML = `<div id="ytHost"></div>`;
    ytSkips = 0;
    if (e.list && /^PL/.test(e.list) && e.list.length !== 18 && e.list.length !== 34) {
      playerNote(`This playlist link looks shorter than usual and may have been cut off. If nothing plays, copy the link again from YouTube using <b>Share → Copy</b>.`);
    }
    // Signed in to YouTube: get the playlist's songs straight from YouTube (most reliable).
    // Otherwise: look up the playlist's first video so it starts like a "song in a playlist" link.
    const idsPromise = e.ids ? Promise.resolve(e.ids)
      : (e.list && !e.vid && ytSignedIn()) ? ytPlaylistIds(e.list).catch(() => null) : Promise.resolve(null);
    const firstVideo = idsPromise.then((ids) => (ids?.length || !e.list || e.vid) ? e.vid
      : fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/playlist?list=" + e.list)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j) => {
            if (j?.title) $("#playerTitle").textContent = j.title;
            return j?.thumbnail_url?.match(/\/vi\/([\w-]{11})\//)?.[1] || null;
          })
          .catch(() => null));
    Promise.all([loadYtApi(), firstVideo, idsPromise]).then(([, vid, ids]) => {
      if (ids?.length) e = { ...e, ids, index: Math.min(e.index || 0, ids.length - 1) };
      // coming back after closing / reloading: same order, same song, same second (paused)
      const rs = !autoplay && musicResume && musicResume.url === store.get("music", null) ? musicResume : null; musicResume = null;
      if (rs) {
        if (rs.ids?.length) { const at = rs.vid ? rs.ids.indexOf(rs.vid) : rs.idx; e = { ...e, ids: rs.ids, index: Math.max(0, at >= 0 ? at : (rs.idx || 0)) }; }
        else if (rs.vid && !e.ids && !e.list) e = { ...e, vid: rs.vid };
        e._resumeT = Math.max(0, (rs.t || 0) - 2); e._resumeIdx = rs.idx || 0; e._resumeVid = rs.vid;
      }
      // shuffle: random order, but a song you picked from the list still plays first
      if (settings.ytShuffle && e.ids?.length > 1 && !rs) {
        const first = (e.index || 0) > 0 ? e.ids[e.index] : null, rest = e.ids.filter((x, k) => !(first && k === e.index));
        for (let k = rest.length - 1; k > 0; k--) { const r = Math.floor(Math.random() * (k + 1)); [rest[k], rest[r]] = [rest[r], rest[k]]; }
        e = { ...e, ids: first ? [first, ...rest] : rest, index: 0, vid: undefined };
      }
      e = { ...e, vid: e.ids ? e.ids[e.index || 0] : (vid || e.vid) };
      try { ytPlayer?.destroy?.(); } catch {}
      const vars = { autoplay: autoplay ? 1 : 0, playsinline: 1, rel: 0, modestbranding: 1, origin: location.origin };
      if (e.list && !e.ids) { vars.listType = "playlist"; vars.list = e.list; }
      ytPlayer = new YT.Player("ytHost", {
        width: "100%", videoId: e.vid || undefined, playerVars: vars,
        events: {
          onReady: () => {
            const T = e._resumeT || 0;
            if (T || e._resumeIdx || e._resumeVid) {
              // resume paused at the saved song + second
              if (e.ids?.length > 1) ytPlayer.cuePlaylist?.(e.ids, e.index || 0, T);
              else if (e.list) ytPlayer.cuePlaylist?.({ listType: "playlist", list: e.list, index: e._resumeIdx || 0, startSeconds: T });
              else ytPlayer.cueVideoById?.({ videoId: e._resumeVid || e.vid, startSeconds: T });
              return;
            }
            // no first video found: ask the player to load the playlist directly
            if (e.ids?.length > 1) (autoplay ? ytPlayer.loadPlaylist : ytPlayer.cuePlaylist)?.call(ytPlayer, e.ids, e.index || 0);
            else if (!e.vid && e.list) (autoplay ? ytPlayer.loadPlaylist : ytPlayer.cuePlaylist)?.call(ytPlayer, { listType: "playlist", list: e.list, index: 0 });
            else if (autoplay) ytPlayer.playVideo?.();
          },
          onStateChange: (ev) => {
            $("#player").classList.toggle("is-playing", ev.data === YT.PlayerState.PLAYING || ev.data === YT.PlayerState.BUFFERING);
            if (ev.data === YT.PlayerState.PLAYING) { try { ytPlayer.setLoop(!!settings.musicRepeat); } catch {} }   // Repeat: the whole playlist loops
            if (ev.data === YT.PlayerState.ENDED && settings.musicRepeat) {   // Repeat: a single video starts again
              try { const n = ytPlayer.getPlaylist?.()?.length || 0; if (n <= 1) { ytPlayer.seekTo(0, true); ytPlayer.playVideo(); } } catch {}
            }
            if (ev.data === YT.PlayerState.CUED) {   // ready & paused (e.g. after a reload): show that song's title + cover
              const d = ytPlayer.getVideoData?.() || {};
              if (d.title) $("#playerTitle").textContent = d.title;
              if (d.video_id) setArt(`https://i.ytimg.com/vi/${d.video_id}/mqdefault.jpg`);
              if (d.author) $("#pbSub").textContent = d.author;
            }
            if (ev.data === YT.PlayerState.PLAYING) {
              ytSkips = 0;
              // a playlist YouTube loaded itself: turn on its shuffle and jump to a random song, once
              if (settings.ytShuffle && !e.ids && !e._shuf) {
                e._shuf = true;
                try { const n = ytPlayer.getPlaylist?.()?.length || 0; if (n > 1) { ytPlayer.setShuffle(true); ytPlayer.playVideoAt(Math.floor(Math.random() * n)); } } catch {}
              }
              const d = ytPlayer.getVideoData?.() || {};
              if (d.title) { $("#playerTitle").textContent = d.title; $("#pwTabTitle").textContent = d.title; }
              if (d.video_id) setArt(`https://i.ytimg.com/vi/${d.video_id}/mqdefault.jpg`);
              $("#pbSub").textContent = d.author || "YouTube";
              ytPlayer.setVolume?.(+$("#pbVol").value);
              if (!/cut off/.test($("#playerNote")?.textContent || "")) playerNote("");
              renderQueue(); if (pwSideTab === "next") renderSide();
            }
          },
          onError: (ev) => {
            const code = ev.data;
            const open = `<a href="${ytWatchUrl(e)}" target="_blank" rel="noopener">Open on YouTube</a>`;
            if (e.list && !e.fallback && (code === 2 || code === 5)) {
              e.fallback = true; // last resort: YouTube's simple playlist player
              try { ytPlayer.destroy(); } catch {}
              $("#musicEmbed").innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/videoseries?list=${e.list}&autoplay=1&rel=0" allow="autoplay *; encrypted-media *; fullscreen *; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
              return;
            }
            if ((code === 101 || code === 150 || code === 100) && (e.list || e.ids?.length > 1) && ytSkips < 25) {
              ytSkips++; // skip videos whose owner blocks embedding (or that were removed)
              playerNote(`Skipped a video that can't play here (${ytSkips})…`);
              setTimeout(() => ytPlayer.nextVideo?.(), 400);
              return;
            }
            const why = {
              2: "This link doesn't point to a valid video or playlist. It may have been cut off, so copy it again from YouTube (Share → Copy).",
              5: "This video can't be played in the browser player.",
              100: "This video or playlist wasn't found. It may be private or deleted. Playlists need to be <b>Public</b> or <b>Unlisted</b>.",
              101: "The owner of this video doesn't allow it to play on other websites.",
              150: "The owner of this video doesn't allow it to play on other websites.",
              153: "YouTube blocked the player on this page. Open your site from its normal web address (not a preview or file).",
            }[code] || `YouTube couldn't play this (error ${code}).`;
            playerNote(`${why} ${open}`);
          },
        },
      });
    }).catch((err) => playerNote(err.message));
  }

  // ----- YouTube account (sign in → your playlists, liked videos and search, inside Focus Space) -----
  let ytClient = null, ytData = (() => { const c = store.get("ytConnected") && store.get("ytCache", null); return c ? { channel: c.channel, playlists: c.playlists, liked: c.liked, results: null } : { channel: null, playlists: null, liked: null, results: null }; })(), ytAfterAuth = null, ytView = "playlists", ytBusy = false;
  const YT_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
  async function ytFetch(path, params) {
    if (!ytSignedIn()) throw new Error("expired");
    const r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${ytAuth.token}` } });
    if (r.status === 401) { ytAuth.token = null; store.set("ytTok", null); renderYt(); throw new Error("expired"); }
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const reason = j?.error?.errors?.[0]?.reason || r.status;
      if (reason === "quotaExceeded") throw new Error("YouTube's daily limit for this site was reached. Try again tomorrow");
      if (reason === "accessNotConfigured" || reason === "SERVICE_DISABLED") throw new Error("Turn on “YouTube Data API v3” in Google Cloud (see GOOGLE-SETUP.md)");
      throw new Error("YouTube error: " + reason);
    }
    return r.json();
  }
  async function ytPlaylistIds(listId) {
    if (listId === "LL") {
      const ids = []; let page = "";
      for (let i = 0; i < 4; i++) {
        const j = await ytFetch("videos", { part: "id", myRating: "like", maxResults: 50, ...(page && { pageToken: page }) });
        ids.push(...j.items.map((v) => v.id)); page = j.nextPageToken; if (!page) break;
      }
      return ids;
    }
    const ids = []; let page = "";
    for (let i = 0; i < 4; i++) { // up to 200 songs
      const j = await ytFetch("playlistItems", { part: "contentDetails,status", playlistId: listId, maxResults: 50, ...(page && { pageToken: page }) });
      ids.push(...j.items.filter((it) => it.status?.privacyStatus !== "private").map((it) => it.contentDetails.videoId));
      page = j.nextPageToken; if (!page) break;
    }
    return ids;
  }
  // stay signed in: renew quietly (no consent screen) the next time you touch the music, once the token is near its end
  let ytRenewAt = 0;
  function ytRenew() {
    if (!store.get("ytConnected") || ytSignedIn() || store.get("ytCache", null) || Date.now() - ytRenewAt < 20000) return;
    ytRenewAt = Date.now(); ytConnect();
  }
  // (no automatic renewal on clicks: a Google window popping up mid-click steals the page. Renewal only happens
  //  when you press Sign in / Refresh, or search.)
  if (ytSignedIn()) setTimeout(() => { try { ytLoadAll(true); } catch {} }, 1200);
  if (store.get("ytConnected")) setTimeout(() => { if (location.protocol !== "file:") loadGsi().then(() => { if (!ytClient && /\.apps\.googleusercontent\.com$/.test(settings.gClientId || "")) ytConnectPrep(); }).catch(() => {}); }, 2500);
  function ytConnectPrep() {
    const id = (settings.gClientId || "").trim();
    if (!ytClient) ytClient = google.accounts.oauth2.initTokenClient({
        client_id: id, scope: YT_SCOPE,
        callback: (resp) => {
          if (resp.error) { toast("YouTube: " + resp.error); return; }
          ytAuth.token = resp.access_token; ytAuth.exp = Date.now() + (resp.expires_in || 3600) * 1000;
          store.set("ytConnected", true); store.set("ytTok", { token: ytAuth.token, exp: ytAuth.exp });
          const next = ytAfterAuth; ytAfterAuth = null;
          if (next) { next(); setTimeout(() => ytLoadAll(true), 400); } else ytLoadAll();
        },
      });
  }
  async function ytConnect() {
    const id = (settings.gClientId || "").trim();
    if (!/\.apps\.googleusercontent\.com$/.test(id)) { toast("Paste your Google Client ID first (see GOOGLE-SETUP.md)"); return; }
    if (location.protocol === "file:") { toast("YouTube sign-in only works on your live website"); return; }
    try {
      if (!window.google?.accounts?.oauth2) await loadGsi();
      ytConnectPrep();
      ytClient.requestAccessToken({ prompt: store.get("ytConnected") ? "" : "consent" });
    } catch (err) { toast(err.message); }
  }
  function ytSignOut() {
    if (ytAuth.token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(ytAuth.token, () => {});
    ytAuth.token = null; store.set("ytConnected", false); store.set("ytTok", null); store.set("ytCache", null); ytData = { channel: null, playlists: null, liked: null, results: null };
    renderYt();
  }
  async function ytLoadAll(quiet) {
    if (!ytSignedIn()) return;
    if (!quiet || !ytData.playlists) { ytBusy = true; renderYt(); }
    try {
      const [ch, pl, lk] = await Promise.all([
        ytFetch("channels", { part: "snippet", mine: true }),
        ytFetch("playlists", { part: "snippet,contentDetails", mine: true, maxResults: 50 }),
        ytFetch("videos", { part: "snippet,contentDetails", myRating: "like", maxResults: 50 }),
      ]);
      ytData.channel = ch.items?.[0]?.snippet || { title: "Your YouTube" };
      ytData.playlists = pl.items || [];
      ytData.liked = lk.items || [];
      try { store.set("ytCache", { t: Date.now(), channel: ytData.channel, playlists: ytData.playlists, liked: (ytData.liked || []).slice(0, 50) }); } catch {}
    } catch (err) { if (err.message !== "expired") toast(err.message); }
    ytBusy = false; renderYt(); renderSide(); refreshLofi();
  }
  async function ytSearch(q) {
    if (!ytSignedIn()) { if (store.get("ytConnected")) { ytAfterAuth = () => ytSearch(q); ytConnect(); } else toast("Sign in to YouTube to search"); return; }
    ytView = "search"; ytData.results = null; ytBusy = true; renderYt();
    try { ytData.results = (await ytFetch("search", { part: "snippet", q, type: "video,playlist", maxResults: 20, videoEmbeddable: "any" })).items || []; }
    catch (err) { if (err.message !== "expired") toast(err.message); ytData.results = []; }
    ytBusy = false; renderYt();
  }
  const thumbOf = (sn) => sn?.thumbnails?.medium?.url || sn?.thumbnails?.default?.url || "";
  const ytRow = (attrs, sn, sub) => `<li class="yt-item" ${attrs}>
      <span class="yt-thumb" style="background-image:url('${escapeHtml(thumbOf(sn))}')"><i>${icon("play")}</i></span>
      <span class="yt-meta"><b>${escapeHtml(sn?.title || "Untitled")}</b><small>${escapeHtml(sub || "")}</small></span></li>`;
  function renderYt() {
    const box = $("#ytBox"); if (!box) return;
    if (!ytLinked()) {
      const hasId = /\.apps\.googleusercontent\.com$/.test(settings.gClientId || "");
      box.innerHTML = `<div class="yt-signin">
        <div class="yt-logo">${icon("play")}</div>
        <h4>${store.get("ytConnected") ? "Welcome back. One tap to reconnect" : "Your YouTube, inside focuspace"}</h4>
        <p class="muted small">Sign in to play your own playlists and liked videos, and search YouTube, without leaving the page.</p>
        ${hasId ? "" : `<label class="field">Google Client ID <input id="ytClientId" type="text" placeholder="xxxxxxxx.apps.googleusercontent.com" /></label>
          <p class="muted small">One-time setup. See <b>GOOGLE-SETUP.md</b>. It's the same ID as Calendar sync.</p>`}
        <button class="btn primary" id="ytConnectBtn">Sign in with YouTube</button>
        <button class="${realYt ? "btn ghost" : "link-btn"}" id="ytOpenSite">${realYt ? "Open the real YouTube here" : "or open the real YouTube in a window ↗"}</button>
      </div>`;
      $("#ytClientId")?.addEventListener("change", (e) => { settings.gClientId = e.target.value.trim(); saveSettings(); $("#gClientId").value = settings.gClientId; ytClient = null; renderYt(); });
      $("#ytConnectBtn").onclick = ytConnect;
      $("#ytOpenSite").onclick = () => openYouTubeWindow();
      return;
    }
    const ch = ytData.channel;
    let list = "";
    if (ytBusy) list = `<p class="muted small pad">Loading…</p>`;
    else if (ytView === "playlists") {
      list = ytData.playlists?.length ? `<ul class="yt-list">${ytData.playlists.map((p) => ytRow(`data-pl="${p.id}" data-title="${escapeHtml(p.snippet.title)}"`, p.snippet, `${p.contentDetails?.itemCount ?? ""} videos`)).join("")}</ul>`
        : `<p class="muted small pad">You don't have any playlists yet.</p>`;
    } else if (ytView === "liked") {
      list = ytData.liked?.length ? `<button class="btn ghost small" id="ytPlayLiked">${icon("play")} Play all liked</button><ul class="yt-list">${ytData.liked.map((v, i) => ytRow(`data-liked="${i}"`, v.snippet, v.snippet.channelTitle)).join("")}</ul>`
        : `<p class="muted small pad">No liked videos yet.</p>`;
    } else {
      list = ytData.results?.length ? `<ul class="yt-list">${ytData.results.map((r) => r.id.kind === "youtube#playlist"
          ? ytRow(`data-pl="${r.id.playlistId}" data-title="${escapeHtml(r.snippet.title)}"`, r.snippet, "Playlist · " + r.snippet.channelTitle)
          : ytRow(`data-v="${r.id.videoId}" data-title="${escapeHtml(r.snippet.title)}"`, r.snippet, r.snippet.channelTitle)).join("")}</ul>`
        : `<p class="muted small pad">No results.</p>`;
    }
    box.innerHTML = `
      <div class="yt-head">${ch?.thumbnails?.default?.url ? `<img src="${escapeHtml(ch.thumbnails.default.url)}" alt="" referrerpolicy="no-referrer" />` : ""}
        <b>${escapeHtml(ch?.title || "YouTube")}</b><button class="link-btn" id="ytSite" title="Open the real YouTube in a window">youtube.com ↗</button>${ytSignedIn() ? "" : `<button class="link-btn" id="ytRefresh" title="Get your newest playlists">Refresh</button>`}<button class="link-btn" id="ytOut">Sign out</button></div>
      <form class="row" id="ytSearchForm"><input id="ytQ" type="search" placeholder="Search YouTube…" value="${escapeHtml($("#ytQ")?.value || "")}" /><button class="btn primary small">Search</button></form>
      <div class="chips"><button class="chip ${ytView === "playlists" ? "active" : ""}" data-v="playlists">My playlists</button><button class="chip ${ytView === "liked" ? "active" : ""}" data-v="liked">Liked</button>${ytData.results ? `<button class="chip ${ytView === "search" ? "active" : ""}" data-v="search">Results</button>` : ""}</div>
      ${list}`;
    $("#ytOut").onclick = ytSignOut;
    $("#ytRefresh")?.addEventListener("click", () => { ytAfterAuth = null; ytConnect(); });
    $("#ytSite").onclick = () => openYouTubeWindow();
    $("#ytSearchForm").onsubmit = (e) => { e.preventDefault(); const q = $("#ytQ").value.trim(); if (q) ytSearch(q); };
    $$(".chips .chip[data-v]", box).forEach((c) => (c.onclick = () => { ytView = c.dataset.v; renderYt(); }));
    $("#ytPlayLiked")?.addEventListener("click", () => { const ids = (ytData.liked || []).map((v) => v.id); if (!ids.length) return; store.set("music", "https://www.youtube.com/playlist?list=LL"); showPlayer({ kind: "youtube", ids, index: 0, list: null }, "https://www.youtube.com/playlist?list=LL", true); });
    $$(".yt-item", box).forEach((li) => (li.onclick = () => {
      if (li.dataset.pl) loadMusic(`https://www.youtube.com/playlist?list=${li.dataset.pl}`, true, li.dataset.title);
      else if (li.dataset.v) loadMusic(`https://www.youtube.com/watch?v=${li.dataset.v}`, true, li.dataset.title);
      else if (li.dataset.liked) {
        const ids = ytData.liked.map((v) => v.id), i = +li.dataset.liked;
        store.set("music", "https://www.youtube.com/playlist?list=LL");
        addToHistory("https://www.youtube.com/playlist?list=LL", "youtube").title = "Liked videos"; saveHistory();
        showPlayer({ kind: "youtube", ids, index: i, list: null }, "https://www.youtube.com/playlist?list=LL", true);
      }
    }));
  }

  function showPlayer(e, url, autoplay) {
    try { if (barSrc !== "ytw") delete $("#player").dataset.app; } catch {}   // the badge always follows what is playing now
    const pl = $("#player");
    pl.dataset.kind = e.kind;
    pl.classList.remove("hidden", "is-playing");
    pl.classList.toggle("min", e.kind === "youtube" ? !store.get("videoOpen", false) : e.kind === "spotify");
    setArt(e.kind === "youtube" && e.vid ? `https://i.ytimg.com/vi/${e.vid}/mqdefault.jpg` : null, e.kind);
    $("#pbSub").textContent = kindNames[e.kind];
    if (e.kind === "youtube") showYouTube(e, autoplay);
    else {
      try { ytPlayer?.destroy?.(); } catch {} ytPlayer = null;
      const src = autoplay ? e.src : e.src.replace("autoplay=1", "autoplay=0");
      $("#musicEmbed").innerHTML = `<iframe src="${src}" allow="autoplay *; encrypted-media *; clipboard-write; fullscreen *; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
    }
    $("#playerKind").textContent = kindNames[e.kind];
    $("#playerKind").className = "kind-badge k-" + e.kind;
    const h = history.find((x) => x.url === url);
    $("#playerTitle").textContent = h ? h.title : guessTitle(url, e.kind);
    document.body.classList.add("has-music");
    $('[data-panel="musicPanel"]').classList.add("playing");
  }
  // Spotify / Apple Music / SoundCloud links open in the big app window (the real app), like YouTube
  function appForUrl(url) {
    let h = ""; try { h = new URL(url.trim()).hostname.replace(/^(www|m)\./, ""); } catch { return null; }
    if (h === "open.spotify.com") return "spotify";
    if (h === "music.apple.com" || h === "embed.music.apple.com") return "apple";
    if (h === "soundcloud.com" || h === "on.soundcloud.com") return "soundcloud";
    return null;
  }
  function saveMusicPos() {
    try {
      const url = store.get("music", null); if (!url || !ytPlayer?.getCurrentTime || $("#player").classList.contains("hidden")) return;
      const t = ytPlayer.getCurrentTime(); if (!(t >= 0)) return;
      const d = ytPlayer.getVideoData?.() || {}, pl = ytPlayer.getPlaylist?.() || null;
      store.set("musicPos", { url, vid: d.video_id || null, idx: ytPlayer.getPlaylistIndex?.() ?? 0, t: Math.floor(t), ids: pl && pl.length > 1 && pl.length <= 500 ? pl : null });
    } catch {}
  }
  setInterval(() => { if ($("#player").classList.contains("is-playing")) saveMusicPos(); }, 3000);
  addEventListener("pagehide", saveMusicPos); addEventListener("beforeunload", saveMusicPos);
  document.addEventListener("visibilitychange", () => { if (document.hidden) saveMusicPos(); });
  // pasted = you pasted / typed a link. Pasted Apple Music & Spotify links play right here in the music bar;
  // opening Apple Music / Spotify any other way opens the real app window as before.
  function loadMusic(url, autoplay = true, title = null, pasted = false) {
    const app = appForUrl(url);
    // replaying something (History, Recently played, queue…): play it the same way as last time —
    // in the site if it played in the site, in the app window if it played there
    if (!pasted && (app === "apple" || app === "spotify")) {
      const h = history.find((x) => x.url === url);
      if (h?.via === "site" || (!h?.via && h?.kind === app && store.get("music", null) === url)) pasted = true;
    }
    embedAutoplay = pasted && autoplay && (app === "apple" || app === "spotify") ? Date.now() : 0;
    if (embedAutoplay) {   // the music bar can only follow Apple Music / Spotify with the up-to-date helper
      const hv = document.documentElement.dataset.focuspaceExtVersion;
      if (!hv || verLess(hv, NEED_HELPER)) setTimeout(() => toast(hv ? `Update your focuspace helper (you have ${hv}, need ${NEED_HELPER}) so the music bar can follow and control this` : "Install the focuspace helper so the music bar can follow and control this"), 1200);
    }
    if (app && !(pasted && (app === "apple" || app === "spotify")) && !isDesktop && detectHelper()) {
      const real = url.trim().replace("://embed.music.apple.com", "://music.apple.com").replace("open.spotify.com/embed/", "open.spotify.com/");
      const item = addToHistory(url, app);
      item.via = "app"; if (title) item.title = title; saveHistory();
      renderHistory();
      appAutoplay = { app, at: Date.now() };   // start it playing as soon as the window is ready
      if (POPUP_APPS.has(app)) openAppPopup(app, real); else openYtApp(real, app);
      return;
    }
    if (app === "soundcloud") { toast("Install the focuspace helper to play SoundCloud inside focuspace"); return; }
    const e = embedUrl(url);
    if (e.error) { toast(e.error); return; }
    const item = addToHistory(url, e.kind);
    item.via = "site"; if (title) item.title = title; saveHistory();
    store.set("music", url);
    showPlayer(e, url, autoplay);
    renderHistory();
  }
  function stopMusic() {
    try { ytPlayer?.destroy?.(); } catch {} ytPlayer = null;
    $("#musicEmbed").innerHTML = "";
    $("#player").classList.add("hidden");
    document.body.classList.remove("has-music");
    $('[data-panel="musicPanel"]').classList.remove("playing");
    store.set("music", null);
    renderHistory();
  }
  $("#playerClose").addEventListener("click", stopMusic);

  // ----- control bar (mini player) -----
  function setArt(src, kind) {
    const a = $("#pbArt");
    a.style.backgroundImage = src ? `url("${src}")` : "";
    a.className = "pb-art" + (src ? "" : " k-" + (kind || $("#player").dataset.kind));
  }
  const ytReady = () => ytPlayer && typeof ytPlayer.getPlayerState === "function";
  $("#pbPlay").addEventListener("click", () => {
    if (!ytReady()) return;
    const st = ytPlayer.getPlayerState();
    st === 1 || st === 3 ? ytPlayer.pauseVideo() : ytPlayer.playVideo();
  });
  $("#pbPrev").addEventListener("click", () => ytReady() && ((ytPlayer.getPlaylist?.()?.length > 1) ? ytPlayer.previousVideo() : ytPlayer.seekTo(0, true)));
  $("#pbNext").addEventListener("click", () => ytReady() && ytPlayer.nextVideo());
  $("#pbCenter").addEventListener("click", () => {
    const pl = $("#player");
    if (document.body.dataset.view === "ambient" && pl.dataset.kind !== "youtube") return;
    if (pl.dataset.kind === "spotify") return;   // pasted Spotify link: no card, just the slim bar
    pl.classList.toggle("min");
    if (pl.dataset.kind === "youtube") store.set("videoOpen", !pl.classList.contains("min"));
  });
  $("#pbVol").value = store.get("ytVolume", 80);
  // volume: an Apple-style pill that opens on click, snaps to steps of 10 and shows the number
  let shownVol = null;
  const paintVol = () => {
    const v = Math.round(+$("#pbVol").value), panel = $("#volPanel");
    $("#pbVol").style.setProperty("--v", v + "%");
    panel.style.setProperty("--v", v + "%");
    panel.dataset.level = v === 0 ? "0" : v < 40 ? "1" : "2";
    panel.setAttribute("aria-valuenow", v);
    if (shownVol !== v) { // the number rolls up or down to the new value
      const box = $("#volNum"), old = box.querySelector("b:not(.out)");
      const nb = document.createElement("b"); nb.textContent = v;
      if (old && shownVol !== null) {
        const up = v > shownVol;
        old.className = "out " + (up ? "up" : "down"); nb.className = "in " + (up ? "up" : "down");
        setTimeout(() => old.remove(), 260);
      } else if (old) old.remove();
      box.appendChild(nb);
      if (shownVol !== null) { panel.classList.remove("bump"); void panel.offsetWidth; panel.classList.add("bump"); }
      shownVol = v;
    }
  };
  paintVol(); $("#pbVol").addEventListener("input", paintVol);
  function pickVol(v) {
    v = Math.max(0, Math.min(100, Math.round(v / 10) * 10));
    if (v === +$("#pbVol").value) return;
    $("#pbVol").value = v; $("#pbVol").dispatchEvent(new Event("input"));
  }
  const pill = $("#volPill");
  const volAt = (y) => { const r = pill.getBoundingClientRect(); return ((r.bottom - y) / r.height) * 100; };
  pill.addEventListener("pointerdown", (e) => {
    if (e.target.closest("#volMute")) return;
    e.preventDefault(); pill.setPointerCapture(e.pointerId); pill.classList.add("drag"); pickVol(volAt(e.clientY));
  });
  pill.addEventListener("pointermove", (e) => { if (pill.classList.contains("drag")) pickVol(volAt(e.clientY)); });
  ["pointerup", "pointercancel"].forEach((ev) => pill.addEventListener(ev, () => pill.classList.remove("drag")));
  $("#volPanel").addEventListener("wheel", (e) => { e.preventDefault(); pickVol(+$("#pbVol").value + (e.deltaY < 0 ? 10 : -10)); }, { passive: false });
  $("#volPanel").addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowRight") { e.preventDefault(); pickVol(+$("#pbVol").value + 10); }
    if (e.key === "ArrowDown" || e.key === "ArrowLeft") { e.preventDefault(); pickVol(+$("#pbVol").value - 10); }
    if (e.key === "Escape") $(".pb-vol").classList.remove("open");
  });
  $("#volMute").addEventListener("click", () => {
    const v = +$("#pbVol").value;
    if (v) { lastVol = v; pickVol(0); } else pickVol(lastVol || 60);
  });
  // close when you click anywhere else
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest?.(".pb-vol")) $(".pb-vol").classList.remove("open"); }, true);
  function setVol(v) {
    v = Math.max(0, Math.min(100, +v)); $("#pbVol").value = v; paintVol(); store.set("ytVolume", v);
    $("#player").classList.toggle("muted", v === 0);
    if (ytReady()) { ytPlayer.setVolume(v); v ? ytPlayer.unMute() : ytPlayer.mute(); }
  }
  $("#pbVol").addEventListener("input", (e) => setVol(e.target.value));
  let lastVol = 80;
  $("#pbVolBtn").addEventListener("click", () => {
    const pv = $(".pb-vol"); pv.classList.toggle("open");
    if (pv.classList.contains("open")) setTimeout(() => $("#volPanel").focus({ preventScroll: true }), 50);
  });

  // queue ("up next"): the YouTube playlist if there is one, otherwise recent history
  const ytTitles = store.get("ytTitles", {});
  function ytTitle(id) {
    if (ytTitles[id]) return Promise.resolve(ytTitles[id]);
    return fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + id)}`)
      .then((r) => (r.ok ? r.json() : null)).then((j) => {
        if (j?.title) { ytTitles[id] = j.title; store.set("ytTitles", Object.fromEntries(Object.entries(ytTitles).slice(-400))); }
        return j?.title || null;
      }).catch(() => null);
  }
  function queueHtml() {
    const list = ytReady() ? ytPlayer.getPlaylist?.() : null;
    if (list?.length > 1) {
      const cur = ytPlayer.getPlaylistIndex?.() ?? -1;
      return `<h5>Up next · ${cur + 1} of ${list.length}</h5><ul class="q-list">` + list.slice(0, 200).map((id, i) => `
        <li class="${i === cur ? "now" : ""}" data-qi="${i}"><span class="q-thumb" style="background-image:url('https://i.ytimg.com/vi/${id}/default.jpg')"></span>
        <span class="q-title" data-tid="${id}">${escapeHtml(ytTitles[id] || "Loading…")}</span>${i === cur ? `<i class="eq"><b></b><b></b><b></b></i>` : ""}</li>`).join("") + `</ul>`;
    }
    return `<h5>Recently played</h5><ul class="q-list">` + history.slice(0, 10).map((h) => `
      <li data-qurl="${escapeHtml(h.url)}"><span class="q-thumb k-${h.kind}"></span><span class="q-title">${escapeHtml(h.title)}</span></li>`).join("") + `</ul>`;
  }
  function fillTitles(root) {
    $$("[data-tid]", root).forEach((el) => { if (!ytTitles[el.dataset.tid]) ytTitle(el.dataset.tid).then((t) => { if (t) el.textContent = t; }); });
  }
  function renderQueue() {
    const q = $("#pQueue"); if (q.classList.contains("hidden")) return;
    q.innerHTML = queueHtml(); fillTitles(q);
    $("li.now", q)?.scrollIntoView({ block: "nearest" });
  }
  function onQueueClick(e) {
    const li = e.target.closest("li"); if (!li) return;
    if (li.dataset.qi) ytPlayer.playVideoAt(+li.dataset.qi);
    else if (li.dataset.qurl) loadMusic(li.dataset.qurl);
  }
  $("#pQueue").addEventListener("click", (e) => { onQueueClick(e); $("#pQueue").classList.add("hidden"); });
  $("#pbQueue").addEventListener("click", (e) => {
    e.stopPropagation();
    $("#pQueue").classList.toggle("hidden"); renderQueue();
  });
  document.addEventListener("click", (e) => { if (!e.target.closest("#pQueue, #pbQueue")) $("#pQueue").classList.add("hidden"); });


  // ----- desktop app: the REAL youtube.com inside focuspace -----
  const isDesktop = !!window.focuspaceDesktop?.isDesktop;
  // the "focuspace helper" Chrome extension marks the page; check live (it can load after us)
  let hasExt = false, realYt = isDesktop;
  function detectHelper() {
    hasExt = document.documentElement.dataset.focuspaceExt === "1";
    realYt = isDesktop || hasExt;
    document.body.classList.toggle("is-desktop", realYt);
    document.body.classList.toggle("yt-ext", hasExt && !isDesktop);
    const st = $("#helperStatus");
    if (st) {
      const v = document.documentElement.dataset.focuspaceExtVersion;
      st.className = "helper-status " + (realYt ? "on" : "off");
      st.innerHTML = realYt ? `<i></i>Helper connected${v ? ` (${v})` : ""}` : `<i></i>Helper not running: apps can't open inside focuspace. <a href="focuspace-helper.zip" download>Get it</a>, or turn it on in chrome://extensions`;
    }
    const b = $("#pwOpenYt");
    if (b) { b.classList.toggle("helper-on", realYt); b.title = realYt ? "focuspace helper connected: opens the real YouTube inside focuspace" : "Opens YouTube in a window (install the focuspace helper to open it inside)"; }
    return realYt;
  }
  detectHelper();
  new MutationObserver(detectHelper).observe(document.documentElement, { attributes: true, attributeFilter: ["data-focuspace-ext"] });
  setTimeout(detectHelper, 800);
  let yaView = null, yaPoll = null;
  const YT_HOME = "https://www.youtube.com/";
  // music apps that can open inside focuspace (with the helper); each keeps playing in its own frame
  const APPS = {
    youtube:    { name: "YouTube",       home: "https://www.youtube.com/",       origin: "https://www.youtube.com",   color: "#ff0033" },
    ytmusic:    { name: "YouTube Music", home: "https://music.youtube.com/",     origin: "https://music.youtube.com", color: "#ff4e45" },
    spotify:    { name: "Spotify",       home: "https://open.spotify.com/",      origin: "https://open.spotify.com",  color: "#1ed760" },
    apple:      { name: "Apple Music",   home: "https://music.apple.com/",       origin: "https://music.apple.com",   color: "#fa2d48" },
    soundcloud: { name: "SoundCloud",    home: "https://soundcloud.com/",        origin: "https://soundcloud.com",    color: "#ff5500" },
  };
  // Apple's embedded player (a pasted Apple Music link) reports through the helper too, so the music bar stays in sync
  const appByOrigin = (o) => (o === "https://embed.music.apple.com" ? "apple" : Object.keys(APPS).find((k) => APPS[k].origin === o));
  let curApp = store.get("curApp", "youtube");
  const frames = {}; // app → iframe
  function renderAppTabs() {
    $("#yaApps").innerHTML = Object.entries(APPS).map(([k, a]) =>
      `<button class="ya-app ${k === curApp ? "on" : ""} ${frames[k] ? "open" : ""}" data-app="${k}" style="--c:${a.color}" ${POPUP_APPS.has(k) ? 'title="Opens in its own window (so you can sign in)"' : ""}><i></i>${a.name}${POPUP_APPS.has(k) ? " ↗" : ""}</button>`).join("");
  }
  function showApp(key, url) {
    const A = APPS[key] || APPS.youtube;
    curApp = key; store.set("curApp", key);
    if (!frames[key]) {
      const f = document.createElement("iframe");
      f.className = "ya-frame"; f.dataset.app = key;
      f.src = url || A.home;
      f.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write; storage-access";
      f.setAttribute("allowfullscreen", ""); f.setAttribute("allowtransparency", "true");
      f.loadURL = (u) => { f.src = u; };
      f.reload = () => { f.src = f.src; };
      $("#yaBody").appendChild(f);
      frames[key] = f;
      appHello.delete(key); setTimeout(() => checkHelperLink(key), 0);
    } else if (url) frames[key].loadURL(url);
    Object.values(frames).forEach((f) => { f.classList.toggle("on", f === frames[key]); f.removeAttribute("id"); });
    yaView = frames[key]; yaView.id = "yaView";
    $("#yaWarn").classList.add("hidden");
    renderAppTabs();
    setTimeout(() => yaView?.focus(), 60); // so keyboard shortcuts go to the app right away
  }
  function openYtApp(url, key) {
    const app = $("#ytApp");
    closePanels();
    if (ytReady() && ytPlayer.getPlayerState?.() === 1) ytPlayer.pauseVideo(); // don't play two things at once
    if (!isDesktop) {
      if (!key && url) key = appByOrigin(new URL(url).origin) || "youtube";
      showApp(key || curApp, url);
    } else if (!yaView) {
      yaView = document.createElement("webview");
      yaView.id = "yaView";
      yaView.setAttribute("partition", "persist:youtube");
      yaView.setAttribute("allowpopups", "");
      yaView.setAttribute("src", url || YT_HOME);
      $("#yaBody").appendChild(yaView);
    } else if (url) yaView.loadURL(url);
    app.classList.remove("hidden", "ya-min");
    clearInterval(yaPoll);
    setAppOpen(true);
    setTimeout(() => $("#yaView")?.focus?.(), 80);
  }
  // while the big window covers the screen, freeze what's behind it (it's only seen blurred),
  // so the computer's power goes to the music app and nothing stutters
  function setAppOpen(on) {
    document.body.classList.toggle("app-open", on);
    $$("#bgVideo video").forEach((v) => { if (on || settings.perfVideo === false) v.pause(); else if (v.classList.contains("on") && v.classList.contains("top")) v.play().catch(() => {}); });
  }
  const appWindowOpen = () => !$("#ytApp").classList.contains("hidden") && !$("#ytApp").classList.contains("ya-min");
  // Apple Music and Spotify only let you sign in in a normal window, so they open in their own window
  // (linked to the mini player through the helper) instead of inside focuspace
  const POPUP_APPS = new Set(["apple", "spotify"]);
  const popupWins = {};
  const inOwnAppWindow = () => !document.hasFocus() && Object.values(popupWins).some((w) => w && !w.closed);
  function openAppPopup(key, url) {
    const w = Math.min(1100, Math.round(screen.availWidth * 0.55)), h = Math.min(860, Math.round(screen.availHeight * 0.85));
    const left = Math.round((screen.availLeft || 0) + screen.availWidth - w - 24), top = Math.round((screen.availTop || 0) + 40);
    const target = (url || APPS[key].home).replace(/#.*$/, "") + "#focuspace";
    const old = popupWins[key];
    if (old && !old.closed && !url) { try { old.focus(); return; } catch {} }
    const win = window.open(target, "focuspace-" + key, `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
    if (!win) { toast("Chrome blocked the window. Allow pop-ups for this site"); return; }
    popupWins[key] = win;
    if (!store.get("popupTip_" + key)) { store.set("popupTip_" + key, true); toast(`${APPS[key].name} opens in its own window so you can sign in. What plays there shows in the mini player`); }
  }
  function openMusicApp(key) {
    if (POPUP_APPS.has(key)) { if (detectHelper()) openAppPopup(key); else openMusicAppNoHelper(key); return; }
    if (detectHelper()) { if (appWindowOpen() && curApp === key) { minimiseYtApp(); return; } openYtApp(undefined, key); return; }
    openMusicAppNoHelper(key);
  }
  function openMusicAppNoHelper(key) {
    const w = Math.min(1180, Math.round(screen.availWidth * 0.62)), h = Math.min(860, Math.round(screen.availHeight * 0.86));
    toast("The focuspace helper isn't running, so apps can't open inside focuspace. Check it's turned on in chrome://extensions");
    const win = window.open(APPS[key].home, "focuspace-" + key, `popup=yes,width=${w},height=${h}`);
    if (!win) setTimeout(() => toast("Chrome also blocked the pop-up window. Allow pop-ups for this site, or turn the helper on"), 3200);
  }
  const yaExec = (code) => (yaView?.executeJavaScript ? yaView.executeJavaScript(code).catch(() => null) : Promise.resolve(null));
  function yaUpdatePill() {}
  function minimiseYtApp() {
    $("#ytApp").classList.add("ya-min");
    setAppOpen(false);
  }
  function closeYtApp() {
    clearInterval(yaPoll);
    if (typeof barBackToOwn === "function") barBackToOwn();
    Object.keys(frames).forEach((k) => { frames[k].remove(); delete frames[k]; });
    yaView?.remove(); yaView = null;
    $("#ytApp").classList.add("hidden"); $("#ytApp").classList.remove("ya-min", "ya-max");
    setAppOpen(false);
  }
  // resize from any edge or corner, move by dragging the top bar; remembered
  (() => {
    const app = $("#ytApp");
    ["n", "s", "e", "w", "ne", "nw", "se", "sw"].forEach((d) => { const h = document.createElement("i"); h.className = "ya-h ya-h-" + d; h.dataset.dir = d; app.appendChild(h); });
    const MINW = 420, MINH = 300;
    const clamp = (r) => {
      const W = innerWidth, H = innerHeight;
      r.w = Math.max(MINW, Math.min(W - 16, r.w)); r.h = Math.max(MINH, Math.min(H - 16, r.h));
      r.x = Math.max(8 - r.w + 120, Math.min(W - 120, r.x)); r.y = Math.max(8, Math.min(H - 60, r.y));
      return r;
    };
    const apply = (r) => {
      app.classList.add("ya-free"); app.classList.remove("ya-max");
      Object.assign(app.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: r.h + "px" });
    };
    const saved = store.get("yaRect", null);
    if (saved) apply(clamp({ ...saved }));
    let drag = null;
    const start = (e, dir) => {
      const b = app.getBoundingClientRect();
      drag = { dir, sx: e.clientX, sy: e.clientY, r: { x: b.left, y: b.top, w: b.width, h: b.height } };
      document.body.classList.add("ya-dragging"); e.preventDefault();
      if (app.classList.contains("ya-max") || !app.classList.contains("ya-free")) apply(drag.r);
    };
    app.addEventListener("pointerdown", (e) => {
      const h = e.target.closest(".ya-h"); if (h) { start(e, h.dataset.dir); return; }
      if (e.target.closest(".ya-bar") && !e.target.closest("button, input, a")) start(e, "move");
    });
    addEventListener("pointermove", (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy, r = { ...drag.r }, d = drag.dir;
      if (d === "move") { r.x += dx; r.y += dy; }
      else {
        if (d.includes("e")) r.w += dx;
        if (d.includes("s")) r.h += dy;
        if (d.includes("w")) { r.w -= dx; r.x += dx; if (r.w < MINW) { r.x -= MINW - r.w; } }
        if (d.includes("n")) { r.h -= dy; r.y += dy; if (r.h < MINH) { r.y -= MINH - r.h; } }
      }
      apply(clamp(r));
    });
    addEventListener("pointerup", () => {
      if (!drag) return; drag = null; document.body.classList.remove("ya-dragging");
      const b = app.getBoundingClientRect(); store.set("yaRect", { x: b.left, y: b.top, w: b.width, h: b.height });
    });
    app.querySelector(".ya-bar").addEventListener("dblclick", (e) => { if (!e.target.closest("button")) app.classList.toggle("ya-max"); });
    addEventListener("resize", () => { if (app.classList.contains("ya-free")) { const b = app.getBoundingClientRect(); apply(clamp({ x: b.left, y: b.top, w: b.width, h: b.height })); } });
  })();
  $("#yaApps").addEventListener("click", (e) => { const b = e.target.closest("[data-app]"); if (!b) return; if (POPUP_APPS.has(b.dataset.app)) openAppPopup(b.dataset.app); else showApp(b.dataset.app); });
  // Music panel → open an app
  $("#musicApps")?.addEventListener("click", (e) => { const b = e.target.closest("[data-app]"); if (b) openMusicApp(b.dataset.app); });
  $("#ytApp").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const a = b.dataset.act;
    if (a === "close") closeYtApp();
    else if (a === "min") minimiseYtApp();
    else if (a === "max") $("#ytApp").classList.toggle("ya-max");
    else if (a === "back") isDesktop ? (yaView?.canGoBack?.() && yaView.goBack()) : frames[curApp]?.contentWindow?.postMessage({ type: "focuspace-yt-cmd", cmd: "back" }, APPS[curApp].origin);
    else if (a === "fwd") isDesktop ? (yaView?.canGoForward?.() && yaView.goForward()) : frames[curApp]?.contentWindow?.postMessage({ type: "focuspace-yt-cmd", cmd: "fwd" }, APPS[curApp].origin);
    else if (a === "reload") yaView?.reload?.();
    else if (a === "home") yaView?.loadURL?.((APPS[curApp] || APPS.youtube).home);
  });
  $("#ytAppBtn").addEventListener("click", () => {
    const app = $("#ytApp");
    if (app.classList.contains("hidden") || app.classList.contains("ya-min")) openMusicApp(curApp); else minimiseYtApp();
  });
  if (isDesktop) window.focuspaceDesktop.onOpenYouTube?.((url) => openYtApp(url));
  {
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && realYt && !$("#ytApp").classList.contains("hidden") && !$("#ytApp").classList.contains("ya-min")) minimiseYtApp(); });
  }

  // ----- real youtube.com in its own window (YouTube doesn't allow itself inside other sites) -----
  let ytWin = null;
  function openYouTubeWindow(url = "https://www.youtube.com") {
    if (detectHelper()) { openYtApp(url); return; } // app or helper extension: the real YouTube opens inside focuspace
    if (!store.get("helperTip")) { store.set("helperTip", true); setTimeout(() => toast("To open YouTube inside focuspace, install the focuspace helper, then refresh this page"), 600); }
    const w = Math.min(1180, Math.round(screen.availWidth * 0.62)), h = Math.min(860, Math.round(screen.availHeight * 0.86));
    const left = Math.round((screen.availLeft || 0) + screen.availWidth - w - 24), top = Math.round((screen.availTop || 0) + (screen.availHeight - h) / 2);
    ytWin = window.open(url, "focuspace-youtube", `popup=yes,width=${w},height=${h},left=${left},top=${top}`);
    if (!ytWin) { toast("Your browser blocked the window. Allow pop-ups for this site"); return; }
    ytWin.focus();
    if (!store.get("ytPasteTip")) { store.set("ytPasteTip", true); setTimeout(() => toast("Tip: on YouTube press Share → Copy, then press Ctrl+V here to play it in focuspace"), 1200); }
  }
  // ----- bridge: the music-apps window (via the helper) ↔ the mini player bar -----
  let barSrc = "own"; // "own" = focuspace's own player, "ytw" = a music app in the window
  let ytw = null;     // last state reported by the app that's in the bar
  // what's playing right now, wherever it plays (used by the lyrics)
  // pasted Apple Music card: as tall as its content (no empty strip under it)
  addEventListener("message", (e) => {
    if (e.data?.type !== "focuspace-embed-size" || e.origin !== "https://embed.music.apple.com") return;
    const f = [...document.querySelectorAll("#musicEmbed iframe")].find((x) => x.contentWindow === e.source); if (!f) return;
    f.style.setProperty("height", Math.max(175, Math.min(+e.data.h || 0, innerHeight - 230)) + "px", "important");
    f.style.setProperty("min-height", "0", "important");
  });
  // the helper's frequent clock: exactly where the song is, and when that was measured
  addEventListener("message", (e) => {
    const d = e.data; if (!d || d.type !== "focuspace-yt-clock" || !ytw || !isFinite(d.t)) return;
    if (e.source !== ytwWin && !d.relay) return;
    ytw.t = d.t; ytw._at = d.at || Date.now(); ytw.rate = d.rate || 1; ytw.stall = !!d.stall; ytw.paused = false;
  });
  window.FS_nowPlaying = () => {
    try {
      if (barSrc === "ytw" && ytw?.has) {
        const t = typeof ytw.t === "number" ? ytw.t + (ytw.paused || ytw.stall ? 0 : Math.max(0, Date.now() - (ytw._at || Date.now())) / 1000 * (ytw.rate || 1)) : null;
        return { title: ytw.title || "", artist: ytw.channel || "", t, dur: ytw.dur || 0, playing: !ytw.paused, key: (ytw.v || ytw.title || "") + "|" + (ytw.channel || "") };
      }
      if (ytPlayer?.getVideoData && !$("#player").classList.contains("hidden")) {
        const d = ytPlayer.getVideoData() || {};
        if (!d.title) return null;
        return { title: d.title, artist: d.author || "", t: ytPlayer.getCurrentTime?.() || 0, dur: ytPlayer.getDuration?.() || 0, playing: ytPlayer.getPlayerState?.() === 1, key: d.video_id || d.title };
      }
    } catch {}
    return null;
  };
  let ytwWin = null, ytwOrigin = null; // which app frame the bar controls
  let ytwDismissed = null;
  const appHello = new Set();
  const NEED_HELPER = "1.19.0";
  const verLess = (a, b) => { const x = String(a || "0").split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0); } return false; };
  function checkHelperLink(key) {
    // shown inside the window if the helper is old or the app didn't load
    if (isDesktop) return;
    const ver = document.documentElement.dataset.focuspaceExtVersion;
    const w = $("#yaWarn");
    if (!ver || verLess(ver, NEED_HELPER)) {
      w.innerHTML = `Your focuspace helper is out of date${ver ? ` (${ver})` : ""}. Update it to ${NEED_HELPER} for Spotify, Apple Music and SoundCloud, and so songs show in the mini player: <a href="focuspace-helper.zip" download>download the new helper</a>, replace the old folder with it, then press reload ↻ on it in chrome://extensions.`;
      w.classList.remove("hidden"); return;
    }
    setTimeout(() => {
      if (appHello.has(key) || !frames[key]) return;
      frames[key].contentWindow?.postMessage({ type: "focuspace-yt-cmd", cmd: "state" }, APPS[key].origin);
      setTimeout(() => { if (!appHello.has(key) && frames[key] && curApp === key) showYtStuck(key); }, 2500);
    }, 7000);
  }
  // the app didn't show (grey sad face): usually it wants you to sign in or accept cookies first
  function showYtStuck(key = curApp) {
    const A = APPS[key], w = $("#yaWarn");
    w.innerHTML = `${A.name} didn't load here? It may want you to sign in or accept cookies first.
      <button class="ya-wbtn" data-fix="signin">Open ${A.name} in a tab</button>
      <button class="ya-wbtn" data-fix="reload">Reload</button>`;
    w.classList.remove("hidden");
  }
  $("#yaWarn").addEventListener("click", (e) => {
    const b = e.target.closest("[data-fix]"); if (!b) return;
    const key = curApp, A = APPS[key];
    if (b.dataset.fix === "signin") {
      window.open(A.home, "_blank", "noopener");
      $("#yaWarn").innerHTML = `Sign in there (and accept any pop-ups), then come back and press <button class="ya-wbtn" data-fix="reload">Reload</button>`;
    } else {
      $("#yaWarn").classList.add("hidden");
      if (frames[key]) { appHello.delete(key); frames[key].src = A.home; setTimeout(() => { if (!appHello.has(key) && frames[key] && curApp === key) showYtStuck(key); }, 9000); }
    }
  });
  const popupStandIns = new WeakSet();
  const shuffleSynced = new WeakSet();
  const sendToApp = (win, origin, msg) => {
    if (win && popupStandIns.has(win)) window.postMessage({ ...msg, type: "focuspace-relay-cmd", app: win.popup }, location.origin);
    else win?.postMessage(msg, origin);
  };
  const ytwCmd = (cmd, value) => {
    const win = ytwWin || $("#yaView")?.contentWindow, origin = ytwOrigin || (APPS[curApp] || APPS.youtube).origin;
    sendToApp(win, origin, { type: "focuspace-yt-cmd", cmd, value });
  };
  function barShowYtw(st) {
    const pl = $("#player");
    if (barSrc !== "ytw") {
      barSrc = "ytw";
      if (ytReady() && [1, 3].includes(ytPlayer.getPlayerState?.())) ytPlayer.pauseVideo(); // one thing at a time
    }
    const A = APPS[st.app] || APPS.youtube;
    pl.dataset.kind = "youtube"; pl.dataset.src = "ytw"; pl.dataset.app = st.app || "youtube";
    pl.style.setProperty("--app", A.color);
    const inSite = !!ytwWin && $("#musicEmbed iframe")?.contentWindow === ytwWin;
    pl.classList.remove("hidden"); if (!inSite) pl.classList.add("min");
    pl.classList.toggle("is-playing", !st.paused && !st.ended);
    pl.classList.toggle("muted", !!st.muted || st.volume === 0);
    $("#playerTitle").textContent = st.title || A.name;
    $("#pbSub").textContent = st.channel || A.name;
    const art = st.art || (st.v ? `https://i.ytimg.com/vi/${st.v}/mqdefault.jpg` : "");
    if ($("#pbArt").dataset.v !== art) { $("#pbArt").dataset.v = art; setArt(art || null, "youtube"); }
    if (document.activeElement !== $("#pbVol") && st.volume != null) { $("#pbVol").value = st.muted ? 0 : st.volume; paintVol(); }
    document.body.classList.add("has-music");
    $('[data-panel="musicPanel"]')?.classList.add("playing");
  }
  function barBackToOwn() {
    if (barSrc !== "ytw") return;
    barSrc = "own"; ytw = null; ytwWin = null; ytwOrigin = null;
    delete $("#player").dataset.src; delete $("#player").dataset.app; delete $("#pbArt").dataset.v;
    const url = store.get("music");
    if (url && ytPlayer) { // put the bar back to focuspace's own song (paused)
      const h = history.find((x) => x.url === url);
      $("#playerTitle").textContent = h ? h.title : "Now playing";
      $("#pbSub").textContent = "YouTube";
      const id = ytId(url); setArt(id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null, $("#player").dataset.kind);
      $("#player").classList.remove("is-playing");
    } else {
      $("#player").classList.add("hidden"); document.body.classList.remove("has-music");
      $('[data-panel="musicPanel"]')?.classList.remove("playing");
    }
  }
  const popupSrc = {}; // a stable stand-in "window" for each app that runs in its own window
  window.addEventListener("message", (e) => {
    const relayed = e.origin === location.origin && e.source === window && e.data && e.data.relay && POPUP_APPS.has(e.data.relayApp);
    const key = relayed ? e.data.relayApp : appByOrigin(e.origin);
    if (!key || !e.data || typeof e.data.type !== "string") return;
    if (relayed && !popupSrc[key]) { popupSrc[key] = { popup: key }; popupStandIns.add(popupSrc[key]); }
    const src = relayed ? popupSrc[key] : e.source;
    const srcOrigin = relayed ? location.origin : e.origin;
    e = { data: e.data, source: src, origin: srcOrigin, relayed };
    const d = { ...e.data, app: key };
    if (d.type === "focuspace-yt-hello" && embedAutoplay && Date.now() - embedAutoplay < 30000 && e.source === $("#musicEmbed iframe")?.contentWindow) {
      const win = e.source, org = e.origin; embedAutoplay = 0;
      if (settings.ytShuffle) setTimeout(() => sendToApp(win, org, { type: "focuspace-yt-cmd", cmd: "shuffle", value: true }), 500);
      [900, 2000, 3500, 6000, 9000, 13000].forEach((ms) => setTimeout(() => { if (!(ytw && ytwWin === win && !ytw.paused)) sendToApp(win, org, { type: "focuspace-yt-cmd", cmd: "play" }); }, ms));
    }
    if (d.type === "focuspace-yt-hello" && appAutoplay && appAutoplay.app === key && Date.now() - appAutoplay.at < 30000) {
      const win = e.source, org = e.origin; appAutoplay = null;
      if (settings.ytShuffle) setTimeout(() => sendToApp(win, org, { type: "focuspace-yt-cmd", cmd: "shuffle", value: true }), 1500);
      [2500, 4500, 7000, 10000].forEach((ms) => setTimeout(() => { if (!(ytw && ytwWin === win && !ytw.paused)) sendToApp(win, org, { type: "focuspace-yt-cmd", cmd: "play" }); }, ms));
    }
    if (d.type === "focuspace-yt-hello") { if (!e.relayed) e.source?.postMessage({ type: "focuspace-yt-cmd", cmd: "glass", value: settings.perfYtGlass !== false }, e.origin); appHello.add(key); if (key === curApp) $("#yaWarn")?.classList.add("hidden"); return; }
    if (d.type === "focuspace-yt-started") {
      // you started something from inside the window: tuck the window away, the bar takes over
      if (d.byClick && !e.relayed && !$("#ytApp").classList.contains("hidden") && !$("#ytApp").classList.contains("ya-min")) setTimeout(minimiseYtApp, 900);
    } else if (d.type === "focuspace-yt-state") {
      const fromBarApp = e.source === ytwWin;
      if (d.has && ytwDismissed === (d.v || d.title) && (d.paused || d.ended)) return; // you closed it from the bar
      if (d.has && (!d.paused || fromBarApp || barSrc !== "ytw")) {
        // another app started playing: pause the one that was in the bar
        if (!fromBarApp && !d.paused && ytwWin && ytwWin !== e.source) sendToApp(ytwWin, ytwOrigin, { type: "focuspace-yt-cmd", cmd: "pause" });
        ytwWin = e.source; ytwOrigin = e.origin;
        ytwDismissed = null; ytw = d; ytw._at = d.at || Date.now(); barShowYtw(d);
        if (d.app && d.app !== "youtube" && !d.paused && !shuffleSynced.has(e.source)) { shuffleSynced.add(e.source); setTimeout(() => sendToApp(e.source, e.origin, { type: "focuspace-yt-cmd", cmd: "shuffle", value: !!settings.ytShuffle }), 600); setTimeout(() => sendToApp(e.source, e.origin, { type: "focuspace-yt-cmd", cmd: "repeat", value: !!settings.musicRepeat }), 900); }
      } else if (!d.has && fromBarApp && barSrc === "ytw") { ytw = null; barBackToOwn(); }
    }
  });
  // the bar's buttons control the YouTube window while it's the one playing
  $("#player").addEventListener("click", (e) => {
    if (barSrc !== "ytw") return;
    const b = e.target.closest("#pbPlay, #pbPrev, #pbNext, #playerClose, #pbCenter, #pbQueue"); if (!b) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (b.id === "pbPlay") { $("#player").classList.toggle("is-playing"); ytwCmd("toggle"); }
    else if (b.id === "pbPrev") ytwCmd("prev");
    else if (b.id === "pbNext") ytwCmd("next");
    else if (b.id === "playerClose") { ytwDismissed = ytw?.v || ytw?.title || null; ytwCmd("pause"); barBackToOwn(); }
    else if (b.id === "pbCenter" && ytwWin && $("#musicEmbed iframe")?.contentWindow === ytwWin) { if (ytw?.app === "apple") $("#player").classList.toggle("min"); } // pasted Apple Music link: open / close its card right here (Spotify: stays a slim bar)
    else if (ytw && POPUP_APPS.has(ytw.app)) openAppPopup(ytw.app); // its own window: bring it to the front
    else if (appWindowOpen() && curApp === (ytw?.app || curApp)) minimiseYtApp(); // click again: tuck it away
    else openYtApp(undefined, ytw?.app); // title / queue: bring that app's window back
  }, true);
  $("#pbVol").addEventListener("input", (e) => { if (barSrc === "ytw") { e.stopImmediatePropagation(); ytwCmd("volume", +e.target.value); } }, true);
  // starting focuspace's own music pauses the YouTube window
  const _loadMusic = loadMusic;
  loadMusic = function (...args) { if (barSrc === "ytw") { ytwCmd("pause"); barSrc = "own"; delete $("#player").dataset.src; delete $("#player").dataset.app; delete $("#pbArt").dataset.v; } return _loadMusic.apply(this, args); };
  $("#pwOpenYt")?.addEventListener("click", () => openYouTubeWindow($("#pwQ").value.trim() ? `https://www.youtube.com/results?search_query=${encodeURIComponent($("#pwQ").value.trim())}` : undefined));
  // paste any YouTube / Spotify / Apple Music link anywhere (outside a text box) to play it
  document.addEventListener("paste", (e) => {
    if (e.target.closest?.("input, textarea, [contenteditable='true']")) return;
    if ($("#themesPanel")?.classList.contains("open")) {   // Backgrounds is open: what you paste becomes the background
      const file = [...(e.clipboardData?.files || [])].find((f) => /^image\//.test(f.type));
      const txt = (e.clipboardData?.getData("text") || "").trim();
      if (file) { e.preventDefault(); const r = new FileReader(); r.onload = () => { settings.videoBg = null; saveSettings(); applyVideo(); setCustomBg(r.result); toast("Background set"); }; r.readAsDataURL(file); return; }
      if (/^https?:\/\//.test(txt)) {
        e.preventDefault();
        if (ytId(txt) || isFileVideo(txt)) { settings.videoBg = txt; store.set("videoFromLib", false); saveSettings(); applyVideo(); $("#videoInput").value = txt; toast("Video background set"); return; }
        const img = new Image();
        img.onload = () => { settings.videoBg = null; saveSettings(); applyVideo(); setCustomBg(txt); toast("Background set"); };
        img.onerror = () => toast("That link isn't a picture or a video");
        img.src = txt; return;
      }
      return;
    }
    const text = (e.clipboardData?.getData("text") || "").trim();
    if (!/^https?:\/\//.test(text)) return;
    const em = embedUrl(text);
    if (em.error) return;
    e.preventDefault();
    loadMusic(text, true, null, true);
    toast("🎵 Playing the link you pasted");
  });

  // ----- Lofi Girl live streams -----
  const LOFI_CHANNEL = "UCSJ4gkVC6NrvII8umztf0Ow";
  const LOFI_BASE = [
    { id: "jfKfPfyJRdk", name: "lofi hip hop radio 📚 beats to relax/study to" },
    { id: "rUxyKA_-grg", name: "lofi hip hop radio 💤 beats to sleep/chill to" },
    { id: "4xDzrJKXOOY", name: "synthwave radio 🌌 beats to chill/game to" },
    { id: "nWjC1RnLYbM", name: "peaceful piano radio 🎹 music to focus/study to" },
  ];
  function lofiList() {
    const live = store.get("lofiLive", null);
    const extra = (live?.list || []).filter((x) => !LOFI_BASE.some((b) => b.id === x.id));
    return [...LOFI_BASE, ...extra];
  }
  async function refreshLofi() { // when signed in to YouTube: ask for Lofi Girl's current live streams (cached 12h)
    const live = store.get("lofiLive", null);
    if (!ytSignedIn() || (live && Date.now() - live.t < 12 * 3600000)) return;
    try {
      const j = await ytFetch("search", { part: "snippet", channelId: LOFI_CHANNEL, eventType: "live", type: "video", maxResults: 15 });
      const list = (j.items || []).map((it) => ({ id: it.id.videoId, name: it.snippet.title.replace(/&amp;/g, "&").replace(/&#39;/g, "'") }));
      store.set("lofiLive", { t: Date.now(), list });
      renderLofi(); if (pwSideTab === "live") renderSide();
    } catch {}
  }
  if (settings.lofiBg === undefined) { settings.lofiBg = true; settings.lofiMusic = true; }
  $("#lofiBg").checked = settings.lofiBg; $("#lofiMusic").checked = settings.lofiMusic;
  $("#lofiBg").addEventListener("change", (e) => { settings.lofiBg = e.target.checked; saveSettings(); });
  $("#lofiMusic").addEventListener("change", (e) => { settings.lofiMusic = e.target.checked; saveSettings(); });
  const lofiUrl = (id) => `https://www.youtube.com/watch?v=${id}`;
  function lofiCards(compact) {
    const cur = store.get("lofiCurrent", null);
    return lofiList().map((s) => `<button class="lofi-card ${s.id === cur ? "active" : ""}" data-lofi="${s.id}" title="${escapeHtml(s.name)}">
      <span class="lofi-thumb" style="background-image:url('https://i.ytimg.com/vi/${s.id}/mqdefault.jpg')"><i class="live-badge">${icon("live")} LIVE</i></span>
      <span class="lofi-name">${escapeHtml(s.name)}</span></button>`).join("");
  }
  function chooseLofi(id) {
    const s = lofiList().find((x) => x.id === id); if (!s) return;
    if (!settings.lofiBg && !settings.lofiMusic) { toast("Turn on “background” or “music” first"); return; }
    store.set("lofiCurrent", id);
    if (settings.lofiBg) { settings.videoBg = lofiUrl(id); store.set("videoFromLib", true); saveSettings(); applyVideo(); $("#videoInput").value = settings.videoBg; }
    if (settings.lofiMusic) loadMusic(lofiUrl(id), true, s.name);
    toast(`📻 ${s.name.split(/ [-–] | beats| music/)[0]}`);
    renderLofi(); if (pwSideTab === "live") renderSide();
  }
  function renderLofi() {
    $("#lofiGrid").innerHTML = lofiCards();
    $("#lofiBgOff").classList.toggle("hidden", !(settings.videoBg && lofiList().some((x) => settings.videoBg.includes(x.id))));
  }
  $("#lofiGrid").addEventListener("click", (e) => { const b = e.target.closest("[data-lofi]"); if (b) chooseLofi(b.dataset.lofi); });
  $("#lofiBgOff").addEventListener("click", () => { settings.videoBg = null; saveSettings(); applyVideo(); store.set("lofiCurrent", null); renderLofi(); });

  // ----- Ambient: YouTube window side panel -----
  let pwSideTab = "next";
  function renderSide() {
    const side = $("#pwSide"); if (!side) return;
    const tabs = [["next", "Up next"], ["live", "Lofi live"], ["mine", "Playlists"], ["liked", "Liked"]];
    if (ytData.results) tabs.push(["results", "Results"]);
    let body = "";
    if (pwSideTab === "next") body = queueHtml();
    else if (pwSideTab === "live") body = `<div class="lofi-grid one">${lofiCards()}</div>`;
    else if (!ytLinked()) body = `<div class="pw-signin"><p class="muted small">Sign in to YouTube to see your playlists and liked videos here.</p><button class="btn primary small" data-act="signin">Sign in with YouTube</button></div>`;
    else if (pwSideTab === "mine") body = (ytData.playlists || []).length ? `<ul class="yt-list">` + ytData.playlists.map((p) => ytRow(`data-pl="${p.id}" data-title="${escapeHtml(p.snippet.title)}"`, p.snippet, `${p.contentDetails?.itemCount ?? ""} videos`)).join("") + `</ul>` : `<p class="muted small">No playlists yet.</p>`;
    else if (pwSideTab === "liked") body = (ytData.liked || []).length ? `<ul class="yt-list">` + ytData.liked.map((v, i) => ytRow(`data-liked="${i}"`, v.snippet, v.snippet.channelTitle)).join("") + `</ul>` : `<p class="muted small">No liked videos yet.</p>`;
    else if (pwSideTab === "results") body = ytData.results?.length ? `<ul class="yt-list">` + ytData.results.map((r) => r.id.kind === "youtube#playlist"
        ? ytRow(`data-pl="${r.id.playlistId}" data-title="${escapeHtml(r.snippet.title)}"`, r.snippet, "Playlist · " + r.snippet.channelTitle)
        : ytRow(`data-v="${r.id.videoId}" data-title="${escapeHtml(r.snippet.title)}"`, r.snippet, r.snippet.channelTitle)).join("") + `</ul>` : `<p class="muted small">${ytBusy ? "Searching…" : "No results."}</p>`;
    side.innerHTML = `<div class="pw-side-tabs">${tabs.map(([k, n]) => `<button class="${k === pwSideTab ? "active" : ""}" data-side="${k}">${n}</button>`).join("")}</div><div class="pw-side-body">${body}</div>`;
    fillTitles(side);
    $(".q-list li.now", side)?.scrollIntoView({ block: "nearest" });
  }
  $("#pwSide").addEventListener("click", (e) => {
    const t = e.target.closest("[data-side]"); if (t) { pwSideTab = t.dataset.side; renderSide(); if (pwSideTab === "live") refreshLofi(); return; }
    if (e.target.closest('[data-act="signin"]')) { ytConnect(); return; }
    const lofi = e.target.closest("[data-lofi]"); if (lofi) { chooseLofi(lofi.dataset.lofi); return; }
    const li = e.target.closest("li"); if (!li) return;
    if (li.dataset.qi || li.dataset.qurl) { onQueueClick(e); return; }
    if (li.dataset.pl) loadMusic(`https://www.youtube.com/playlist?list=${li.dataset.pl}`, true, li.dataset.title);
    else if (li.dataset.v) loadMusic(`https://www.youtube.com/watch?v=${li.dataset.v}`, true, li.dataset.title);
    else if (li.dataset.liked) {
      const ids = ytData.liked.map((v) => v.id);
      store.set("music", "https://www.youtube.com/playlist?list=LL");
      showPlayer({ kind: "youtube", ids, index: +li.dataset.liked, list: null }, "https://www.youtube.com/playlist?list=LL", true);
    }
  });
  $("#pwSearch").addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = $("#pwQ").value.trim(); if (!q) return;
    if (!ytSignedIn() && !store.get("ytConnected")) { toast("Sign in to YouTube to search (Music → YouTube)"); pwSideTab = "mine"; renderSide(); return; }
    pwSideTab = "results"; renderSide();
    await ytSearch(q); renderSide();
  });
  $("#musicForm").addEventListener("submit", (e) => { e.preventDefault(); loadMusic($("#musicInput").value, true, null, true); $("#musicInput").value = ""; });
  const presets = [["Lofi beats (live)", "https://www.youtube.com/watch?v=jfKfPfyJRdk"]];
  $("#musicPresets").innerHTML = presets.map(([n, u]) => `<button data-url="${u}">${n}</button>`).join("");
  $("#musicPresets").addEventListener("click", (e) => { if (e.target.dataset.url) loadMusic(e.target.dataset.url); });
  const savedMusic = store.get("music", null);
  { const rp = store.get("musicPos", null); if (rp && rp.url === savedMusic) musicResume = rp; }
  if (savedMusic && (!appForUrl(savedMusic) || appForUrl(savedMusic) === "apple" || appForUrl(savedMusic) === "spotify")) {
    const e = embedUrl(savedMusic);
    if (!e.error) showPlayer(e, savedMusic, false); // ready, waiting for you to press play
  } else if (savedMusic) store.set("music", null); // Spotify / Apple Music / SoundCloud live in the big window, not the small player
  renderHistory();

  // ---------- backgrounds ----------
  const themes = {
    dusk:     { name: "Dusk",      css: "radial-gradient(ellipse at 20% 10%, #f8b195 0%, transparent 50%), radial-gradient(ellipse at 80% 30%, #c06c84 0%, transparent 55%), linear-gradient(160deg, #6c5b7b 0%, #355c7d 100%)" },
    forest:   { name: "Forest",    css: "radial-gradient(ellipse at 30% 0%, #a8c69f 0%, transparent 50%), linear-gradient(170deg, #3a6152 0%, #1d3a32 60%, #0f1f1b 100%)" },
    ocean:    { name: "Ocean",     css: "radial-gradient(ellipse at 70% 0%, #89f7fe 0%, transparent 45%), linear-gradient(180deg, #2a6f97 0%, #014f86 50%, #012a4a 100%)" },
    sunrise:  { name: "Sunrise",   css: "radial-gradient(circle at 50% 110%, #ffd27f 0%, #ff9a8b 30%, transparent 65%), linear-gradient(180deg, #4b6cb7 0%, #e8a0bf 100%)" },
    aurora:   { name: "Aurora",    css: "radial-gradient(ellipse at 20% 20%, #43e97b55 0%, transparent 45%), radial-gradient(ellipse at 70% 40%, #38f9d755 0%, transparent 45%), radial-gradient(ellipse at 50% 80%, #a18cd155 0%, transparent 55%), linear-gradient(180deg, #0b1026 0%, #141e3c 100%)" },
    lavender: { name: "Lavender",  css: "radial-gradient(ellipse at 80% 20%, #fbc2eb 0%, transparent 55%), linear-gradient(150deg, #a18cd1 0%, #7f6bb3 100%)" },
    desert:   { name: "Desert",    css: "radial-gradient(circle at 70% 25%, #fff1c1 0%, transparent 18%), linear-gradient(180deg, #f6d365 0%, #fda085 55%, #b5654a 100%)" },
    midnight: { name: "Midnight",  css: "radial-gradient(ellipse at 50% 0%, #2c3e70 0%, transparent 60%), linear-gradient(180deg, #0f0c29 0%, #24243e 100%)" },
    matcha:   { name: "Matcha",    css: "radial-gradient(ellipse at 20% 80%, #e2f0cb 0%, transparent 50%), linear-gradient(140deg, #8fb996 0%, #4f7c63 100%)" },
  };

  // ---------- live effects (canvas) ----------
  const fx = window.FSfx = (() => {
    const cv = document.getElementById("fx");
    const c = cv.getContext("2d");
    let W = 0, H = 0, dpr = 1, mode = "none", parts = [], raf = 0, last = 0, shooting = null;
    const rnd = (a, b) => a + Math.random() * (b - a);
    function resize() {
      dpr = settings.perfFxFull === false ? 1 : Math.min(1.25, window.devicePixelRatio || 1); // rain/snow look the same, far less work
      W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr;
      cv.style.width = innerWidth + "px"; cv.style.height = innerHeight + "px";
      resizeGround(); lastScan = 0;
      if (mode !== "none") seed();
    }
    function make() {
      if (mode === "rain") return { x: rnd(-W * 0.2, W), y: rnd(-H, H), z: rnd(0.4, 1) };
      if (mode === "snow") { const z = Math.pow(Math.random(), 1.6); return { x: rnd(-W * 0.1, W * 1.1), y: rnd(-H, H), z, r: (0.7 + z * 3.4) * dpr, v: (0.28 + z * 1.15) * dpr, p: rnd(0, 6.28), ps: rnd(0.006, 0.018), sw: (0.15 + z * 0.7) * dpr }; }
      if (mode === "fireflies") return { x: rnd(0, W), y: rnd(H * 0.3, H), a: rnd(0, 6.28), p: rnd(0, 6.28), v: rnd(0.2, 0.6) };
      if (mode === "stars") return { x: rnd(0, W), y: rnd(0, H * 0.75), r: rnd(0.4, 1.6) * dpr, p: rnd(0, 6.28), f: rnd(0.5, 2) };
      if (mode === "leaves") return { x: rnd(-W * 0.1, W), y: rnd(-H, 0), s: rnd(10, 18) * dpr, v: rnd(0.6, 1.4) * dpr, a: rnd(0, 6.28), va: rnd(-0.03, 0.03), p: rnd(0, 6.28), c: ["#d9622b", "#e8a33d", "#b8401f", "#f0c05a", "#8c3a1c"][Math.floor(rnd(0, 5))] };
      if (mode === "petals") return { x: rnd(-W * 0.2, W), y: rnd(-H, 0), s: rnd(6, 11) * dpr, v: rnd(0.5, 1.1) * dpr, a: rnd(0, 6.28), va: rnd(-0.04, 0.04), p: rnd(0, 6.28), c: ["#ffd1dc", "#ffb7c9", "#ffe4ec", "#f8a5bd"][Math.floor(rnd(0, 4))] };
      if (mode === "embers") return { x: rnd(W * 0.05, W * 0.95), y: rnd(H * 0.55, H * 1.1), v: rnd(0.4, 1.3) * dpr, r: rnd(0.8, 2.4) * dpr, p: rnd(0, 6.28), life: rnd(0.4, 1) };
      if (mode === "fog") return { x: rnd(-W * 0.3, W), y: rnd(H * 0.35, H), r: rnd(0.25, 0.5) * W, v: rnd(0.05, 0.2) * dpr, o: rnd(0.05, 0.12) };
    }
    function count() {
      const area = (innerWidth * innerHeight) / (1400 * 850);
      return Math.round(area * (settings.perfFxFull === false ? 0.45 : 1) * ({ rain: 900, snow: 300, fireflies: 45, stars: 260, fog: 7, embers: 70, leaves: 45, petals: 70 }[mode] || 0));
    }
    function seed() { parts = Array.from({ length: count() }, make); }
    // soft round snowflake images (drawn once, reused for every flake)
    const sprite = (soft) => {
      const cv2 = document.createElement("canvas"); cv2.width = cv2.height = 64;
      const g2 = cv2.getContext("2d"), gr = g2.createRadialGradient(32, 32, 0, 32, 32, 32);
      if (soft) { gr.addColorStop(0, "rgba(255,255,255,.9)"); gr.addColorStop(0.35, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)"); }
      else { gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.3, "rgba(255,255,255,.95)"); gr.addColorStop(0.45, "rgba(240,246,255,.5)"); gr.addColorStop(1, "rgba(255,255,255,0)"); }
      g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64); return cv2;
    };
    const flakeSharp = sprite(false), flakeSoft = sprite(true);
    let windT = Math.random() * 10;
    // a little unevenness and a few glints on the snow's surface
    const bump = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(i * 0.13) * 0.6 + Math.sin(i * 0.051 + 2) * 0.9 + Math.sin(i * 0.31 + 4) * 0.2);
    const glints = Array.from({ length: 34 }, () => ({ u: Math.random(), d: Math.random(), p: Math.random() * 6.28, s: 0.02 + Math.random() * 0.04 }));

    // ===== things land: snow piles up at the bottom and on buttons, rain beads and rolls off, leaves gather =====
    const COL = 4;                 // ground is measured in 4px columns
    let ground = new Float32Array(1), cols = [], beads = [], splashes = [], rested = [], balls = [], lastScan = 0;
    const groundMax = () => H * 0.065;
    const gAt = (x) => { const i = x / COL, a = Math.floor(i), f = i - a; return (ground[a] || 0) * (1 - f) + (ground[a + 1] || 0) * f; };
    function groundSurf(x) { return mode === "snow" ? H - gAt(x) : (mode === "leaves" || mode === "petals") ? H - 5 * dpr : H; }
    let gMax = new Float32Array(1);
    const gPhase = Math.random() * 6.28;
    function resizeGround() {
      const n = Math.ceil(W / COL) + 2, old = ground, g = new Float32Array(n);
      gMax = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const u = i / n, edge = Math.max(0, 1 - Math.min(u, 1 - u) / 0.1); // deeper in the corners
        gMax[i] = groundMax() * (0.42 + 0.42 * (0.5 + 0.5 * Math.sin(u * 7.5 + gPhase)) + 0.08 * Math.sin(u * 21 + gPhase * 2) + 0.45 * edge * edge);
      }
      for (let i = 0; i < n; i++) g[i] = old[Math.min(old.length - 1, Math.floor(i * old.length / n))] || 0;
      ground = g;
    }
    function addGround(x, amt) {
      const c = Math.round(x / COL);
      for (let k = -4; k <= 4; k++) { const i = c + k; if (i < 0 || i >= ground.length) continue; ground[i] = Math.min(gMax[i] || groundMax(), ground[i] + amt * Math.exp(-(k * k) / 6)); }
    }
    function relaxGround() { // snow slides until slopes are gentle, so it forms soft drifts
      for (let pass = 0; pass < 2; pass++) relaxOnce();
    }
    function relaxOnce() {
      const lim = COL * 0.42;
      for (let i = 0; i < ground.length - 1; i++) {
        const d = ground[i] - ground[i + 1];
        if (d > lim) { const m = (d - lim) / 2; ground[i] -= m; ground[i + 1] += m; } else if (-d > lim) { const m = (-d - lim) / 2; ground[i] += m; ground[i + 1] -= m; }
      }
    }
    // buttons, the player and open panels are "roofs" that catch things
    let clumps = [];   // snow sliding off something that went away
    const ROOFS = ".corner .cbtn, .views, #player:not(.hidden), .scene-switch, .panel.open, .brand-menu:not(.hidden)";
    function scanRoofs() {
      const next = [];
      document.querySelectorAll(ROOFS).forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 20 || r.height < 14 || r.top < 30 || r.top > innerHeight) return;
        if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true, opacityProperty: true, visibilityProperty: true })) return;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || +cs.opacity < 0.5) return;
        let hiddenUp = false; for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) { const ps = getComputedStyle(p); if (+ps.opacity < 0.2 || ps.visibility === "hidden" || ps.display === "none") { hiddenUp = true; break; } }
        if (hiddenUp) return;
        const x0 = r.left * dpr, x1 = r.right * dpr, top = r.top * dpr;
        const prev = cols.find((c) => c.el === el);
        if (prev && Math.abs(prev.x0 - x0) < 3 && Math.abs(prev.top - top) < 3 && Math.abs(prev.x1 - x1) < 3) { next.push(prev); return; }
        const n = Math.max(2, Math.round((x1 - x0) / COL) + 1);
        const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, r.height / 2) * dpr;
        const cap = Math.min(11, r.width * 0.16 + 3) * dpr;
        // the top edge as it really is: flat in the middle, curving down around the rounded corners
        const prof = new Float32Array(n), slope = new Float32Array(n), max = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const e = Math.max(0, Math.min(i * COL, x1 - x0 - i * COL));
          prof[i] = e < rad ? rad - Math.sqrt(Math.max(0, rad * rad - (rad - e) * (rad - e))) : 0;
        }
        for (let i = 0; i < n; i++) slope[i] = ((prof[Math.min(n - 1, i + 1)] - prof[Math.max(0, i - 1)]) / (2 * COL)) * (i * COL < (x1 - x0) / 2 ? 1 : 1);
        // snow only stays where it isn't too steep, and thins out as the curve drops away
        for (let i = 0; i < n; i++) { const k = Math.abs(slope[i]); max[i] = k > 1.6 ? 0 : cap * Math.pow(1 / (1 + k * k), 1.4); }
        next.push({ el, x0, x1, top, n, rad, prof, slope, map: new Float32Array(n), max });
      });
      cols.forEach((c) => {
        if (next.includes(c)) return;
        c.dead = true;
        // whatever was sitting on it falls off (snow in little clumps) instead of vanishing
        if (mode === "snow") for (let i = 0; i < c.n; i += 2) {
          const h = c.map[i]; if (h < 0.8 * dpr) continue;
          const x = c.x0 + i * COL, y = c.top + c.prof[i] - h / 2;
          for (let k = 0; k < Math.min(3, Math.ceil(h / (2.5 * dpr))); k++)
            if (clumps.length < 400) clumps.push({ x: x + rnd(-2, 2) * dpr, y: y - k * 2 * dpr, vx: rnd(-0.25, 0.25) * dpr, vy: rnd(0, 0.4) * dpr, r: rnd(1.4, 2.6) * dpr, amt: Math.min(h, 2.5 * dpr) });
        }
      });
      cols = next;
    }
    // where does something moving from (px,py) to (x,y) land? on a roof, the ground, or nowhere yet
    function landing(px, py, x, y) {
      for (const c of cols) {
        if (x < c.x0 || x > c.x1) continue;
        const i = Math.max(0, Math.min(c.n - 1, Math.round((x - c.x0) / COL)));
        if (Math.abs(c.slope[i]) > 2.2) continue; // the near-vertical sides don't catch anything
        const surf = c.top + c.prof[i] - c.map[i];
        if (py <= surf && y >= surf) return { c, i, y: surf };
      }
      const gs = groundSurf(x);
      if (y >= gs) return { y: gs };
      return null;
    }
    const roofIdx = (c, x) => Math.max(0, Math.min(c.n - 1, (x - c.x0) / COL));
    const roofY = (c, x) => { const f = roofIdx(c, x), a = Math.floor(f), b = Math.min(c.n - 1, a + 1), t = f - a; return c.top + c.prof[a] * (1 - t) + c.prof[b] * t; };
    const roofSlope = (c, x) => c.slope[Math.round(roofIdx(c, x))];
    function addCap(c, i, amt) {
      for (let k = -2; k <= 2; k++) { const j = i + k; if (j < 0 || j >= c.n) continue; c.map[j] = Math.min(c.max[j], c.map[j] + amt * Math.exp(-(k * k) / 2)); }
    }
    function splash(x, y, n = 3) {
      if (splashes.length > 260) return;
      for (let k = 0; k < n; k++) splashes.push({ x, y: y - 1, vx: rnd(-1.4, 1.4) * dpr, vy: rnd(-2.6, -0.8) * dpr, life: rnd(14, 24) });
    }
    function clearWorld() { ground.fill(0); cols = []; beads = []; splashes = []; rested = []; balls = []; drag = null; }

    // ----- snowman: roll snowballs from the snow at the bottom, stack three -----
    let drag = null, snowTipShown = !!store.get("snowmanTip");
    const UI = "button, a, input, textarea, select, label, iframe, [contenteditable], .panel, .player, .ytapp, .glass, nav, .brand-wrap, .cbtn, .views, .scene-switch, .welcome, .toast";
    const ballAt = (x, y) => { for (let i = balls.length - 1; i >= 0; i--) { const b = balls[i]; if (Math.hypot(x - b.x, y - b.y) <= b.r + 5 * dpr) return b; } return null; };
    const topOf = (b) => { let t = b; for (let up; (up = balls.find((o) => o.on === t)); ) t = up; return t; };
    function settle(b) {
      let best = null;
      for (const o of balls) {
        if (o === b) continue;
        const t = topOf(o);
        if (t === b || Math.abs(t.x - b.x) > t.r * 1.05 || t.r < b.r * 0.55) continue;
        if (b.y > t.y + t.r) continue; // you have to drop it on top
        if (!best || t.y < best.y) best = t;
      }
      if (best) { b.on = best; b.x = best.x; b.y = best.y - best.r - b.r * 0.78; }
      else { b.on = null; b.y = groundSurf(b.x) - b.r * 0.82; }
      b.face = b.arms = b.hat = false;
      // three balls, each smaller than the one below = a snowman
      balls.filter((o) => !o.on).forEach((base) => {
        const chain = [base]; for (let up; (up = balls.find((o) => o.on === chain[chain.length - 1])); ) chain.push(up);
        chain.forEach((o) => { o.face = o.arms = false; });
        if (chain.length >= 3 && chain[1].r <= chain[0].r * 1.05 && chain[2].r <= chain[1].r * 1.05) {
          chain[1].arms = true; chain[2].face = true;
          if (!base.done) { base.done = true; toast("☃ You built a snowman!"); }
        }
      });
    }
    addEventListener("pointerdown", (e) => {
      if (mode !== "snow" || e.button !== 0) return;
      const x = e.clientX * dpr, y = e.clientY * dpr;
      let b = e.target.closest?.("button, a, input, textarea, select, iframe, [contenteditable], .panel, .ytapp") ? null : ballAt(x, y);
      if (!b && e.target.closest?.(UI)) return;
      if (b) {
        b = topOf(b); b.on = null;
        drag = { b, carry: true, ox: b.x - x, oy: b.y - y };
      } else if (gAt(x) > 9 * dpr && y >= groundSurf(x) - 26 * dpr) {
        b = { x, y: groundSurf(x) - 6 * dpr, r: 6 * dpr, on: null };
        balls.push(b); drag = { b, carry: false };
        if (balls.length > 12) balls.splice(balls.findIndex((o) => !o.done && o !== b), 1);
      } else return;
      e.preventDefault(); document.body.classList.add("snow-grab");
    }, true);
    addEventListener("pointermove", (e) => {
      if (mode !== "snow") return;
      const x = e.clientX * dpr, y = e.clientY * dpr;
      if (!drag) { // show a grab hand over the snow
        const on = !e.target.closest?.(UI) && ((gAt(x) > 9 * dpr && y >= groundSurf(x) - 26 * dpr) || ballAt(x, y));
        document.body.classList.toggle("snow-hover", !!on); return;
      }
      const b = drag.b;
      if (!drag.carry && y < groundSurf(x) - b.r * 2 - 40 * dpr) { drag.carry = true; drag.ox = 0; drag.oy = 0; }
      if (drag.carry) { b.x = x + drag.ox; b.y = y + drag.oy; return; }
      // rolling along the ground picks up snow and the ball grows
      const dx = Math.abs(x - b.x); b.x = x;
      let took = 0;
      const a = Math.max(0, Math.floor((x - b.r * 0.8) / COL)), z = Math.min(ground.length - 1, Math.ceil((x + b.r * 0.8) / COL));
      for (let i = a; i <= z; i++) { const t = Math.min(ground[i], (dx * 0.16 + 0.35) * dpr); ground[i] -= t; took += t * COL; }
      b.r = Math.min(90 * dpr, Math.sqrt(b.r * b.r + took / Math.PI * 2.4));
      b.y = groundSurf(x) - b.r * 0.85;
    }, true);
    addEventListener("pointerup", () => {
      if (!drag) return;
      settle(drag.b); drag = null; document.body.classList.remove("snow-grab");
    }, true);
    function frame(t) {
      if (document.body.classList.contains("app-open") || document.hidden) { last = 0; raf = requestAnimationFrame(frame); return; }
      const dt = Math.min(50, t - (last || t)) / 16.67; last = t;
      c.clearRect(0, 0, W, H);
      const lands = settings.perfLand !== false && (mode === "snow" || mode === "rain" || mode === "leaves" || mode === "petals");
      if (lands && t - lastScan > 400) { lastScan = t; scanRoofs(); }
      if (mode === "rain") {
        const lvl = settings.rainLevel;
        const n = Math.round(parts.length * (0.12 + 0.88 * lvl));
        const wind = (0.5 + lvl * 2.5) * dpr;
        c.strokeStyle = `rgba(200,215,235,${0.25 + lvl * 0.25})`;
        c.lineWidth = 1 * dpr; c.beginPath();
        for (let i = 0; i < n; i++) {
          const d = parts[i];
          const sp = (14 + lvl * 16) * d.z * dpr, len = (10 + lvl * 22) * d.z * dpr;
          const px = d.x, py = d.y;
          d.y += sp * dt; d.x += wind * dt;
          const hit = landing(px, py, d.x, d.y);
          if (hit) {
            if (hit.c) {
              // the drop joins a bead it lands on (which grows and, once heavy, starts to roll) or starts a new tiny one
              const near = beads.find((b) => b.c === hit.c && b.st < 2 && Math.abs(b.x - d.x) < b.R + 3 * dpr);
              if (near) { near.R = Math.min(3.8 * dpr, Math.hypot(near.R, 0.8 * dpr)); if (near.R > 2.5 * dpr) near.st = 1; }
              else if (beads.length < 80 && Math.random() < 0.3) beads.push({ c: hit.c, x: d.x, y: hit.y, r: 0.2 * dpr, R: rnd(0.9, 1.5) * dpr, st: 0, wait: rnd(240, 700), vx: 0, vy: 0, dir: Math.random() < 0.5 ? -1 : 1 });
              if (Math.random() < 0.25) splash(d.x, hit.y, 2);
            }
            else if (Math.random() < 0.22) splash(d.x, H);
            d.y = rnd(-80, 0) * dpr; d.x = rnd(-W * 0.2, W); continue;
          }
          if (d.y > H) { d.y = rnd(-80, 0) * dpr; d.x = rnd(-W * 0.2, W); }
          c.moveTo(d.x, d.y); c.lineTo(d.x - wind * len / sp, d.y - len);
        }
        c.stroke();
      } else if (mode === "snow") {
        // gentle gusts of wind push every flake, close ones more
        windT += 0.004 * dt;
        const wind = (Math.sin(windT) * 0.35 + Math.sin(windT * 2.7 + 1) * 0.15) * dpr;
        for (const d of parts) {
          const px = d.x, py = d.y;
          d.p += d.ps * dt;
          d.y += d.v * dt;
          d.x += (Math.sin(d.p) * d.sw + wind * (0.4 + d.z)) * dt;
          // only flakes that are close enough land on things; far ones fall behind the drift
          const hit = d.z > 0.3 && landing(px, py, d.x, d.y);
          if (hit) {
            const amt = 0.6 + d.z * 0.9;
            if (hit.c) addCap(hit.c, Math.round((d.x - hit.c.x0) / COL), 1.1 * dpr * amt);
            else addGround(d.x, 2.3 * dpr * amt);
            d.y = rnd(-30, -4) * dpr; d.x = rnd(-W * 0.1, W * 1.1); continue;
          }
          if (d.y > H + 10 || d.x < -W * 0.15 || d.x > W * 1.15) { d.y = rnd(-20, -4) * dpr; d.x = rnd(-W * 0.1, W * 1.1); }
          const spr = d.z > 0.75 ? flakeSoft : flakeSharp, size = d.r * (d.z > 0.75 ? 3.2 : 2.6);
          c.globalAlpha = 0.28 + d.z * 0.62;
          c.drawImage(spr, d.x - size / 2, d.y - size / 2, size, size);
        }
        for (let k = clumps.length - 1; k >= 0; k--) {
          const d = clumps[k], px = d.x, py = d.y;
          d.vy = Math.min(d.vy + 0.09 * dpr * dt, 6 * dpr); d.x += (d.vx + wind * 0.3) * dt; d.y += d.vy * dt;
          const hit = landing(px, py, d.x, d.y);
          if (hit) { if (hit.c) addCap(hit.c, Math.round((d.x - hit.c.x0) / COL), d.amt); else addGround(d.x, d.amt * 1.6); clumps.splice(k, 1); continue; }
          if (d.y > H + 10) { clumps.splice(k, 1); continue; }
          const size = d.r * 3.4; c.globalAlpha = 0.9;
          c.drawImage(flakeSoft, d.x - size / 2, d.y - size / 2, size, size);
        }
        c.globalAlpha = 1;
      } else if (mode === "fireflies") {
        for (const d of parts) {
          d.a += rnd(-0.08, 0.08) * dt; d.p += 0.03 * dt;
          d.x += Math.cos(d.a) * d.v * dpr * dt; d.y += Math.sin(d.a) * d.v * dpr * dt;
          if (d.x < 0 || d.x > W || d.y < H * 0.2 || d.y > H) d.a += Math.PI;
          const glow = (Math.sin(d.p) + 1) / 2, r = 14 * dpr;
          const g = c.createRadialGradient(d.x, d.y, 0, d.x, d.y, r);
          g.addColorStop(0, `rgba(255,236,140,${0.9 * glow})`); g.addColorStop(1, "rgba(255,220,100,0)");
          c.fillStyle = g; c.fillRect(d.x - r, d.y - r, r * 2, r * 2);
        }
      } else if (mode === "stars") {
        for (const d of parts) {
          d.p += 0.02 * d.f * dt;
          c.fillStyle = `rgba(255,255,255,${0.35 + 0.65 * Math.abs(Math.sin(d.p))})`;
          c.fillRect(d.x, d.y, d.r, d.r);
        }
        if (!shooting && Math.random() < 0.004 * dt) shooting = { x: rnd(W * 0.1, W * 0.9), y: rnd(0, H * 0.3), l: 0 };
        if (shooting) {
          const s = shooting; s.l += dt; const k = s.l * 14 * dpr;
          const g = c.createLinearGradient(s.x + k, s.y + k * 0.45, s.x + k - 120 * dpr, s.y + k * 0.45 - 54 * dpr);
          g.addColorStop(0, `rgba(255,255,255,${Math.max(0, 1 - s.l / 40)})`); g.addColorStop(1, "rgba(255,255,255,0)");
          c.strokeStyle = g; c.lineWidth = 2 * dpr; c.beginPath();
          c.moveTo(s.x + k, s.y + k * 0.45); c.lineTo(s.x + k - 120 * dpr, s.y + k * 0.45 - 54 * dpr); c.stroke();
          if (s.l > 40) shooting = null;
        }
      } else if (mode === "leaves" || mode === "petals") {
        const petal = mode === "petals";
        for (const d of parts) {
          const px = d.x, py = d.y;
          d.p += 0.02 * dt; d.a += d.va * dt;
          d.y += d.v * dt; d.x += (Math.sin(d.p) * 0.9 + (petal ? 0.6 : 0.25)) * dpr * dt;
          const hit = d.y > 0 && landing(px, py, d.x, d.y);
          if (hit && Math.random() < (hit.c ? 0.9 : 0.6)) {
            rested.push({ x: d.x, y: hit.y - (hit.c ? d.s * 0.25 : rnd(0, 4) * dpr), a: rnd(-0.35, 0.35), s: d.s, c: d.c, petal, roof: hit.c || null, st: 0, vx: 0, vy: 0, spin: rnd(-0.05, 0.05) });
            if (rested.length > 220) rested.shift();
            Object.assign(d, make()); d.y = -20; continue;
          }
          if (d.y > H + 30 || d.x > W + 30) { Object.assign(d, make()); d.y = -20; }
          c.save(); c.translate(d.x, d.y); c.rotate(d.a); c.scale(1, 0.55 + 0.45 * Math.sin(d.p * 1.7)); // tumbling
          c.fillStyle = d.c; c.globalAlpha = petal ? 0.9 : 0.85;
          c.beginPath();
          if (petal) { c.ellipse(0, 0, d.s, d.s * 0.62, 0, 0, 6.28); }
          else { c.moveTo(0, -d.s); c.quadraticCurveTo(d.s * 0.8, 0, 0, d.s); c.quadraticCurveTo(-d.s * 0.8, 0, 0, -d.s); }
          c.fill();
          if (!petal) { c.strokeStyle = "rgba(60,25,10,.35)"; c.lineWidth = 1 * dpr; c.beginPath(); c.moveTo(0, -d.s); c.lineTo(0, d.s); c.stroke(); }
          c.restore();
        }
        c.globalAlpha = 1;
      } else if (mode === "embers") {
        c.globalCompositeOperation = "lighter";
        for (let i = 0; i < parts.length; i++) {
          const d = parts[i];
          d.p += 0.05 * dt; d.y -= d.v * dt; d.x += Math.sin(d.p) * 0.6 * dpr * dt; d.life -= 0.0025 * dt;
          if (d.life <= 0 || d.y < H * 0.15) { parts[i] = make(); parts[i].y = H + rnd(0, 40) * dpr; continue; }
          const a = Math.min(1, d.life * 1.6) * (0.6 + 0.4 * Math.sin(d.p * 3));
          const r = d.r * 5;
          const g = c.createRadialGradient(d.x, d.y, 0, d.x, d.y, r);
          g.addColorStop(0, `rgba(255,210,140,${a})`); g.addColorStop(0.25, `rgba(255,140,40,${a * 0.6})`); g.addColorStop(1, "rgba(255,80,0,0)");
          c.fillStyle = g; c.fillRect(d.x - r, d.y - r, r * 2, r * 2);
        }
        c.globalCompositeOperation = "source-over";
      } else if (mode === "fog") {
        for (const d of parts) {
          d.x += d.v * dt; if (d.x - d.r > W) d.x = -d.r;
          const g = c.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r);
          g.addColorStop(0, `rgba(235,240,245,${d.o})`); g.addColorStop(1, "rgba(235,240,245,0)");
          c.fillStyle = g; c.fillRect(d.x - d.r, d.y - d.r, d.r * 2, d.r * 2);
        }
      }
      if (lands) drawLanded(dt);
      raf = requestAnimationFrame(frame);
    }
    function snowPath(x0, base, arr, get, open) { // smooth top edge (open = just the surface line)
      c.beginPath();
      let px = x0, py = base - get(arr, 0);
      if (open) c.moveTo(px, py); else { c.moveTo(x0, base); c.lineTo(px, py); }
      for (let i = 1; i < arr.length; i++) { const x = x0 + i * COL, y = base - get(arr, i); c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2); px = x; py = y; }
      c.lineTo(px, py);
      if (!open) { c.lineTo(px, base); c.closePath(); }
    }
    function drawLanded(dt) {
      if (mode === "snow") {
        relaxGround();
        // snow caps on buttons: puffy, lit from above, a soft shadow underneath
        for (const k of cols) {
          if (!k.map.some((v) => v > 0.4)) continue;
          const hMax = Math.max(...k.map);
          const cg = c.createLinearGradient(0, k.top - hMax, 0, k.top + 2 * dpr);
          cg.addColorStop(0, "#ffffff"); cg.addColorStop(0.7, "#eef4fb"); cg.addColorStop(1, "#c9d8ea");
          c.fillStyle = cg; c.shadowColor = "rgba(10,20,40,.28)"; c.shadowBlur = 4 * dpr; c.shadowOffsetY = 1 * dpr;
          // top: the snow surface; bottom: the button's own curved outline
          c.beginPath();
          let px = k.x0, py = k.top + k.prof[0] - k.map[0];
          c.moveTo(px, py);
          for (let i = 1; i < k.n; i++) {
            const x = k.x0 + i * COL, y = k.top + k.prof[i] + 1 * dpr - (k.map[i] > 0.3 ? k.map[i] + 1.2 * dpr + bump[(i * 7) & 4095] * 0.3 * dpr : 0);
            c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2); px = x; py = y;
          }
          c.lineTo(px, py);
          for (let i = k.n - 1; i >= 0; i--) c.lineTo(k.x0 + i * COL, k.top + k.prof[i] + 1.2 * dpr);
          c.closePath(); c.fill();
          c.shadowBlur = 0; c.shadowOffsetY = 0;
        }
        // the drift at the bottom
        const top = H - groundMax();
        const surf = (a, i) => a[i] + (a[i] > 1 ? bump[i & 4095] * Math.min(1, a[i] / (8 * dpr)) * 0.9 * dpr : 0);
        const g = c.createLinearGradient(0, top - 4 * dpr, 0, H);
        g.addColorStop(0, "#ffffff"); g.addColorStop(0.35, "#f1f6fc"); g.addColorStop(1, "#bfcfe3");
        c.fillStyle = g; snowPath(0, H + 2, ground, surf); c.fill();
        // soft blue shade just under the surface, then a bright rim on top
        c.save(); c.clip();
        c.strokeStyle = "rgba(150,175,215,.13)"; c.lineWidth = 12 * dpr; c.filter = `blur(${3 * dpr}px)`; c.translate(0, 7 * dpr); snowPath(0, H + 40, ground, surf, true); c.stroke(); c.filter = "none";
        c.restore();
        c.strokeStyle = "rgba(255,255,255,.95)"; c.lineWidth = 1.6 * dpr; snowPath(0, H + 2, ground, surf, true); c.stroke();
        // glints
        for (const s of glints) {
          const x = s.u * W, i = Math.round(x / COL), h = ground[i] || 0;
          if (h < 6 * dpr) continue;
          s.p += s.s * dt;
          const a = Math.max(0, Math.sin(s.p)) ** 6; if (a < 0.05) continue;
          const y = H - h + (2 + s.d * Math.min(h * 0.6, 30 * dpr)), l = (1.5 + a * 2.5) * dpr;
          c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = 0.8 * dpr; c.beginPath();
          c.moveTo(x - l, y); c.lineTo(x + l, y); c.moveTo(x, y - l); c.lineTo(x, y + l); c.stroke();
        }
        drawBalls();
        if (!snowTipShown && ground[ground.length >> 1] + ground[ground.length >> 2] > 40 * dpr) { snowTipShown = true; store.set("snowmanTip", true); toast("❄ The snow is piling up. Drag along it to roll a snowball, then stack three to build a snowman"); }
      }
      if (mode === "rain") {
        // beads sit on a button, grow as more drops join, then roll along its curve and drip off the side
        for (let i = beads.length - 1; i >= 0; i--) {
          const b = beads[i];
          b.r += (b.R - b.r) * Math.min(1, 0.25 * dt);
          if (b.st < 2 && b.c.dead) { b.st = 2; b.vy = 0.5 * dpr; }
          if (b.st < 2) {
            const k = roofSlope(b.c, b.x);
            if (b.st === 0) { b.wait -= dt; if (b.wait <= 0 || Math.abs(k) > 0.3) b.st = 1; }
            if (b.st === 1) {
              // gravity pulls it along the curve: harder where it's steeper
              const g = 0.22 * dpr, downhill = (g * k) / (1 + k * k);
              b.vx += (downhill + (Math.abs(k) < 0.05 ? b.dir * 0.008 * dpr : 0)) * dt;
              b.vx *= 0.985; b.x += b.vx * dt;
              const k2 = roofSlope(b.c, b.x);
              if (Math.abs(k2) > 1.7 || b.x <= b.c.x0 || b.x >= b.c.x1) { b.st = 2; b.vy = Math.abs(b.vx) * Math.min(2, Math.abs(k2)); b.vx *= 0.35; }
            }
            if (b.st < 2) {
              // sit on the surface, tilted by the slope
              const k3 = roofSlope(b.c, b.x), nx = -k3 / Math.hypot(1, k3), ny = -1 / Math.hypot(1, k3);
              b.y = roofY(b.c, b.x) + ny * b.r * 0.75; b.dx = nx * b.r * 0.75;
            }
          } else {
            b.vy += 0.3 * dpr * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.dx = 0;
            if (b.y > H) { splash(b.x, H, 2); beads.splice(i, 1); continue; }
          }
          const bx = b.x + (b.dx || 0), stretch = b.st === 2 ? 1.35 : 1;
          c.fillStyle = "rgba(200,222,255,.55)"; c.beginPath();
          c.ellipse(bx, b.y, b.r * (b.st === 2 ? 0.8 : 1.12), b.r * (b.st === 2 ? stretch : 0.86), 0, 0, 6.28); c.fill();
          c.fillStyle = "rgba(255,255,255,.95)"; c.beginPath(); c.arc(bx - b.r * 0.35, b.y - b.r * 0.3, b.r * 0.3, 0, 6.28); c.fill();
        }
      }
      if (splashes.length) {
        c.fillStyle = "rgba(205,222,245,.7)";
        for (let i = splashes.length - 1; i >= 0; i--) {
          const p = splashes[i]; p.vy += 0.28 * dpr * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
          if (p.life <= 0) { splashes.splice(i, 1); continue; }
          c.fillRect(p.x, p.y, 1.6 * dpr, 1.6 * dpr);
        }
      }
      if (mode === "leaves" || mode === "petals") {
        for (let i = rested.length - 1; i >= 0; i--) {
          const d = rested[i];
          if (d.roof && d.roof.dead && d.st < 2) { d.st = 2; d.vy = 0.3 * dpr; } // the button moved: it falls off
          const flat = d.petal ? 0 : Math.PI / 2; // leaves are drawn upright; lying down means turning them
          let tilt = d.a + flat;
          if (d.roof && d.st < 2) {
            const k = roofSlope(d.roof, d.x);
            if (d.st === 0 && Math.abs(k) > 0.45) d.st = 1;
            if (d.st === 1) { // slides down the curve
              d.vx += ((0.12 * dpr * k) / (1 + k * k)) * dt; d.vx *= 0.97; d.x += d.vx * dt;
              const k2 = roofSlope(d.roof, d.x);
              if (Math.abs(k2) > 1.5 || d.x <= d.roof.x0 || d.x >= d.roof.x1) { d.st = 2; d.vy = 0.4 * dpr; d.vx *= 0.5; }
            }
            if (d.st < 2) { const k4 = roofSlope(d.roof, d.x); d.y = roofY(d.roof, d.x) - d.s * 0.22; tilt = Math.atan(k4) + d.a * 0.4 + flat; }
          }
          if (d.st === 2) { // tumbles down to the ground and lands there
            d.vy = Math.min(1.6 * dpr, d.vy + 0.05 * dpr * dt); d.y += d.vy * dt; d.x += d.vx * dt; d.a += d.spin * dt; tilt = d.a;
            const gy = groundSurf(d.x) - rnd(0, 3) * dpr;
            if (d.y >= gy) { d.y = gy; d.st = 3; d.roof = null; }
          }
          c.save(); c.translate(d.x, d.y); c.rotate(tilt); c.scale(1, d.st === 2 ? 0.75 : 0.5);
          c.fillStyle = d.c; c.globalAlpha = 0.9; c.beginPath();
          if (d.petal) c.ellipse(0, 0, d.s, d.s * 0.62, 0, 0, 6.28);
          else { c.moveTo(0, -d.s); c.quadraticCurveTo(d.s * 0.8, 0, 0, d.s); c.quadraticCurveTo(-d.s * 0.8, 0, 0, -d.s); }
          c.fill(); c.restore();
        }
        c.globalAlpha = 1;
      }
    }
    function drawBalls() {
      const order = [...balls].sort((a, b) => b.y - a.y);
      for (const b of order) {
        if (!b.on) { // soft shadow where it sits in the snow
          const sg = c.createRadialGradient(b.x, b.y + b.r * 0.85, 0, b.x, b.y + b.r * 0.85, b.r * 1.1);
          sg.addColorStop(0, "rgba(110,135,175,.45)"); sg.addColorStop(1, "rgba(110,135,175,0)");
          c.fillStyle = sg; c.beginPath(); c.ellipse(b.x, b.y + b.r * 0.85, b.r * 1.1, b.r * 0.28, 0, 0, 6.28); c.fill();
        }
        const g = c.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.1, b.x, b.y, b.r);
        g.addColorStop(0, "#ffffff"); g.addColorStop(0.6, "#eef3fa"); g.addColorStop(1, "#bccce2");
        c.fillStyle = g; c.beginPath(); c.arc(b.x, b.y, b.r, 0, 6.28); c.fill();
        c.strokeStyle = "rgba(150,170,200,.35)"; c.lineWidth = 1 * dpr; c.stroke();
        const r = b.r;
        if (b.arms) {
          c.strokeStyle = "#5a3a22"; c.lineWidth = Math.max(2, r * 0.07); c.lineCap = "round"; c.beginPath();
          c.moveTo(b.x - r * 0.85, b.y - r * 0.15); c.lineTo(b.x - r * 2, b.y - r * 0.95); c.moveTo(b.x - r * 1.6, b.y - r * 0.68); c.lineTo(b.x - r * 1.75, b.y - r * 1.05);
          c.moveTo(b.x + r * 0.85, b.y - r * 0.15); c.lineTo(b.x + r * 2, b.y - r * 0.95); c.moveTo(b.x + r * 1.6, b.y - r * 0.68); c.lineTo(b.x + r * 1.45, b.y - r * 1.05);
          c.stroke();
          c.fillStyle = "#26262b"; [-0.4, 0, 0.4].forEach((k) => { c.beginPath(); c.arc(b.x, b.y + r * k, r * 0.08, 0, 6.28); c.fill(); });
        }
        if (b.face) {
          // scarf
          c.fillStyle = "#d8434e"; c.beginPath(); c.roundRect?.(b.x - r * 0.9, b.y + r * 0.62, r * 1.8, r * 0.34, r * 0.16); c.fill();
          c.beginPath(); c.roundRect?.(b.x + r * 0.25, b.y + r * 0.8, r * 0.32, r * 0.9, r * 0.1); c.fill();
          // eyes, carrot, smile
          c.fillStyle = "#26262b";
          c.beginPath(); c.arc(b.x - r * 0.32, b.y - r * 0.18, r * 0.09, 0, 6.28); c.arc(b.x + r * 0.32, b.y - r * 0.18, r * 0.09, 0, 6.28); c.fill();
          for (let k = -2; k <= 2; k++) { c.beginPath(); c.arc(b.x + k * r * 0.17, b.y + r * 0.32 + Math.abs(k) * -r * 0.06 + r * 0.06, r * 0.045, 0, 6.28); c.fill(); }
          c.fillStyle = "#f08a24"; c.beginPath(); c.moveTo(b.x, b.y - r * 0.02); c.lineTo(b.x + r * 0.75, b.y + r * 0.08); c.lineTo(b.x, b.y + r * 0.16); c.closePath(); c.fill();
          // hat
          c.fillStyle = "#1d1d22";
          c.beginPath(); c.ellipse(b.x, b.y - r * 0.82, r * 0.85, r * 0.16, 0, 0, 6.28); c.fill();
          c.fillRect(b.x - r * 0.52, b.y - r * 1.62, r * 1.04, r * 0.82);
          c.fillStyle = "#d8434e"; c.fillRect(b.x - r * 0.52, b.y - r * 1.02, r * 1.04, r * 0.16);
        }
      }
    }
    addEventListener("resize", resize);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else if (mode !== "none") { last = 0; raf = requestAnimationFrame(frame); }
    });
    resize();
    return {
      refresh() { const m = mode; mode = "none"; this.set(m); resize(); },
      _fill(h) { for (let i = 0; i < ground.length; i++) ground[i] = Math.min(gMax[i], h * dpr); cols.forEach((k) => k.map.set(k.max)); },
      _drop(n) { for (let k = 0; k < n; k++) { addGround(Math.random() * W, 2.3 * dpr * (0.6 + Math.random() * 0.9)); if (k % 40 === 0) relaxGround(); } },
      _balls: () => balls.map((b) => ({ x: b.x / dpr, y: b.y / dpr, r: b.r / dpr, on: !!b.on, face: !!b.face })),
      set(m) {
        if (m === mode) return;
        mode = m || "none"; cancelAnimationFrame(raf); c.clearRect(0, 0, W, H); clearWorld(); document.body.classList.remove("snow-hover", "snow-grab");
        if (mode !== "none") { seed(); last = 0; raf = requestAnimationFrame(frame); }
      },
    };
  })();

  // Free photos from Unsplash (unsplash.com/license: free to use, no attribution required)
  const U = (id, w) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;
  // Scene library: calm places only — landscapes, rain, city nights, sky, snow, fire. fx = moving effect on top.
  const sceneLib = [
    { cat: "Animated", items: [
      { name: "Fireplace burning", mk: 17158 },
      { name: "Wood fire", mk: 1242 },
      { name: "Firewood glow", mk: 30252 },
      { name: "Burning logs", mk: 25027 },
      { name: "Rainy window", mk: 2846 },
      { name: "Rainy night traffic", mk: 4331 },
      { name: "Night thunderstorm", mk: 4422 },
      { name: "Rain on the street", mk: 48004 },
      { name: "Quiet Tokyo night", mk: 4451 },
      { name: "City avenue at night", mk: 41161 },
      { name: "City from above", mk: 42343 },
      { name: "Dusk over the city", mk: 41375 },
      { name: "Snowy pine forest", mk: 3352 },
      { name: "Moon over snow", mk: 3350 },
      { name: "Northern lights", mk: 4038 },
      { name: "Pink aurora", mk: 4034 },
      { name: "Stars over a lake", mk: 1704 },
      { name: "Milky Way", mk: 4148 },
      { name: "Nebula", mk: 14185 },
      { name: "Full moon haze", mk: 4433 },
    ] },
    { cat: "Lofi", items: [
      { name: "Rainy night desk", art: "nightdesk" },
      { name: "Lofi café", art: "cafe" },
      { name: "Sunset bedroom", art: "sunset" },
      { name: "Snowy cabin", art: "cabin" },
      { name: "Rooftop stars", art: "rooftop" },
    ] },
    { cat: "Mountains", items: [
      { name: "Mountain lake", id: "1465056836041-7f43ac27dcb5" },
      { name: "Dolomites", id: "1615729947596-a598e5de0ab3" },
      { name: "Golden ridges", id: "1604223190546-a43e4c7f29d7" },
      { name: "Mount Fuji", id: "1528164344705-47542687000d" },
      { name: "Above the clouds", id: "1506905925346-21bda4d32df4" },
      { name: "Sunbeam valley", id: "1469474968028-56623f02e42e" },
      { name: "Lake & peaks", id: "1501785888041-af3ef285b470" },
      { name: "Snowy summit", id: "1464822759023-fed622ff2c3b" },
      { name: "Yosemite", id: "1426604966848-d7adac402bff" },
      { name: "Alpine lake", id: "1476514525535-07fb3b4ae5f1" },
      { name: "Starry mountains", id: "1519681393784-d120267933ba", fx: "stars" },
    ] },
    { cat: "Forest", items: [
      { name: "Golden larches", id: "1508255139162-e1f7b7288ab7", fx: "leaves" },
      { name: "Autumn path", id: "1445855743215-296f71d4b49c", fx: "leaves" },
      { name: "Misty river", id: "1759892588920-b449913d0ffd", fx: "fog" },
      { name: "Misty lake", id: "1473448912268-2022ce9509d8", fx: "fog" },
      { name: "Firefly forest", id: "1511497584788-876760111969", fx: "fireflies" },
      { name: "Sunlit forest", id: "1448375240586-882707db888b" },
      { name: "Foggy pines", id: "1470071459604-3b5ec3a7fe05", fx: "fog" },
      { name: "Green forest", id: "1441974231531-c6227db76b6e" },
      { name: "Forest trail", id: "1447752875215-b2761acb3c5d" },
      { name: "Waterfall", id: "1433086966358-54859d0ed716" },
      { name: "Rolling hills", id: "1472214103451-9374bd1c798e" },
      { name: "Valley road", id: "1500530855697-b586d89ba3ee" },
    ] },
    { cat: "Water", items: [
      { name: "Golden beach", id: "1507525428034-b723cf961d3e" },
      { name: "Waves", id: "1475924156734-496f6cac6ec1" },
      { name: "Autumn lake cabin", id: "1759675001595-7b1e5ff997f0", fx: "leaves" },
      { name: "Ocean wave", id: "1518837695005-2083093ee35b" },
      { name: "Calm lake", id: "1500534314209-a25ddb2bd429" },
      { name: "Quiet shore", id: "1505144808419-1957a94ca61e" },
      { name: "Still water", id: "1439066615861-d1af74d74000" },
    ] },
    { cat: "Blossom", items: [
      { name: "Cherry blossoms", id: "1542931287-023b922fa89b", fx: "petals" },
      { name: "Blossom river", id: "1493589976221-c2357c31ad77", fx: "petals" },
      { name: "Blossom path", id: "1551272744-19456affaa89", fx: "petals" },
      { name: "Blossom canal", id: "1524413840807-0c3cb6fa808d", fx: "petals" },
      { name: "Blossom lake", id: "1526344966-89049886b28d", fx: "petals" },
    ] },
    { cat: "Dreamy", items: [
      { name: "Pink sky, Buenos Aires", id: "1626792431317-1aaf7f0bba0c" },
      { name: "Barcelona at sunset", id: "1522512905879-b6c5a929f569" },
      { name: "Skyline at sunset", id: "1755271849431-b81e25fc4332" },
      { name: "Purple clouds", id: "1591625677777-ae053aef58ff" },
      { name: "Pink cloud over the hills", id: "1692445463981-9f2b0769e0b9" },
      { name: "Neon diner, wet street", id: "1692634822427-ef449d489359" },
      { name: "Katz's at night, NYC", id: "1548528761-ce696bd1b70d" },
      { name: "Under the neon, Reno", id: "1673144962194-23a210f7a772" },
      { name: "Classic diner at night", id: "1655269914371-243f5ef35ff1" },
      { name: "Dreamy sky", id: "1712164325522-66f0388f62b4" },
      { name: "Sunset over rooftops", id: "1768066474851-d6ba7c6b15a2" },
      { name: "Swirling sunset clouds", id: "1775813597055-fe49c507d56b" },
      { name: "Quiet cafe at night", id: "1758405155772-ef0f0077375c" },
    ] },
    { cat: "LA & the world", items: [
      { name: "Downtown LA at night", id: "1654191047072-76a0e5f7e812" },
      { name: "LA palms at sunset", id: "1642212435281-2a9ac25ca574" },
      { name: "Venice Beach palms", id: "1580629844914-374f3b707fe5" },
      { name: "LA sunset street", id: "1591253057776-a1be1d2e804e" },
      { name: "Venice, Italy at sunset", id: "1768992747952-729147b07481" },
      { name: "LA from Griffith at dusk", id: "1725738904867-8f455e70f5ba" },
      { name: "Sunset Strip at night", id: "1643044058777-23e555c1236f" },
      { name: "LA street lamps & palms", id: "1642212436391-d2a0bd200083" },
      { name: "Amsterdam canals at night", id: "1671303286130-ff026be9407c" },
      { name: "Amsterdam canal in autumn", id: "1765217993856-6e323db338f0" },
      { name: "Canal cafes at night, Utrecht", id: "1760371319084-76ee466540fa" },
      { name: "Canal lights, Utrecht", id: "1761901836418-df28c5663927" },
      { name: "Santorini sunset", id: "1477757133081-f2aa9c66b398" },
      { name: "London after the rain", id: "1709483070980-54dfb396c1ff" },
      { name: "Barcelona at sunset", id: "1522512905879-b6c5a929f569" },
      { name: "Pink sky, Buenos Aires", id: "1626792431317-1aaf7f0bba0c" },
    ] },
    { cat: "Rainy cities", items: [
      { name: "Rainy street lights", id: "1761579340221-e50ba39c3e57", fx: "rain", level: 0.5 },
      { name: "Umbrellas at night", id: "1761583031764-c854ce72cb3e", fx: "rain", level: 0.5 },
      { name: "Rainy Manhattan", id: "1574634522867-f62047699705", fx: "rain", level: 0.45 },
      { name: "Wet NYC sidewalk", id: "1695403417865-3731632c85f5", fx: "rain", level: 0.4 },
      { name: "Brooklyn at night", id: "1735524102090-f0fd5f56855f", fx: "rain", level: 0.35 },
      { name: "London umbrella", id: "1710969435417-efaf14962b41", fx: "rain", level: 0.5 },
      { name: "Wet London street", id: "1564425229312-2f9c60229465", fx: "rain", level: 0.45 },
      { name: "London bus in the rain", id: "1487762488615-8a011458b53e", fx: "rain", level: 0.5 },
      { name: "Crosswalk in the rain", id: "1609130059772-3f0a7de9d08c", fx: "rain", level: 0.45 },
      { name: "Paris downpour", id: "1527400303219-6bc43ec13a78", fx: "rain", level: 0.8 },
      { name: "Rainy Paris morning", id: "1714909841537-18f26404e420", fx: "rain", level: 0.4 },
      { name: "Raining in Paris", id: "1444384851176-6e23071c6127", fx: "rain", level: 0.5 },
      { name: "Paris at night", id: "1735744572229-a70c0e309519", fx: "rain", level: 0.3 },
      { name: "Theatre lights in the rain", id: "1764193875770-01a71e433cac", fx: "rain", level: 0.45 },
      { name: "Chicago by night", id: "1764636098033-02a1c8a1e766", fx: "rain", level: 0.3 },
      { name: "Chicago window rain", id: "1515694346937-94d85e41e6f0", fx: "rain", level: 0.4 },
      { name: "Rainy window lights", id: "1702395709241-6914fdcca9f2", fx: "rain", level: 0.35 },
      { name: "Rainy cobblestone lane", id: "1729834998191-06806c5def31", fx: "rain", level: 0.45 },
      { name: "Street in the rain", id: "1728193866990-9be5d4bcd72c", fx: "rain", level: 0.5 },
      { name: "Rainy corner, Toronto", id: "1649905752762-c5bbeb7a160a", fx: "rain", level: 0.45 },
      { name: "London after the rain", id: "1709483070980-54dfb396c1ff", fx: "rain", level: 0.35 },
      { name: "Cafe terrace, wet night", id: "1768608194953-25925bc0c642", fx: "rain", level: 0.45 },
      { name: "Rain on the window", id: "1577189777960-799f0283d2c2", fx: "rain", level: 0.4 },
    ] },
    { cat: "Rain", items: [
      { name: "Rainy city window", id: "1644249360770-a0e104b04587", fx: "rain", level: 0.45 },
      { name: "Rain at night", id: "1643287146701-93c795880dda", fx: "rain", level: 0.45 },
      { name: "Street through rain", id: "1569925089327-9b4f1c9400d8", fx: "rain", level: 0.5 },
      { name: "Raindrops", id: "1571285933705-b12a52ea92a4", fx: "rain", level: 0.4 },
      { name: "Bokeh rain", id: "1520187135890-e8023d253f5c", fx: "rain", level: 0.4 },
      { name: "Rainy Tokyo", id: "1601042879364-f3947d3f9c16", fx: "rain", level: 0.6 },
      { name: "Lantern alley", id: "1573455494060-c5595004fb6c", fx: "rain", level: 0.35 },
      { name: "City rain", id: "1511634829096-045a111727eb", fx: "rain", level: 0.8 },
      { name: "Tokyo in the rain", id: "1617869884925-f8f0a51b2374", fx: "rain", level: 0.5 },
      { name: "Night window rain", id: "1622577109810-4ba900e9dbe3", fx: "rain", level: 0.45 },
      { name: "Umbrella at night", id: "1707176651899-57e65a371a1c", fx: "rain", level: 0.7 },
      { name: "Wet crossing", id: "1758846182803-6b3f056ec028", fx: "rain", level: 0.5 },
      { name: "Rainy café street", id: "1706710741343-4e795f33615a", fx: "rain", level: 0.5 },
      { name: "Umbrella walk", id: "1699902578996-d21c121818d3", fx: "rain", level: 0.6 },
    ] },
    { cat: "City nights", items: [
      { name: "City skyline", id: "1611416457332-946853cc75d6" },
      { name: "Neon towers", id: "1618397806621-290788301ced" },
      { name: "Neon street", id: "1775119223367-03c12e0cbf27" },
      { name: "Neon alley Japan", id: "1628850627071-42b3fb16533d" },
      { name: "Neon ride", id: "1599060052009-24d6d0b0161c", fx: "rain", level: 0.35 },
      { name: "Skyline lights", id: "1611416370495-50fac9e1b382" },
      { name: "Twin towers night", id: "1531819177115-428566ccfb50" },
      { name: "City from above", id: "1577450775949-58ec8d02cad9" },
      { name: "Lamplit street", id: "1586165877141-3dbcfc059283", fx: "fog" },
      { name: "Light streaks", id: "1773532946593-3dc2a7561ec4" },
      { name: "Foggy lamplight", id: "1773547775137-113e29e71c41", fx: "fog" },
      { name: "Synthwave sunset", id: "1706466615917-e44750d177d7" },
      { name: "Cyber city", id: "1672872476232-da16b45c9001" },
      { name: "Neon city", id: "1631379054647-376f289b059f" },
      { name: "Pink-blue alley", id: "1561344640-2453889cde5b", fx: "rain", level: 0.35 },
      { name: "Night walkway", id: "1519608487953-e999c86e7455", fx: "rain", level: 0.4 },
      { name: "Wet neon street", id: "1548317202-26d94742e8d8", fx: "rain", level: 0.5 },
      { name: "Neon grid", id: "1769120062361-0a6469f5d7b3" },
    ] },
    { cat: "Sky & space", items: [
      { name: "Aurora forest", id: "1483347756197-71ef80e95f73", fx: "stars" },
      { name: "Aurora peaks", id: "1531366936337-7c912a4589a7", fx: "stars" },
      { name: "Lofoten aurora", id: "1593378026483-2a1fd46a35bd", fx: "snow" },
      { name: "Milky Way", id: "1488866022504-f2584929ca5f", fx: "stars" },
      { name: "Starry peaks", id: "1606247357835-d27fe83fc6a3", fx: "stars" },
      { name: "Starry lake", id: "1505322101000-19457cff32ba", fx: "stars" },
    ] },
    { cat: "Winter", items: [
      { name: "Snowy pines", id: "1530577912333-0edf2f7864f7", fx: "snow" },
      { name: "Snowy cabin", id: "1510798831971-661eb04b3739", fx: "snow" },
      { name: "Cabin at night", id: "1741948924635-13a7ddbc6a05", fx: "snow" },
      { name: "Christmas trees", id: "1766391374856-eccaa085b661", fx: "snow" },
      { name: "Snowy string lights", id: "1768209911426-48cadde4b9c9", fx: "snow" },
      { name: "Snowy lamp post", id: "1779114690607-57d5b0a2c562", fx: "snow" },
      { name: "Snowy street", id: "1768817158433-996252a724e4", fx: "snow" },
      { name: "Lantern in the woods", id: "1771780381425-377055add090", fx: "snow" },
      { name: "Winter window", id: "1551927411-95e412943b58", fx: "snow" },
    ] },
    { cat: "Fire", items: [
      { name: "Fireside", id: "1761319914911-71b059a655d8", fx: "embers" },
      { name: "Crackling fire", id: "1543393470-b2c833b98dce", fx: "embers" },
      { name: "Fire in the dark", id: "1697834158336-705dbfa2cc9a", fx: "embers" },
      { name: "Firepit night", id: "1579761804843-f997ade7fa35", fx: "embers" },
    ] },
  ];
  const allScenes = sceneLib.flatMap((c) => c.items).filter((t, i, all) => !t.art || all.findIndex((x) => x.art === t.art) === i);
  const ytWatch = (id) => `https://www.youtube.com/watch?v=${id}`;
  // kept for the ambient scene switcher
  const liveThemes = allScenes.filter((t) => t.fx && t.id);
  const photoThemes = allScenes.filter((t) => !t.fx && t.id);
  // Your own videos: put .mp4 files in /videos with these names (they work offline)
  const localVideos = ["fireplace", "rain", "city", "snow", "night", "cozy", "lofi", "aurora"].map((n) => `videos/${n}.mp4`);
  // Your own photos: put images in /images with these names (missing ones are hidden)
  const localPhotos = ["mountains", "lake", "forest", "beach", "city", "room", "cafe", "snow", "desert"]
    .map((n) => ({ name: n[0].toUpperCase() + n.slice(1), file: `images/${n}.jpg` }))
  ;

  function themeSrc(key) {
    if (key.startsWith("u:")) return U(key.slice(2), 2400);
    if (key.startsWith("photo:")) return key.slice(6);
    if (key === "custom") return settings.customBg;
    return null;
  }
  function applyBg() {
    const bg = $("#bg");
    // crossfade: the old picture fades out over the new one
    const key = settings.theme + "|" + (settings.customBg || "");
    if (bg.dataset.cur && bg.dataset.cur !== key && settings.perfAnim !== false) {
      const ghost = bg.cloneNode(true); ghost.removeAttribute("id"); ghost.classList.add("bg-ghost");
      bg.after(ghost);
      requestAnimationFrame(() => requestAnimationFrame(() => ghost.classList.add("go")));
      setTimeout(() => ghost.remove(), 1100);
    }
    bg.dataset.cur = key;
    const art = settings.theme.startsWith("art:") && window.FS_ART?.[settings.theme.slice(4)];
    if (art) {
      if (bg.dataset.art !== settings.theme) { bg.innerHTML = art.svg("bg"); bg.dataset.art = settings.theme; }
      bg.style.background = art.base;
    } else if (bg.dataset.art) { bg.innerHTML = ""; delete bg.dataset.art; }
    const src = art ? null : themeSrc(settings.theme);
    if (art) {}
    else if (src) {
      bg.style.background = `url("${src}") center/cover no-repeat, #222`;
      const probe = new Image();
      probe.onerror = () => { if (themeSrc(settings.theme) === src) bg.style.background = themes.dusk.css; };
      probe.src = src;
    }
    else bg.style.background = (themes[settings.theme] || themes.dusk).css;
    bg.classList.toggle("kenburns", !!settings.motion);
    document.documentElement.style.setProperty("--dim", settings.dim);
    $$(".theme").forEach((t) => t.classList.toggle("active", t.dataset.theme === settings.theme));
    fx.set(settings.fx);
    updateSceneColors();
  }
  let themeCat = store.get("themeCat", "Animated");
  // your own pictures in /images: bg1, bg2, … (stops after two missing numbers in a row), plus the old named ones
  const probe = (src) => fetch(src, { method: "HEAD", cache: "no-cache" }).then((r) => r.ok && !/text\/html/.test(r.headers.get("content-type") || "")).catch(() => false);
  let mineCache = null;
  async function findMine() {
    const grid = $("#mineGrid"); if (!grid) return;
    const tileFor = (file, name) => /\.(mp4|webm|mov)$/i.test(file)
      ? `<button class="theme photo vid-tile ${settings.videoBg === file ? "active" : ""}" data-local="${file}"><video muted loop playsinline preload="metadata" src="${file}#t=1"></video><i class="live-badge anim">▶ MOVING</i><small>${escapeHtml(name)}</small></button>`
      : `<button class="theme photo ${settings.theme === "photo:" + file ? "active" : ""}" data-theme="photo:${file}" style="background-image:url('${file}')"><img src="${file}" alt="" hidden onload="if(this.naturalWidth&&this.naturalWidth<1000&&!/\.gif$/i.test(this.src))this.parentElement.remove()" />${/\.gif$/i.test(file) ? `<i class="live-badge anim">GIF</i>` : ""}<small>${escapeHtml(name)}</small></button>`;
    const scan = async (dir, exts, label, out) => {
      let miss = 0;
      for (let i = 1; i <= 200 && miss < 2; i++) {
        let hit = null;
        for (const ext of exts) { const f = `${dir}/bg${i}.${ext}`; if (await probe(f)) { hit = f; break; } }
        if (hit) { out.push([hit, `${label} ${i}`]); miss = 0; } else miss++;
        if (!$("#mineGrid")) return false;
      }
      return true;
    };
    if (!mineCache) {
      const found = [];
      // 1) any file name: ask GitHub what's in /images and /videos (works when the repo is public)
      const enc = (n) => encodeURIComponent(n).replace(/['()!*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
      const pretty = (name) => name.replace(/\.\w+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40).replace(/^(download|image|img|pin)?\s*\(?\d*\)?$|^\d{6,}$/i, "") || "My picture";
      const repo = (settings.ghRepo || "MahmoudWhite/Focus-Space").trim();
      const ghList = async (dir) => {
        const key = "ghls_" + repo + "_" + dir, c = store.get(key, null);
        if (c && Date.now() - c.t < 10 * 60000) return c.files;
        const r = await fetch(`https://api.github.com/repos/${repo}/contents/${dir}`, { headers: { Accept: "application/vnd.github+json" } });
        if (!r.ok) throw new Error("gh " + r.status);
        const files = (await r.json()).filter((x) => x.type === "file").map((x) => x.name);
        store.set(key, { t: Date.now(), files }); return files;
      };
      let viaGh = false;
      try {
        const safe = (p) => p.then((x) => x, () => null);
        const [imgs, vids, root] = await Promise.all([safe(ghList("images")), safe(ghList("videos")), safe(ghList(""))]);
        if (!imgs && !vids && !root) throw new Error("gh");
        const VID = /\.(mp4|webm|mov)$/i, IMG = /\.(jpe?g|png|webp|gif|avif)$/i;
        // site files that live at the top of the repo and aren't backgrounds
        const SITE = /^(icon[-\w]*|apple-touch-icon|favicon[-\w]*|_[\w-]*|screenshot[-\w]*|og[-\w]*)\.\w+$/i;
        const seen = new Set();
        const add = (dir, n) => { const f = dir ? `${dir}/${n}` : n; if (seen.has(n.toLowerCase())) return; seen.add(n.toLowerCase()); found.push([f.split("/").map(enc).join("/"), pretty(n)]); };
        (vids || []).filter((n) => VID.test(n)).sort().forEach((n) => add("videos", n));
        (root || []).filter((n) => VID.test(n)).sort().forEach((n) => add("", n));
        (imgs || []).filter((n) => IMG.test(n)).sort().forEach((n) => add("images", n));
        (root || []).filter((n) => IMG.test(n) && !SITE.test(n)).sort().forEach((n) => add("", n));
        viaGh = true;
      } catch {}
      // 2) fallback (private repo / offline): bg1, bg2, … names
      // 1b) a list.json shipped with the site (works even when GitHub can't be reached)
      if (!viaGh) {
        for (const [dir, re] of [["videos", /\.(mp4|webm|mov)$/i], ["images", /\.(jpe?g|png|webp|gif|avif)$/i], ["", /\.(jpe?g|png|webp|gif|avif|mp4|webm|mov)$/i]]) {
          try { const r = await fetch(`${dir ? dir + "/" : ""}list.json`, { cache: "no-cache" }); if (r.ok) { const arr = await r.json(); arr.filter((n) => re.test(n)).forEach((n) => found.push([(dir ? dir + "/" : "") + enc(n), pretty(n)])); viaGh = arr.length > 0 || viaGh; } } catch {}
        }
      }
      if (!viaGh) {
      if (!(await scan("videos", ["mp4", "webm", "mov"], "My video", found))) return;
      if (!(await scan("images", ["jpg", "png", "webp", "jpeg", "gif"], "My picture", found))) return;
      for (const f of localVideos) if (await probe(f)) found.push([f, f.replace(/^videos\//, "").replace(/\.\w+$/, "")]);
      for (const lp of localPhotos) if (await probe(lp.file)) found.push([lp.file, lp.name]);
      }
      mineCache = found;
    }
    const g = $("#mineGrid"); if (!g) return;
    g.innerHTML = mineCache.length ? mineCache.map(([f, n]) => tileFor(f, n)).join("") : `<p class="muted small" style="grid-column:1/-1">Nothing yet. Add some with the steps below.</p>`;
    markPicks();
  }
  // re-drawing the backgrounds list keeps your scroll position (picking one no longer jumps back to the start)
  function renderThemes() {
    const keep = [...document.querySelectorAll("#themesPanel, #themesPanel *")].filter((e) => e.scrollTop || e.scrollLeft).map((e) => [e, e.scrollTop, e.scrollLeft, e.id || e.className]);
    renderThemesRaw();
    const back = () => keep.forEach(([e, t, l, k]) => { const el = e.isConnected ? e : [...document.querySelectorAll("#themesPanel *")].find((x) => (x.id || x.className) === k); if (el) { el.scrollTop = t; el.scrollLeft = l; } });
    back(); setTimeout(back, 20); setTimeout(back, 120);   // again once "My backgrounds" has filled in
  }
  function renderThemesRaw() {
    const tile = (t) => t.art && window.FS_ART?.[t.art]
      ? `<button class="theme photo art-tile ${settings.theme === "art:" + t.art && !settings.videoBg ? "active" : ""}" data-theme="art:${t.art}" data-fx="none" style="background:${FS_ART[t.art].base}">${FS_ART[t.art].svg("t" + t.art + Math.random().toString(36).slice(2, 6))}<i class="live-badge anim">▶ DRAWN</i><small>${t.name}</small></button>`
      : t.mk
      ? `<button class="theme photo vid-tile ${settings.videoBg === "mixkit:" + t.mk ? "active" : ""}" data-mk="${t.mk}"><img class="vt-poster" alt="" loading="lazy" src="${MKT(t.mk, 0)}" data-n="0" onerror="fsThumbErr(this)"><i class="live-badge anim">▶ MOVING</i><small>${t.name}</small></button>`
      : t.video
      ? `<button class="theme photo ${settings.videoBg && settings.videoBg.includes(t.video) ? "active" : ""}" data-video="${t.video}" style="background-image:url('https://i.ytimg.com/vi/${t.video}/mqdefault.jpg')"><i class="live-badge anim">▶ MOVING</i><small>${t.name}</small></button>`
      : `<button class="theme photo" data-theme="u:${t.id}" data-fx="${t.fx || "none"}" data-level="${t.level ?? ""}" style="background-image:url('${U(t.id, 400)}')"><img src="${U(t.id, 400)}" alt="" hidden onerror="this.parentElement.remove()" />${t.fx ? `<i class="live-badge">LIVE</i>` : ""}<small>${t.name}</small></button>`;
    const cats = ["My backgrounds", ...sceneLib.map((c) => c.cat), "Colors"];
    const picks = settings.slidePicks || [];
    let html = `<div class="slide-bar ${settings.slideOn ? "on" : ""} ${slidePicking ? "picking" : ""}">
        <label class="check slide-main"><span class="sl-txt"><b>Slideshow</b><small>${picks.length ? `${picks.length} picked` : "Pick some photos to flip through"}</small></span><input type="checkbox" id="slideOn" ${settings.slideOn ? "checked" : ""} /></label>
        <label class="slide-every">Change every <select id="slideEvery">${[[0.5, "30 sec"], [1, "1 min"], [3, "3 min"], [5, "5 min"], [10, "10 min"], [15, "15 min"], [30, "30 min"], [60, "1 hour"]].map(([v, n]) => `<option value="${v}" ${+settings.slideEvery === v ? "selected" : ""}>${n}</option>`).join("")}</select></label>
        <label class="check slide-shuf">Shuffle<input type="checkbox" id="slideShuffle" ${settings.slideShuffle ? "checked" : ""} /></label>
        <button class="btn ${slidePicking ? "primary" : "ghost"} small" id="slidePick">${slidePicking ? "Done" : "Pick photos"}</button>
        ${slidePicking ? `<p class="muted small slide-tip">Tap photos in any category to add or remove them.${picks.length ? ` <button class="link-btn" id="slideClear">Clear all</button>` : ""}</p>` : ""}
      </div>`;
    html += `<div class="chips cat-row">` + cats.map((c) => `<button class="chip ${c === themeCat ? "active" : ""}" data-cat="${c}">${c}</button>`).join("") + `</div>`;
    if (themeCat === "My backgrounds") {
      html += `<div class="theme-grid" id="mineGrid"><p class="muted small">Looking for your backgrounds…</p></div><p class="muted small mine-help"><b>Pictures &amp; GIFs</b> go in the <b>images</b> folder, <b>videos</b> in the <b>videos</b> folder, with any names. Upload them to GitHub and they show up here (give it a minute after uploading). Pictures under 1000 px wide are skipped because they look blurry full-screen.</p>`;
      setTimeout(findMine, 0);
    } else if (themeCat === "Colors") {
      html += `<div class="theme-grid">` + Object.entries(themes).map(([k, t]) =>
        `<button class="theme" data-theme="${k}" style="background:${t.css}"><small>${t.name}</small></button>`).join("");
      if (settings.customBg) html += `<button class="theme" data-theme="custom" style="background:url('${settings.customBg}') center/cover"><small>Custom</small></button>`;
      html += `</div>`;
    } else {
      const c = sceneLib.find((x) => x.cat === themeCat) || sceneLib[0];
      html += `<div class="theme-grid">` + c.items.map(tile).join("") + `</div>`;
      if (c.cat === "Animated") {
        html += `<div class="local-wrap vids hidden"><h5>Your videos</h5><div class="theme-grid">` + localVideos.map((f) =>
          `<button class="theme photo vid-tile hidden ${settings.videoBg === f ? "active" : ""}" data-local="${f}"><video muted loop playsinline preload="metadata" src="${f}#t=1" onloadeddata="this.parentElement.classList.remove('hidden');this.closest('.local-wrap').classList.remove('hidden')"></video><i class="live-badge anim">▶ YOURS</i><small>${f.replace(/^videos\//, "").replace(/\.\w+$/, "")}</small></button>`).join("") + `</div></div>`;
      }
    }
    $("#themeGrid").innerHTML = html;
    applyBg(); markPicks();
  }
  // ---------- background slideshow: flips through the photos you picked ----------
  let slidePicking = false, slideLast = Date.now();
  if (settings.slideEvery == null) settings.slideEvery = 5;
  const pickKey = (t) => t.dataset.theme || (t.dataset.local ? "vid:" + t.dataset.local : t.dataset.mk ? "mk:" + t.dataset.mk : "");
  function markPicks() {
    const set = new Set((settings.slidePicks || []).map((p) => p.key));
    $$("#themeGrid .theme").forEach((t) => t.classList.toggle("picked", set.has(pickKey(t))));
    $("#themeGrid").classList.toggle("pick-mode", slidePicking);
  }
  function togglePick(t) {
    const key = pickKey(t); if (!key || key === "custom") return;
    const picks = settings.slidePicks || (settings.slidePicks = []);
    const i = picks.findIndex((p) => p.key === key);
    if (i >= 0) picks.splice(i, 1);
    else picks.push({ key, fx: t.dataset.fx || "none", level: t.dataset.level ? +t.dataset.level : null, name: t.querySelector("small")?.textContent || "" });
    saveSettings(); markPicks();
    const sm = $(".slide-bar .sl-txt small"); if (sm) sm.textContent = picks.length ? `${picks.length} picked` : "Pick some photos to flip through";
  }
  function slideGo(d = 1) {
    const picks = settings.slidePicks || []; if (!picks.length) return;
    const cur = picks.findIndex((p) => p.key === settings.theme || p.key === "vid:" + settings.videoBg || p.key === "mk:" + String(settings.videoBg || "").replace(/^mixkit:/, ""));
    let i;
    if (settings.slideShuffle && picks.length > 2) { do i = Math.floor(Math.random() * picks.length); while (i === cur); }
    else i = ((cur < 0 ? -1 : cur) + d + picks.length) % picks.length;
    const p = picks[i]; slideLast = Date.now();
    const show = () => {
      if (p.key.startsWith("vid:")) { setVideoBg(p.key.slice(4)); return; }
      if (p.key.startsWith("mk:")) { settings.fx = "none"; fx.set("none"); setVideoBg("mixkit:" + p.key.slice(3)); return; }
      if (settings.videoBg) { settings.videoBg = null; applyVideo(); }
      settings.theme = p.key; settings.fx = p.fx || "none";
      if (p.level != null) setRainLevel(p.level);
      const fs = $("#fxSelect"); if (fs) fs.value = settings.fx;
      saveSettings(); applyBg(); try { updateSceneName(); } catch {}
    };
    const src = !p.key.includes(":") || /^(u|photo):/.test(p.key) ? themeSrc(p.key) : null;
    if (src) { const im = new Image(); let done = false; const go = () => { if (!done) { done = true; show(); } }; im.onload = go; im.onerror = go; setTimeout(go, 6000); im.src = src; }
    else show();
  }
  setInterval(() => {
    if (!settings.slideOn || document.hidden || !(settings.slidePicks || []).length) return;
    if (Date.now() - slideLast >= (+settings.slideEvery || 5) * 60000) slideGo(1);
  }, 5000);
  $("#themeGrid").addEventListener("change", (e) => {
    if (e.target.id === "slideOn") {
      settings.slideOn = e.target.checked; saveSettings();
      if (settings.slideOn && !(settings.slidePicks || []).length) { slidePicking = true; toast("Tap the photos you want in your slideshow"); }
      else if (settings.slideOn) { toast(`Slideshow on: a new picture every ${$("#slideEvery").selectedOptions[0].text}`); slideLast = Date.now(); }
      renderThemes();
    }
    if (e.target.id === "slideEvery") { settings.slideEvery = +e.target.value; slideLast = Date.now(); saveSettings(); }
    if (e.target.id === "slideShuffle") { settings.slideShuffle = e.target.checked; saveSettings(); }
  });
  // hover a moving tile to preview it (only one small preview video at a time)
  $("#themeGrid").addEventListener("mouseover", (e) => {
    const t = e.target.closest(".vid-tile"); if (!t || t.querySelector("video.vt-prev")) return;
    const src = t.dataset.mk ? MK(t.dataset.mk, 360) : t.dataset.local; if (!src) return;
    $$("#themeGrid video.vt-prev").forEach((v) => v.remove());
    const v = document.createElement("video");
    v.className = "vt-prev"; v.muted = true; v.loop = true; v.playsInline = true; v.src = src;
    v.addEventListener("playing", () => v.classList.add("on"), { once: true });
    t.prepend(v); v.play().catch(() => {});
  });
  $("#themeGrid").addEventListener("mouseout", (e) => { const t = e.target.closest(".vid-tile"); if (t && !t.contains(e.relatedTarget)) t.querySelector("video.vt-prev")?.remove(); });
  $("#themeGrid").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (chip) { themeCat = chip.dataset.cat; store.set("themeCat", themeCat); renderThemes(); }
  });
  $("#themeGrid").addEventListener("click", (e) => {
    if (e.target.closest("#slidePick")) { slidePicking = !slidePicking; if (!slidePicking && (settings.slidePicks || []).length && !settings.slideOn) { settings.slideOn = true; saveSettings(); toast("Slideshow on"); } renderThemes(); return; }
    if (e.target.closest("#slideClear")) { settings.slidePicks = []; saveSettings(); renderThemes(); return; }
    const t = e.target.closest(".theme"); if (!t) return;
    if (slidePicking) { togglePick(t); return; }
    if (t.dataset.video) { setVideoBg(t.dataset.video); renderThemes(); return; }
    if (t.dataset.mk) { settings.fx = "none"; $("#fxSelect").value = "none"; fx.set("none"); setVideoBg("mixkit:" + t.dataset.mk); renderThemes(); return; }
    if (t.dataset.local) { setVideoBg(t.dataset.local); renderThemes(); return; }
    if (settings.videoBg && store.get("videoFromLib")) { settings.videoBg = null; applyVideo(); }
    settings.theme = t.dataset.theme;
    settings.fx = t.dataset.fx || "none";
    if (t.dataset.level) setRainLevel(+t.dataset.level);
    $("#fxSelect").value = settings.fx;
    saveSettings(); applyBg();
  });
  // animated (video) backgrounds from the library
  function setVideoBg(val) {
    settings.videoBg = /^(mixkit:|videos\/|https?:)/.test(val) ? val : ytWatch(val); store.set("videoFromLib", true);
    settings.fx = "none"; $("#fxSelect").value = "none";
    saveSettings(); applyBg(); applyVideo();
    $("#videoInput").value = settings.videoBg;
  }
  $("#fxSelect").addEventListener("change", (e) => { settings.fx = e.target.value; saveSettings(); applyBg(); });
  $("#motionCheck").addEventListener("change", (e) => { settings.motion = e.target.checked; saveSettings(); applyBg(); });
  $("#fxSelect").value = settings.fx;
  $("#motionCheck").checked = settings.motion;
  function setCustomBg(src) {
    settings.customBg = src; settings.theme = "custom";
    if (!saveSettings()) { toast("Image too large to save. It will reset on reload"); }
    renderThemes();
  }
  $("#bgUrlForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const url = $("#bgUrlInput").value.trim();
    if (!/^https?:\/\//.test(url)) return toast("Please enter a valid image URL");
    const img = new Image();
    img.onload = () => setCustomBg(url);
    img.onerror = () => toast("Couldn't load that image");
    img.src = url;
  });
  $("#bgUpload").addEventListener("change", (e) => {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      // downscale so it fits in localStorage
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1920 / img.width);
        const c = document.createElement("canvas");
        c.width = img.width * scale; c.height = img.height * scale;
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        setCustomBg(c.toDataURL("image/jpeg", 0.82));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
  // video background (YouTube, muted, looping)
  function ytId(url) {
    try {
      const u = new URL(url);
      if (u.hostname.includes("youtu.be")) return u.pathname.slice(1);
      const m = u.pathname.match(/^\/(live|embed|shorts)\/([\w-]+)/);
      return m ? m[2] : u.searchParams.get("v");
    } catch { return null; }
  }
  $("#vidQuality").value = settings.vidQuality || "1080";
  $("#vidQuality").addEventListener("change", (e) => { settings.vidQuality = e.target.value; saveSettings(); applyVideo(); });
  // video backgrounds: Mixkit loops ("mixkit:ID"), your own files (videos/…), any .mp4 link, or YouTube
  const MK = (id, q) => `https://assets.mixkit.co/videos/${id}/${id}-${q}.mp4`;
  const MKT = (id, n) => `https://assets.mixkit.co/videos/${id}/${id}-thumb-360-${n}.jpg`;
  // Mixkit names its preview images …-thumb-360-0/3/4.jpg; try each, then fall back to the clip's first frame
  window.fsThumbErr = (img) => {
    const order = [0, 3, 4, 1, 2], i = order.indexOf(+img.dataset.n) + 1;
    const id = img.closest("[data-mk]")?.dataset.mk; if (!id) return;
    if (i < order.length) { img.dataset.n = order[i]; img.src = MKT(id, order[i]); }
    else { img.remove(); }
  };
  const qualityChain = () => ({ "2160": [2160, 1080, 720, 360], "1080": [1080, 720, 360], "720": [720, 360] }[settings.vidQuality || "1080"]);
  const isFileVideo = (v) => /^mixkit:\d+$/.test(v) || /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(v) || /^videos\//.test(v);
  // Seamless loop: two copies of the clip; near the end the second one fades in from the start,
  // so you never see the jump back to the beginning.
  let loopTimer = null;
  function startLoop(box, sources) {
    clearInterval(loopTimer);
    box.innerHTML = "";
    const make = () => {
      const el = document.createElement("video");
      el.className = "bg-vid"; el.muted = true; el.defaultMuted = true; el.playsInline = true; el.preload = "auto";
      el.setAttribute("muted", ""); el.setAttribute("playsinline", ""); el.disablePictureInPicture = true;
      el.innerHTML = sources; box.appendChild(el); return el;
    };
    let cur = make(), nxt = make(), fading = false;
    const FADE = 1.4;
    cur.addEventListener("loadeddata", () => { cur.classList.add("on", "top"); if (settings.perfVideo === false) cur.pause(); }, { once: true });
    if (settings.perfVideo !== false) cur.play().catch(() => {});
    const swap = () => {
      if (fading) return; fading = true;
      try { nxt.currentTime = 0; } catch {}
      nxt.play().catch(() => {});
      nxt.classList.add("top", "on"); cur.classList.remove("top");
      setTimeout(() => { cur.pause(); cur.classList.remove("on"); [cur, nxt] = [nxt, cur]; fading = false; }, FADE * 1000 + 120);
    };
    loopTimer = setInterval(() => {
      if (!cur.isConnected) { clearInterval(loopTimer); return; }
      if (document.body.classList.contains("app-open") || settings.perfVideo === false) return;
      const d = cur.duration;
      if (d && isFinite(d) && d > FADE * 2 && cur.currentTime >= d - FADE - 0.2) swap();
    }, 100);
    [cur, nxt].forEach((el) => el.addEventListener("ended", () => { if (el === cur) swap(); }));
    // save power: stop the video while the tab is in the background
    document.addEventListener("visibilitychange", () => {
      if (!cur.isConnected) return;
      if (document.hidden) cur.pause(); else if (!document.body.classList.contains("app-open") && settings.perfVideo !== false) cur.play().catch(() => {});
    });
  }
  let bgYt = null, bgYtLoop = 0;
  function applyVideo() {
    const v = settings.videoBg;
    const box = $("#bgVideo");
    if (v && isFileVideo(v)) {
      const sources = v.startsWith("mixkit:")
        ? qualityChain().map((q) => `<source src="${MK(v.slice(7), q)}" type="video/mp4" />`).join("")
        : `<source src="${escapeHtml(v)}" />`;
      if (box.dataset.v !== v + (settings.vidQuality || "")) {
        box.dataset.v = v + (settings.vidQuality || "");
        startLoop(box, sources);
      }
    } else {
      const id = v && ytId(v);
      if (box.dataset.v === (v || "") && box.querySelector("iframe, #bgYt")) { /* already showing this one */ }
      else {
        try { bgYt?.destroy?.(); } catch {} bgYt = null; clearInterval(bgYtLoop);
        box.innerHTML = id ? `<div id="bgYt"></div>` : "";
        box.classList.remove("yt-on");
        box.dataset.v = v || "";
        if (id) loadYtApi().then(() => {
          if (box.dataset.v !== v) return;
          // a silent YouTube background: no buttons, no titles, no end screen, never stays paused
          bgYt = new YT.Player("bgYt", {
            videoId: id, host: "https://www.youtube-nocookie.com",
            playerVars: { autoplay: 1, mute: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, playsinline: 1, rel: 0, cc_load_policy: 0 },
            events: {
              onReady: (ev) => { ev.target.mute(); ev.target.playVideo(); },
              onStateChange: (ev) => {
                const S = YT.PlayerState;
                if (ev.data === S.PLAYING) box.classList.add("yt-on");
                if (ev.data === S.ENDED) { bgYt.seekTo(0, true); bgYt.playVideo(); }
                if ((ev.data === S.PAUSED || ev.data === S.CUED) && !document.hidden) setTimeout(() => { try { bgYt?.playVideo(); } catch {} }, 250);
              },
            },
          });
          bgYtLoop = setInterval(() => {   // loop a moment before the end, so YouTube's end screen never shows
            try { const d = bgYt.getDuration(), t = bgYt.getCurrentTime(); if (d > 4 && t > d - 1.2) bgYt.seekTo(0, true); } catch {}
          }, 500);
        });
      }
    }
    document.body.classList.toggle("has-bgvideo", !!v);
    $("#videoOff").classList.toggle("hidden", !v);
  }
  $("#videoForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const url = $("#videoInput").value.trim();
    if (!ytId(url) && !isFileVideo(url)) return toast("Paste a YouTube link or a direct .mp4 video link");
    settings.videoBg = url; store.set("videoFromLib", false); saveSettings(); applyVideo();
  });
  $("#videoOff").addEventListener("click", () => { settings.videoBg = null; saveSettings(); applyVideo(); renderThemes(); });
  $("#videoInput").value = settings.videoBg || "";
  applyVideo();

  $("#dimRange").value = settings.dim;
  $("#dimRange").addEventListener("input", (e) => { settings.dim = +e.target.value; saveSettings(); applyBg(); });
  renderThemes();

  // ---------- settings panel ----------
  const bind = (id, key, type = "value") => {
    const el = $(id);
    if (!el) return; // never let one missing switch stop the whole app
    el[type === "check" ? "checked" : "value"] = settings[key];
    el.addEventListener("change", () => {
      let v = type === "check" ? el.checked : type === "num" ? Math.max(+el.min || 1, Math.min(+el.max || 999, parseInt(el.value) || defaults[key])) : el.value.trim();
      if (type === "num") el.value = v;
      settings[key] = v; saveSettings();
      onSettingChange(key);
    });
  };
  function onSettingChange(key) {
    if (key === "interval") { if (timer.cycleDone >= (+settings.interval || 4) && timer.mode === "focus") { timer.cycleDone = 0; saveCycle(); } renderTimer(); }
    if (key === "name" || key === "h24") updateClock();
    if (key === "showQuote") renderQuote();
    if (key === "sceneColors") updateSceneColors();
    if (key === "night") applyNight();
    if (key === "calm") wake();
    if ((key === "recArm" || key === "recPulse") && typeof applyRecordExtras === "function") applyRecordExtras();
    if (["calmKeep", "calmMusic", "calmLines"].includes(key)) { if (document.body.classList.contains("calm-idle")) { calmExit(); calmEnter(); } }
    if (key === "quoteEvery") { quoteIdx = -1; renderQuote(); }
    if (["focus", "short", "long"].includes(key) && !timer.running && timer.remaining === timer.total) setMode(timer.mode);
    if (key === "notify" && settings.notify && "Notification" in window) {
      Notification.requestPermission().then((p) => { if (p !== "granted") { settings.notify = false; $("#setNotify").checked = false; saveSettings(); toast("Notifications blocked by browser"); } });
    }
  }
  // ================= look & feel =================
  var lookReady = false;
  // 1) colours taken from the background
  const ART_COLORS = { nightdesk: "#ffc979", cafe: "#f6c27a", sunset: "#ff9fb8", cabin: "#ffb35c", rooftop: "#b9a7ff" };
  const hexRgb = (h) => { h = h.replace("#", ""); if (h.length === 3) h = h.split("").map((c) => c + c).join(""); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  function rgbToHsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s2 = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s2 = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s2, l]; }
  const hsl = (h, s2, l) => `hsl(${Math.round(h * 360)} ${Math.round(s2 * 100)}% ${Math.round(l * 100)}%)`;
  // turn any colour into a pleasant accent: bright enough, not too grey
  function accentFrom(rgb) {
    const [h, s2] = rgbToHsl(...rgb);
    if (s2 < 0.12) return null;
    return { ui: hsl(h, Math.min(0.85, Math.max(0.5, s2 * 1.25)), 0.68), glow: `hsl(${Math.round(h * 360)} 90% 65% / .45)`, h };
  }
  function vividColor(img) {
    const c = document.createElement("canvas"), W = 40, H = 24; c.width = W; c.height = H;
    const g = c.getContext("2d"); g.drawImage(img, 0, 0, W, H);
    const d = g.getImageData(0, 0, W, H).data, buckets = new Array(18).fill(0).map(() => ({ w: 0, r: 0, g: 0, b: 0 }));
    for (let i = 0; i < d.length; i += 4) {
      const [h, s2, l] = rgbToHsl(d[i], d[i + 1], d[i + 2]);
      if (s2 < 0.18 || l < 0.12 || l > 0.92) continue;
      const w = s2 * (1 - Math.abs(l - 0.55)), k = Math.floor(h * 18) % 18, bk = buckets[k];
      bk.w += w; bk.r += d[i] * w; bk.g += d[i + 1] * w; bk.b += d[i + 2] * w;
    }
    const best = buckets.reduce((a, b) => (b.w > a.w ? b : a));
    return best.w > 0.5 ? [best.r / best.w, best.g / best.w, best.b / best.w] : null;
  }
  var colorJob = 0;
  function setSceneAccent(a) {
    const r = document.documentElement.style;
    if (!a) { applyAccent(true); r.setProperty("--scene", "#ffffff"); r.setProperty("--scene-glow", "rgba(255,255,255,.25)"); return; }
    r.setProperty("--ui", a.ui); r.setProperty("--on-ui", "#16121c"); r.setProperty("--ui-glow", a.glow);
    r.setProperty("--scene", a.ui); r.setProperty("--scene-glow", a.glow);
  }
  function updateSceneColors() {
    if (!lookReady) return;
    const job = ++colorJob;
    if (!settings.sceneColors || document.body.classList.contains("night")) { setSceneAccent(null); applyNight(); return; }
    const vb = settings.videoBg || "", th = settings.theme || "";
    const byName = (n) => /fire|ember|candle|stove|hearth|cabin|lamp|cozy/i.test(n) ? "#ffb35c" : /rain|night|city|neon|storm|street/i.test(n) ? "#8fb8ff" : /snow|winter|ice/i.test(n) ? "#cfe3ff" : /sun|sky|aurora|dusk|pink/i.test(n) ? "#ff9fb8" : /forest|leaf|nature|green/i.test(n) ? "#8fe3a0" : null;
    const fromHex = (hx) => setSceneAccent(accentFrom(hexRgb(hx)));
    const fromImg = (src, fallbackName) => {
      const img = new Image(); img.crossOrigin = "anonymous";
      img.onload = () => { if (job !== colorJob) return; try { const c = vividColor(img); if (c) { setSceneAccent(accentFrom(c)); return; } } catch {} const n = byName(fallbackName || ""); n ? fromHex(n) : setSceneAccent(null); };
      img.onerror = () => { if (job !== colorJob) return; const n = byName(fallbackName || ""); n ? fromHex(n) : setSceneAccent(null); };
      img.src = src;
    };
    if (vb.startsWith("mixkit:")) { const id = vb.slice(7), sc = allScenes.find((t) => String(t.mk) === id); fromImg(MKT(id, 0), sc?.name); return; }
    if (th.startsWith("art:")) { fromHex(ART_COLORS[th.slice(4)] || "#ffffff"); return; }
    if (th.startsWith("u:")) { const sc = allScenes.find((t) => "u:" + t.id === th); fromImg(U(th.slice(2), 120), sc?.name); return; }
    if (themes[th]) { const m = themes[th].css.match(/#[0-9a-f]{6}/i); m ? fromHex(m[0]) : setSceneAccent(null); return; }
    if (th.startsWith("photo:")) { fromImg(th.slice(6), th); return; }
    if (th === "custom" && settings.customBg) { fromImg(settings.customBg); return; }
    setSceneAccent(null);
  }
  // 5) night mode: dim the scene, warm amber clock
  function applyNight() {
    const h = new Date().getHours();
    const on = settings.night === "on" || (settings.night === "auto" && (h >= 20 || h < 6));
    const was = document.body.classList.contains("night");
    document.body.classList.toggle("night", on);
    if (on) { const r = document.documentElement.style; r.setProperty("--ui", "#ffb35c"); r.setProperty("--on-ui", "#1d1206"); r.setProperty("--ui-glow", "rgba(255,170,80,.4)"); r.setProperty("--scene", "#ffb35c"); r.setProperty("--scene-glow", "rgba(255,160,70,.35)"); }
    else if (was) updateSceneColors();
  }
  setInterval(() => { if (settings.night === "auto") applyNight(); }, 60000);
  // 4) confetti when a session or a task is finished
  function celebrate() {
    if (!settings.confetti || settings.perfAnim === false) return;
    const cv = document.createElement("canvas"); cv.className = "confetti";
    const dpr = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    document.body.appendChild(cv);
    const g = cv.getContext("2d"), cs = getComputedStyle(document.documentElement);
    const cols = [cs.getPropertyValue("--ui").trim() || "#fff", "#ffffff", "#ffd27a", "#ff9fb8", "#8fd3ff", "#b9a7ff"];
    const P = Array.from({ length: 140 }, () => ({
      x: cv.width / 2 + (Math.random() - .5) * 120 * dpr, y: cv.height * 0.45,
      vx: (Math.random() - .5) * 16 * dpr, vy: (-6 - Math.random() * 12) * dpr,
      r: (3 + Math.random() * 4) * dpr, a: Math.random() * 6.28, va: (Math.random() - .5) * 0.3, c: cols[Math.floor(Math.random() * cols.length)], round: Math.random() < 0.35,
    }));
    const t0 = performance.now();
    (function frame(t) {
      const k = (t - t0) / 1000; g.clearRect(0, 0, cv.width, cv.height);
      for (const p of P) {
        p.vy += 0.38 * dpr; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.a += p.va;
        g.save(); g.globalAlpha = Math.max(0, 1 - Math.max(0, k - 1.6) / 0.8); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c;
        if (p.round) { g.beginPath(); g.arc(0, 0, p.r * 0.6, 0, 6.28); g.fill(); } else g.fillRect(-p.r, -p.r * 0.45, p.r * 2, p.r * 0.9);
        g.restore();
      }
      if (k < 2.4) requestAnimationFrame(frame); else cv.remove();
    })(t0);
  }
  window.fsCelebrate = celebrate;
  // 2) calm focus: everything but the time fades away after a few still seconds while the timer runs
  let calmT = null, overFrame = false;
  document.addEventListener("mouseover", (e) => { overFrame = e.target?.tagName === "IFRAME"; }, true);
  document.addEventListener("mousemove", (e) => { if (e.target?.tagName !== "IFRAME") overFrame = false; }, { passive: true, capture: true });
  function wake() {
    if (document.body.classList.contains("calm-idle")) calmExit();
    clearTimeout(calmT);
    calmT = setTimeout(() => {
      const busy = document.querySelector(".panel.open, .brand-menu:not(.hidden), .tp-menu:not(.hidden), .pb-vol.open") || document.activeElement?.matches?.("input, textarea, select");
      const v = document.body.dataset.view;
      const ok = v === "focus" ? timer.running : (v === "home" || v === "ambient");   // focus: only while the timer runs · Home & Ambient: whenever the mouse is still   // calm focus: only in focus mode, only while the timer runs
      if (settings.calm && ok && !busy && !overFrame && !document.body.classList.contains("app-open") && !inOwnAppWindow()) calmEnter();
    }, 4000);
  }
  // the calm stage: the time (and the one thing you chose to keep) glide to the middle,
  // a gentle line of encouragement up top, and a little record / sound bars when music plays
  const CALM_KEEP = { task: "#taskCard", dots: "#sessionDots" };
  let calmMoved = [], calmTimer = null, calmLineAt = 0, calmLineIdx = -1;
  const LINES = {
    focus: ["Keep going.", "You're doing great.", "One thing at a time.", "Stay with it.", "Small steps add up.", "You've got this.",
      "Deep breath. Keep going.", "Future you says thanks.", "Progress, not perfection.", "Just this one thing.", "Every minute counts.", "Look how far you've come."],
    end: ["Almost there.", "Final stretch.", "Finish strong."],
    break: ["Rest well.", "Stretch a little.", "Drink some water.", "Look away from the screen.", "Breathe.", "You earned this."],
  };
  function calmPlace() {
    calmMoved.forEach((el) => { el.style.removeProperty("--cx-t"); el.style.removeProperty("--cy-t"); });
    calmMoved = [];
    if (!document.body.classList.contains("calm-idle")) return;
    if (document.body.dataset.view !== "focus") return; // home & ambient: the clock is already centred
    const swPage = document.querySelector(".fp-dot.active")?.dataset.p === "1";
    const face = swPage ? $("#swTime") : $("#timerFace");
    const keep = !swPage && CALM_KEEP[settings.calmKeep] ? $(CALM_KEEP[settings.calmKeep]) : null;
    if (!face) return;
    const z = (el) => parseFloat(getComputedStyle(el).zoom) || 1;
    // measure where things sit now (with no calm offsets applied)
    face.style.transition = "none"; face.style.scale = "1"; if (keep) keep.style.transition = "none";
    const fr = face.getBoundingClientRect(), kr = keep?.getBoundingClientRect();
    void face.offsetWidth; face.style.transition = ""; face.style.scale = ""; if (keep) keep.style.transition = "";
    const gap = keep ? Math.max(26, fr.height * 0.12) : 0;
    const total = fr.height + (keep ? gap + kr.height : 0);
    const top = (innerHeight - total) / 2;
    const set = (el, r, y, zz) => {
      el.style.setProperty("--cx-t", `${((innerWidth / 2 - (r.left + r.width / 2)) / zz).toFixed(1)}px`);
      el.style.setProperty("--cy-t", `${((y - r.top) / zz).toFixed(1)}px`);
      calmMoved.push(el);
    };
    set(face, fr, top, z(face));
    if (keep) set(keep, kr, top + fr.height + gap, z(keep));
  }
  function calmEnter() {
    const b = document.body;
    b.classList.remove("calm-keep-progress", "calm-keep-task", "calm-keep-dots", "calm-keep-none");
    b.classList.add("calm-idle", "calm-keep-" + (settings.calmKeep || "progress"));
    calmPlace();
    calmLineAt = 0; calmTick(); [250, 600, 1000, 1500].forEach((ms) => setTimeout(() => { if (document.body.classList.contains("calm-idle")) placeCalmLine(); }, ms));
    clearInterval(calmTimer); calmTimer = setInterval(calmTick, 1000);
  }
  function calmExit() {
    const b = document.body;
    b.classList.remove("calm-idle", "calm-line-on", "calm-music-on", "cm-paused");
    calmPlace();
    clearInterval(calmTimer); calmTimer = null;
  }
  // the encouragement line sits halfway between the tag (+ time) at the top and the clock / timer
  function placeCalmLine() {
    const line = $("#calmLine"); if (!line) return;
    const v = document.body.dataset.view, seen = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && +getComputedStyle(el).opacity > 0.05 ? r : null; };
    const top = v === "focus" ? seen($(".fp-timer > .focus-head")) : seen($("header.topbar .island"));
    const swPage = document.querySelector(".fp-dot.active")?.dataset.p === "1";
    const below = v === "focus" ? seen(swPage ? $("#swTime") : $("#timerFace")) : v === "home" ? (seen($("#greeting")) || seen($("#clock"))) : null;
    const h = line.offsetHeight || 26, a = top ? top.bottom : 24;
    let y = below && below.top - a > h + 10 ? a + (below.top - a - h) * 0.27 : a + 22;   // a little closer to the tag than to the clock
    line.style.top = Math.round(y) + "px";
  }
  addEventListener("resize", () => { if (document.body.classList.contains("calm-idle")) placeCalmLine(); });
  function calmTick() {
    const b = document.body;
    if (!b.classList.contains("calm-idle") || !$("#calmLine") || !$("#calmMusic")) return;
    placeCalmLine();
    // encouragement: a new line every ~12s, cross-fading
    const running = timer.running || sw.running;
    const lineOn = settings.calmLines !== false && timer.running;   // only while the timer runs (the stopwatch doesn't count)
    b.classList.toggle("calm-line-on", lineOn);
    if (lineOn && Date.now() - calmLineAt > 12000) {
      calmLineAt = Date.now();
      const pool = timer.running && timer.mode !== "focus" ? LINES.break
        : timer.running && timer.remaining < 120 && ttype() !== "countup" ? LINES.end : LINES.focus;
      let i; do { i = Math.floor(Math.random() * pool.length); } while (pool.length > 1 && pool[i] === $("#calmLine").textContent);
      const el = $("#calmLine");
      el.classList.remove("show");
      setTimeout(() => { el.textContent = pool[i]; el.classList.add("show"); }, el.textContent ? 900 : 50);
    }
    // music: record or sound bars
    const pl = $("#player");
    const loaded = pl && !pl.classList.contains("hidden"), playing = loaded && pl.classList.contains("is-playing");
    const kind = settings.calmMusic || "record";
    // a song is loaded: the record shows — spinning while it plays; paused, it stands still with the arm lifted off
    b.classList.toggle("calm-music-on", !!loaded && kind !== "none");
    b.classList.toggle("cm-paused", !!loaded && !playing);
    const cm = $("#calmMusic");
    cm.dataset.kind = kind;
    $("#cmTitle").textContent = $("#playerTitle")?.textContent || "";
    $("#cmSub").textContent = $("#pbSub")?.textContent || "";
    const art = $("#pbArt")?.style.backgroundImage || "";
    cm.style.setProperty("--art", art && art !== "none" ? art : "none");
    if (cm.dataset.art !== art) { cm.dataset.art = art; musicColors(art).then((c) => c.forEach((v, i) => cm.style.setProperty(`--m${i + 1}`, v))); }
  }
  // the music's colours, from its cover art (or the accent colour when the art can't be read)
  const colorCache = new Map();
  const cv2 = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const mHsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, s, l]; };
  const mCss = (h, s, l) => `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
  function accentTrio() {
    cv2.fillStyle = "#ff9f5a"; cv2.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--ui").trim() || "#ff9f5a";
    const hx = cv2.fillStyle; const n = parseInt(hx.slice(1), 16);
    const [h, s] = mHsl(n >> 16, (n >> 8) & 255, n & 255);
    const ss = Math.max(.55, s);
    return [mCss(h, ss, .6), mCss(h + 40, ss, .55), mCss(h - 50, ss * .9, .5)];
  }
  function musicColors(artCss) {
    const url = /url\(["']?(.*?)["']?\)/.exec(artCss || "")?.[1];
    if (!url) return Promise.resolve(accentTrio());
    if (colorCache.has(url)) return Promise.resolve(colorCache.get(url));
    return new Promise((res) => {
      const img = new Image(); img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          cv2.canvas.width = cv2.canvas.height = 32; cv2.drawImage(img, 0, 0, 32, 32);
          const d = cv2.getImageData(0, 0, 32, 32).data, buckets = Array.from({ length: 12 }, () => ({ w: 0, h: 0, s: 0, l: 0 }));
          for (let i = 0; i < d.length; i += 4) {
            const [h, s, l] = mHsl(d[i], d[i + 1], d[i + 2]);
            if (l < .1 || l > .93) continue;
            const w = s * (1 - Math.abs(l - .55)) + .02, bk = buckets[Math.floor(h / 30) % 12];
            bk.w += w; bk.h += h * w; bk.s += s * w; bk.l += l * w;
          }
          const top = buckets.filter((b) => b.w > 0).sort((a, b) => b.w - a.w).slice(0, 3)
            .map((b) => mCss(b.h / b.w, Math.min(1, Math.max(.45, (b.s / b.w) * 1.25)), Math.min(.68, Math.max(.42, b.l / b.w))));
          const acc = accentTrio(); while (top.length < 3) top.push(acc[top.length]);
          colorCache.set(url, top); res(top);
        } catch { res(accentTrio()); }
      };
      img.onerror = () => res(accentTrio());
      img.src = url;
    });
  }
  addEventListener("resize", () => { if (document.body.classList.contains("calm-idle")) calmPlace(); });
  // sound bars that move like music: a beat on the low bars, livelier highs, flat when paused, smaller when quieter
  (function eqLoop() {
    let N = +settings.barCount || 9, built = false, lv = new Array(30).fill(.15), t0 = performance.now(), nextBeat = 0, beatLen = 60000 / 112;
    function frame(now) {
      requestAnimationFrame(frame);
      const b = document.body, cm = $("#calmMusic");
      if (!cm || !b.classList.contains("calm-music-on")) return;
      if (now - (frame.last || 0) < 70) return; frame.last = now;
      if (cm.dataset.kind !== "bars") {
        // the record's glow ring, the needle light and the light under the record: they all kick on each beat
        const pl0 = $("#player"), on = pl0 && pl0.classList.contains("is-playing");
        const vol0 = Math.max(.25, (+($("#pbVol")?.value ?? 70)) / 100);
        if (now > nextBeat) { nextBeat = now + beatLen * (Math.random() < .15 ? .5 : 1); frame.kick = (.75 + Math.random() * .25) * vol0; }
        frame.kick = (frame.kick || 0) * .8;
        frame.lvl = (frame.lvl || 0) * .9 + (on ? (.35 + Math.random() * .4) * vol0 : 0) * .1;
        cm.style.setProperty("--kick", on ? frame.kick.toFixed(3) : "0");
        cm.style.setProperty("--lvl", frame.lvl.toFixed(3));
        // tone arm follows the song: outer edge at the start, near the label at the end
        let prog = 0;
        try { const d = ytPlayer?.getDuration?.(), t = ytPlayer?.getCurrentTime?.(); if (d > 0 && t >= 0) prog = t / d; } catch {}
        if (!prog) { if (on) frame.el = (frame.el || 0) + (now - (frame.lastT || now)); prog = ((frame.el || 0) / 210000) % 1; }
        frame.lastT = now;
        cm.style.setProperty("--arm-p", Math.min(1, Math.max(0, prog)).toFixed(4));
        return;
      }
      const eq = $(".cm-eq", cm);
      if (!built || eq.children.length !== (+settings.barCount || 9)) { N = +settings.barCount || 9; eq.innerHTML = "<i></i>".repeat(N); built = true; }
      const pl = $("#player"), playing = pl && pl.classList.contains("is-playing");
      const vol = Math.max(.25, (+($("#pbVol")?.value ?? 70)) / 100);
      if (now > nextBeat) { nextBeat = now + beatLen * (Math.random() < .15 ? .5 : 1); frame.kick = 1; }
      frame.kick = (frame.kick || 0) * .72;
      const bars = eq.children;
      for (let i = 0; i < N; i++) {
        const band = i / (N - 1);                               // 0 = bass … 1 = treble
        const centre = 1 - Math.abs(band - .4) * 1.1;          // mids sit a bit higher
        const target = !playing ? .1 : Math.min(1, (.1 + centre * .22 + frame.kick * (1 - band * .7) * .75 + Math.random() * Math.random() * (.35 + band * .4)) * vol);
        lv[i] += (target - lv[i]) * (target > lv[i] ? .65 : .3); // quick up, slower fall
        bars[i].style.transform = `scaleY(${lv[i].toFixed(3)})`;
      }
    }
    requestAnimationFrame(frame);
  })();
  ["pointermove", "pointerdown", "keydown", "wheel", "touchstart"].forEach((ev) => addEventListener(ev, wake, { passive: true }));
  // (no auto-shrinking of the focus page: the timer always stays the size you picked)
  // focus page: pin its top so it sits centred while the extra buttons are hidden, and only grows downwards when they show
  // Only the Gauge (ring) and Dot matrix styles may get smaller, just enough to fit above the music bar. Every other style keeps its size.
  (function sessWrap() {
    const d = $("#sessionDots"), i = $("#sessionInfo"); if (!d || !i || d.parentElement.classList.contains("sess-wrap")) return;
    const w = document.createElement("div"); w.className = "sess-wrap"; d.before(w); w.append(d, i); d.removeAttribute("title");
    // double-click the "Session 2 of 4" label → the dots come back (pulsing); one more click resets to 0 / N
    let armT = 0;
    const disarm = () => { clearTimeout(armT); w.classList.remove("armed"); };
    w.addEventListener("dblclick", (e) => { e.preventDefault(); w.classList.add("armed"); clearTimeout(armT); armT = setTimeout(disarm, 4000); });
    w.addEventListener("click", (e) => {
      if (e.detail > 1 || !w.classList.contains("armed")) return;
      disarm(); resetSessions();
      setMode("focus");                       // the time goes back to the start too (e.g. 25:00), paused
      try { pushTimer("mode"); } catch {}
    });
  })();
  (function fitRingStyles() {
    const root = document.documentElement.style;
    const fit = () => {
      const B = document.body, st = B.dataset.tstyle;
      if (st !== "gauge" && st !== "dots") { root.removeProperty("--fit-z"); return; }
      if (B.dataset.view !== "focus" || document.hidden) return;
      const ft = $(".fp-timer"), tf = $(".fp-timer .timer-face"), tc = $("#taskCard"); if (!ft || !tf) return;
      const pl = $("#player"), pr = pl && !pl.classList.contains("hidden") && pl.getClientRects().length ? pl.getBoundingClientRect() : null, nav = $(".fp-nav");
      for (let i = 0; i < 6; i++) {
        let lim = innerHeight - 6;
        if (pr && pr.top < innerHeight - 4) lim = Math.min(lim, pr.top);
        if (nav && nav.getClientRects().length) lim = Math.min(lim, nav.getBoundingClientRect().top);
        const r = ft.getBoundingClientRect(), tb = tc && tc.getClientRects().length ? tc.getBoundingClientRect().bottom : r.bottom;
        const topMin = innerWidth <= 720 ? 58 : 64, allow = matchMedia("(hover: hover)").matches ? 46 : 0;
        const over = (tb - r.top) - (lim - 22 - allow - topMin), fz = +root.getPropertyValue("--fit-z") || 1, h = tf.getBoundingClientRect().height;
        if (!h) return;
        if (over > 0) root.setProperty("--fit-z", Math.max(.2, fz * (h - over - 6) / h).toFixed(3));
        else if (fz < 1 && over < -40) { const z = Math.min(1, fz * (h - over - 30) / h); z >= .999 ? root.removeProperty("--fit-z") : root.setProperty("--fit-z", z.toFixed(3)); }
        else return;
      }
    };
    let q = 0; const soon = () => { if (!q) q = requestAnimationFrame(() => { q = 0; fit(); }); };
    addEventListener("resize", soon); setTimeout(fit, 400); setTimeout(fit, 1500); setInterval(fit, 2000);
    new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ["data-view", "data-tstyle"] });
  })();
  (function pinFocus() {
    const fit = () => {
      const v = $(".view-focus"), ft = $(".fp-timer"); if (!v || !ft || document.body.dataset.view !== "focus") return;
      if (ft.matches(":has(.timer-face .time:hover, .timer-face .tv:hover, .timer-controls:hover, .quick-add:hover, .quick-add:focus-within)")) return; // don't move while open
      const r = ft.getBoundingClientRect();
      // the lowest it may sit: its bottom (plus the +min row that can open, ~56px) must stay clear of the music bar
      const pl = $("#player"), pr = pl && !pl.classList.contains("hidden") && pl.getClientRects().length ? pl.getBoundingClientRect() : null;
      const floor = (pr && pr.top < innerHeight - 4 ? pr.top : innerHeight - 90) - 18 - 56;
      const topMin = innerWidth <= 720 ? 58 : 64;
      const want = Math.max(topMin, Math.min((innerHeight - r.height) / 2, floor - r.height));
      // not enough room even at the top: tuck away the small extras (tag, dots) so nothing ever overlaps
      const tight = document.body.classList.contains("fp-tight"), room = floor - topMin;
      const tight2 = document.body.classList.contains("fp-tight2");
      if (!tight && room < r.height) document.body.classList.add("fp-tight");
      else if (tight && !tight2 && room < r.height) document.body.classList.add("fp-tight2");   // only on really short screens
      else if (tight2 && room > r.height + 50) document.body.classList.remove("fp-tight2");
      else if (tight && !tight2 && room > r.height + 80) document.body.classList.remove("fp-tight");
      const cur = parseFloat(v.style.getPropertyValue("--fp-top")) || parseFloat(getComputedStyle(v).marginTop) || 0;
      const next = Math.round(cur + (want - r.top));
      if (Math.abs(next - cur) > 2) v.style.setProperty("--fp-top", next + "px");
    };
    addEventListener("resize", fit); setInterval(fit, 500); setTimeout(fit, 300);
  })();
  $$('.fp-timer').forEach((ft) => { ft.style.scale = ''; });
  // glass tooltips instead of the browser's own grey labels. Every title="" on the page is turned into a glass tip
  // (also ones the app adds or changes later), so the browser never shows its own label anywhere.
  (function glassTips() {
    const tip = document.createElement("div");   // never added to the page: no pop-up labels at all
    const strip = (e) => {
      const t = e.getAttribute("title"); e.removeAttribute("title"); if (!t) return;
      if (!e.hasAttribute("aria-label") && !e.textContent.trim()) e.setAttribute("aria-label", t);
      if (e.hasAttribute("data-tip")) return;          // it already has its own tooltip: just one
      e.dataset.gtip = t; if (e === el && tip.classList.contains("on")) tip.textContent = t;
    };
    const sweep = (root) => { if (root.nodeType !== 1) return; if (root.hasAttribute("title")) strip(root); root.querySelectorAll("[title]").forEach(strip); root.querySelectorAll("svg title").forEach((x) => x.remove()); };
    let el = null, t = 0;
    const hide = () => { clearTimeout(t); tip.classList.remove("on"); el = null; };
    new MutationObserver((ms) => ms.forEach((m) => { if (m.type === "attributes") { if (m.target.hasAttribute("title")) strip(m.target); } else m.addedNodes.forEach(sweep); }))
      .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["title"] });
    sweep(document.body);
    if (true) return;   // labels switched off on purpose (the browser's own grey ones stay off too)
    document.addEventListener("pointerover", (e) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      const target = e.target.closest?.("[data-gtip]"); if (!target || target === el) return;
      hide(); el = target;
      t = setTimeout(() => {
        if (!el || !el.isConnected || !el.dataset.gtip) return;
        tip.textContent = el.dataset.gtip; tip.classList.add("on");
        const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
        let x = Math.max(8, Math.min(innerWidth - tw - 8, r.left + r.width / 2 - tw / 2)), y = r.top - th - 8;
        if (y < 8) y = r.bottom + 8;
        tip.style.left = x + "px"; tip.style.top = y + "px";
      }, 420);
    }, true);
    document.addEventListener("pointerout", (e) => { if (el && (!e.relatedTarget || !el.contains(e.relatedTarget))) hide(); }, true);
    addEventListener("pointerdown", hide, true); addEventListener("scroll", hide, true); addEventListener("blur", hide);
  })();
  // dropdowns: our own glass menu instead of the browser's plain list. The real <select> stays (hidden) so everything else keeps working.
  (function fancySelects() {
    let open = null;
    const close = () => { if (!open) return; open.menu.remove(); open.btn.classList.remove("open"); open.btn.setAttribute("aria-expanded", "false"); open = null; };
    const label = (sel) => sel.selectedOptions[0]?.textContent || "";
    function enhance(sel) {
      if (sel.dataset.fancy || sel.multiple) return;
      sel.dataset.fancy = "1";
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "fsel"; btn.setAttribute("aria-haspopup", "listbox"); btn.setAttribute("aria-expanded", "false");
      btn.innerHTML = `<span class="fsel-v"></span><svg class="fsel-ch" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5"/></svg>`;
      const sync = () => { const v = label(sel); if (btn.firstChild.textContent !== v) btn.firstChild.textContent = v; btn.disabled = sel.disabled; };
      sync(); sel.after(btn); sel.classList.add("fsel-native"); sel.tabIndex = -1;
      sel.addEventListener("change", sync); sel._fselSync = sync;
      btn.addEventListener("click", (e) => {
        e.preventDefault(); e.stopPropagation();
        if (open?.btn === btn) { close(); return; }
        close();
        const menu = document.createElement("div");
        menu.className = "fsel-menu glass"; menu.setAttribute("role", "listbox");
        menu.innerHTML = [...sel.options].map((o, i) => `<button type="button" role="option" data-i="${i}" class="${o.selected ? "on" : ""}" ${o.disabled ? "disabled" : ""}><span>${escapeHtml(o.textContent)}</span>${o.selected ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5"/></svg>' : ""}</button>`).join("");
        document.body.appendChild(menu);
        const r = btn.getBoundingClientRect(), mh = Math.min(menu.scrollHeight, 320), below = innerHeight - r.bottom - 12;
        menu.style.minWidth = r.width + "px"; menu.style.left = Math.min(r.left, innerWidth - Math.max(r.width, menu.offsetWidth) - 8) + "px";
        if (below >= mh || below > r.top) { menu.style.top = r.bottom + 6 + "px"; menu.style.maxHeight = Math.max(160, below) + "px"; menu.dataset.dir = "down"; }
        else { menu.style.bottom = innerHeight - r.top + 6 + "px"; menu.style.maxHeight = r.top - 12 + "px"; menu.dataset.dir = "up"; }
        menu.addEventListener("click", (ev) => {
          const o = ev.target.closest("button[data-i]"); if (!o) return;
          sel.selectedIndex = +o.dataset.i; sel.dispatchEvent(new Event("input", { bubbles: true })); sel.dispatchEvent(new Event("change", { bubbles: true }));
          sync(); close(); btn.focus();
        });
        btn.classList.add("open"); btn.setAttribute("aria-expanded", "true");
        open = { btn, menu };
        menu.querySelector(".on")?.scrollIntoView({ block: "nearest" });
      });
    }
    const scan = () => $$(".panel select:not([data-fancy]), .slide-bar select:not([data-fancy])").forEach(enhance);
    let scanQueued = false; const queueScan = () => { if (scanQueued) return; scanQueued = true; requestAnimationFrame(() => { scanQueued = false; scan(); }); };
    document.addEventListener("click", (e) => { if (open && !open.menu.contains(e.target)) close(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    addEventListener("resize", close);
    document.addEventListener("scroll", (e) => { if (open && !open.menu.contains(e.target)) close(); }, true);
    $$(".panel").forEach((p) => new MutationObserver(queueScan).observe(p, { childList: true, subtree: true }));
    setInterval(() => { if (document.querySelector(".panel.open")) $$("select[data-fancy]").forEach((s) => s._fselSync?.()); }, 700);
    scan();
  })();
  // sliders: colour the part left of the knob
  function paintRanges() { $$('input[type="range"]').forEach((r) => { const mn = +r.min || 0, mx = r.max === "" ? 100 : +r.max; r.style.setProperty("--p", (((+r.value - mn) / ((mx - mn) || 1)) * 100).toFixed(1) + "%"); }); }
  document.addEventListener("input", (e) => { if (e.target.type === "range") paintRanges(); });
  document.addEventListener("click", () => setTimeout(paintRanges, 60));
  paintRanges(); setTimeout(paintRanges, 800); setInterval(() => { if (document.querySelector(".panel.open")) paintRanges(); }, 1500);
  // iPhone/iPad only show "pressed" button styles when the page listens for touches
  document.addEventListener("touchstart", () => {}, { passive: true });
  // iPad/iPhone: stop the whole page from being dragged around; anything that really scrolls (panels, lists, chat) still does
  document.addEventListener("touchmove", (e) => {
    if (e.touches.length > 1) return;                                  // pinch-zoom is the user's choice
    for (let el = e.target; el && el !== document.body; el = el.parentElement) {
      if (el.matches?.("input[type=range], textarea, iframe, [data-scroll], .yt-iframe")) return;
      const cs = getComputedStyle(el);
      const canY = /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
      const canX = /(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
      if (canY || canX) return;
    }
    if (e.cancelable) e.preventDefault();
  }, { passive: false });
  // if the mouse is over an embedded frame (YouTube, an app window…) the page never hears it move:
  // treat the page losing focus or the pointer leaving it as "awake", so buttons never get stuck hidden
  // …but the mouse leaving the whole window (e.g. onto your laptop screen while focuspace is on the TV),
  // or you switching to another app, goes calm right away (after ~1 s) instead of waiting for a still mouse
  const calmSoon = () => {
    clearTimeout(calmT);
    calmT = setTimeout(() => {
      const busy = document.querySelector(".panel.open, .brand-menu:not(.hidden), .tp-menu:not(.hidden), .pb-vol.open");
      const v = document.body.dataset.view;
      const ok = v === "focus" ? timer.running : (v === "home" || v === "ambient");   // focus: only while the timer runs · Home & Ambient: whenever the mouse is still   // calm focus: only in focus mode, only while the timer runs
      if (settings.calm && ok && !busy && !overFrame && !document.body.classList.contains("app-open") && !document.body.classList.contains("calm-idle") && !inOwnAppWindow()) calmEnter();
    }, 1000);
  };
  addEventListener("blur", () => {
    setTimeout(() => {
      if (document.activeElement?.tagName === "IFRAME" || inOwnAppWindow()) { if (document.body.classList.contains("calm-idle")) calmExit(); clearTimeout(calmT); }   // clicked into a video / app frame, or the Apple Music / Spotify window
      else calmSoon();                                                                                                                       // switched to another app or screen
    }, 0);
  });
  document.addEventListener("mouseout", (e) => {
    if (e.relatedTarget && e.relatedTarget.tagName === "IFRAME") { overFrame = true; if (document.body.classList.contains("calm-idle")) calmExit(); clearTimeout(calmT); return; }
    if (!e.relatedTarget) {
      const out = e.clientX <= 0 || e.clientY <= 0 || e.clientX >= innerWidth - 1 || e.clientY >= innerHeight - 1;
      if (out) setTimeout(() => { if (!Object.values(popupWins).some((w) => w && !w.closed)) calmSoon(); }, 150); else { if (document.body.classList.contains("calm-idle")) calmExit(); clearTimeout(calmT); }
    }
  });
  new MutationObserver(() => { if (document.body.classList.contains("calm-idle")) calmExit(); wake(); })
    .observe(document.body, { attributes: true, attributeFilter: ["data-view"] });
  wake();
  // (the drifting ambient clock was removed)
  const startDrift = () => {};
  lookReady = true;
  // run after the whole script has set up (the accent colours are defined further down)
  queueMicrotask(() => { try { applyNight(); if (!document.body.classList.contains("night")) updateSceneColors(); startDrift(); } catch (err) { console.warn(err); } });

  // accent colour for selected buttons
  const accents = {
    white:  ["#ffffff", "#111111", "rgba(255,255,255,.35)"],
    violet: ["#8b5cf6", "#ffffff", "rgba(139,92,246,.55)"],
    blue:   ["#0a84ff", "#ffffff", "rgba(10,132,255,.5)"],
    mint:   ["#30d158", "#06240f", "rgba(48,209,88,.45)"],
    amber:  ["#ffb340", "#2a1600", "rgba(255,179,64,.5)"],
    rose:   ["#ff375f", "#ffffff", "rgba(255,55,95,.5)"],
  };
  function applyAccent(force) {
    if (!force && (settings.sceneColors || document.body.classList.contains("night"))) { $$("#swatches button").forEach((b) => b.classList.toggle("active", b.dataset.accent === settings.accent)); updateSceneColors(); return; }
    const [ui, on, glow] = accents[settings.accent] || accents.white;
    const r = document.documentElement.style;
    r.setProperty("--ui", ui); r.setProperty("--on-ui", on); r.setProperty("--ui-glow", glow);
    $$("#swatches button").forEach((b) => b.classList.toggle("active", b.dataset.accent === settings.accent));
  }
  $("#swatches").innerHTML = Object.entries(accents).map(([k, [c]]) => `<button data-accent="${k}" style="--c:${c}" title="${k}" aria-label="${k}"></button>`).join("");
  $("#swatches").addEventListener("click", (e) => {
    const k = e.target.dataset.accent; if (!k) return;
    settings.accent = k; saveSettings(); applyAccent();
  });
  applyAccent();

  bind("#nameInput", "name");
  bind("#setInterval", "interval", "num");
  document.querySelectorAll("[data-iv]").forEach((b) => b.addEventListener("click", () => {
    const el = $("#setInterval"); el.value = Math.max(1, Math.min(12, (parseInt(el.value) || 4) + +b.dataset.iv));
    el.dispatchEvent(new Event("change"));
  }));
  bind("#set24h", "h24", "check");
  bind("#setQuote", "showQuote", "check");
  bind("#setSceneColors", "sceneColors", "check");
  bind("#setCalm", "calm", "check");
  bind("#setCalmKeep", "calmKeep");
  // the record: style + how fast it turns (seconds per turn)
  function applyRecord() {
    const cm = $("#calmMusic"); if (cm) cm.dataset.rec = settings.recStyle || "marble";
    const sp = +settings.recSpeed || 14;
    document.documentElement.style.setProperty("--rec-spin", sp + "s");
    const v = $("#recSpeedVal"); if (v) v.textContent = sp <= 7 ? "fast" : sp >= 28 ? "very slow" : sp >= 18 ? "slow" : "normal";
    $$("#recStyles button").forEach((b) => b.classList.toggle("active", b.dataset.r === (settings.recStyle || "marble")));
  }
  bind("#setRecArm", "recArm", "check");
  bind("#setRecPulse", "recPulse", "check");
  function applyRecordExtras() {
    const cm = $("#calmMusic"); if (!cm) return;
    cm.dataset.size = settings.recSize || "medium";
    cm.classList.toggle("with-arm", !!settings.recArm);
    cm.classList.toggle("with-pulse", settings.recPulse !== false);
    $$("#recSize button").forEach((b) => b.classList.toggle("active", b.dataset.s === (settings.recSize || "medium")));
    setTimeout(() => { try { placeThumbs(); } catch {} }, 0);
  }
  $("#recSize")?.addEventListener("click", (e) => { const b = e.target.closest("[data-s]"); if (!b) return; settings.recSize = b.dataset.s; saveSettings(); applyRecordExtras(); });
  applyRecordExtras();
  $("#recStyles")?.addEventListener("click", (e) => { const b = e.target.closest("button[data-r]"); if (!b) return; settings.recStyle = b.dataset.r; saveSettings(); applyRecord(); });
  (() => { const r = $("#recSpeed"); if (!r) return; r.value = 44 - (+settings.recSpeed || 14);  // right = faster
    r.addEventListener("input", () => { settings.recSpeed = 44 - +r.value; applyRecord(); });
    r.addEventListener("change", () => saveSettings()); })();
  applyRecord();
  // shuffle YouTube playlists (also flips it on the song that's playing now)
  (() => {
    const el = $("#ytShuffle"); if (!el) return;
    el.checked = !!settings.ytShuffle;
    el.addEventListener("change", () => {
      settings.ytShuffle = el.checked; saveSettings();
      try { if (ytPlayer?.getPlaylist?.()?.length > 1) { ytPlayer.setShuffle(el.checked); if (el.checked) ytPlayer.nextVideo?.(); } } catch {}
      try { if (barSrc === "ytw" && ytw?.app && ytw.app !== "youtube") ytwCmd("shuffle", el.checked); } catch {}   // Apple Music / Spotify / YT Music window
      toast(el.checked ? "Shuffle on" : "Shuffle off");
    });
  })();
  // ===== lyrics in Ambient (Apple Music style): time-synced lines from LRCLIB (lrclib.net, free & open) =====
  (function lyricsView() {
    const box = $("#lyrics"), sc = $("#lyScroll"), btn = $("#lyricsBtn"); if (!box || !sc) return;
    document.body.appendChild(box);   // sized against the whole screen, not the Ambient layout
    const cache = new Map();
    let curKey = "", lines = [], synced = false, active = -1, raf = 0;
    const clean = (t) => (t || "").replace(/\s*[\(\[][^\)\]]*(official|video|audio|lyrics?|visuali[sz]er|music video|mv|hd|4k|remaster(ed)?|live)[^\)\]]*[\)\]]/gi, "")
      .replace(/\s*[\(\[]\s*(feat|ft)\.?[^\)\]]*[\)\]]/gi, "").replace(/\s+(feat|ft)\.?\s.+$/i, "").replace(/\s*\|.*$/, "").replace(/["“”]/g, "").trim();
    const cleanArtist = (a) => (a || "").replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").replace(/\s*(official)?\s*$/i, "").trim();
    function guess(np) {
      let title = clean(np.title), artist = cleanArtist(np.artist);
      const m = title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
      let fromTitle = false;
      if (m) { artist = m[1].trim(); title = m[2].trim(); fromTitle = true; }
      return { title, artist, fromTitle };
    }
    // LRC → lines; "enhanced" LRC word times (<mm:ss.xx>) are kept for the word-by-word shine
    const parse = (lrc) => lrc.split(/\r?\n/).flatMap((ln) => {
      const tags = [...ln.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
      const body = ln.replace(/\[[^\]]*\]/g, "");
      const words = []; let text = "";
      body.split(/(<\d+:\d+(?:\.\d+)?>)/).forEach((part) => {
        const m = part.match(/^<(\d+):(\d+(?:\.\d+)?)>$/);
        if (m) words.push({ t: +m[1] * 60 + +m[2], c: text.replace(/^\s+/, "").length }); else text += part;
      });
      text = text.replace(/\s+/g, " ").trim();
      return tags.map((g) => ({ t: +g[1] * 60 + +g[2], text, words: words.length > 1 ? words : null }));
    }).sort((a, b) => a.t - b.t);
    // NetEase "yrc": [lineStart,lineDur](wordStart,wordDur,0)word… — every word has its own start AND end (so the shine pauses when the singer does)
    const parseYrc = (yrc) => yrc.split(/\r?\n/).map((ln) => {
      const m = ln.match(/^\[(\d+),(\d+)\](.*)$/); if (!m) return null;
      const ww = []; let text = "";
      for (const w of m[3].matchAll(/\((\d+),(\d+),\d+\)([^(]*)/g)) {
        if (!w[3]) continue;
        const a = text.length; text += w[3];
        ww.push({ t: +w[1] / 1000, e: (+w[1] + +w[2]) / 1000, a, b: text.length, s: w[3] });
      }
      if (!ww.length) return null;
      return { t: +m[1] / 1000, e: (+m[1] + +m[2]) / 1000, text: text.trim(), ww };
    }).filter(Boolean).sort((a, b) => a.t - b.t);
    const helperNew = () => { const v = (document.documentElement.dataset.focuspaceExtVersion || "0").split(".").map(Number); return v[0] > 1 || (v[0] === 1 && (v[1] || 0) >= 16); };
    let reqN = 0;
    const askHelper = (title, artist, dur) => new Promise((res) => {
      if (!helperNew()) return res(null);
      const id = "ly" + (++reqN), done = (r) => { removeEventListener("message", on); clearTimeout(to); res(r); };
      const on = (e) => { if (e.source === window && e.data?.type === "focuspace-lyrics-res" && e.data.id === id) done(e.data); };
      const to = setTimeout(() => done(null), 7000);
      addEventListener("message", on);
      postMessage({ type: "focuspace-lyrics-req", id, title, artist, dur }, location.origin);
    });
    async function find(np) {
      const { title, artist, fromTitle } = guess(np);
      const k = (artist + "|" + title).toLowerCase(); if (cache.has(k)) return cache.get(k);
      const saved = (store.get("lyCache", {}) || {})[k]; if (saved) { cache.set(k, saved); return saved; }   // played before: instant
      if (inflight.has(k)) return inflight.get(k);
      const job = findFresh(np, title, artist, fromTitle, k); inflight.set(k, job);
      try { return await job; } finally { inflight.delete(k); }
    }
    const inflight = new Map();
    const saveLy = (k, res) => { try { const c = store.get("lyCache", {}) || {}; c[k] = res; const ks = Object.keys(c); if (ks.length > 40) delete c[ks[0]]; store.set("lyCache", c); } catch {} };
    async function findFresh(np, title, artist, fromTitle, k) {
      const t0 = performance.now();
      const api = "https://lrclib.net/api/";
      const tries = [
        `${api}get?${new URLSearchParams({ track_name: title, artist_name: artist, ...(np.dur ? { duration: Math.round(np.dur) } : {}) })}`,
        `${api}search?${new URLSearchParams({ track_name: title, artist_name: artist })}`,
        `${api}search?${new URLSearchParams({ q: `${artist} ${title}`.trim() })}`,
      ];
      const word = askHelper(title, artist, np.dur ? Math.round(np.dur) : 0);
      // gather every version the lyrics site has, then keep the one whose length matches what's playing
      const all = [];   // all three lookups at the same time (not one after another)
      const got = await Promise.all(tries.map((u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
      got.forEach((j) => { if (j) (Array.isArray(j) ? j : [j]).forEach((x) => { if (x && (x.syncedLyrics || x.plainLyrics) && !all.some((y) => y.id && y.id === x.id)) all.push(x); }); });
      // The lyrics site is filled in by users: the same lyrics get posted many times, often with a wrong song length.
      // So group identical lyrics and take the length most copies agree on — that's the real song.
      // 1) right singer: many songs share a title (there are 10+ different "Patient Zero"s), so the artist has to match
      const nz = (x) => (x || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, "");
      const na = nz(artist), tok = (x) => (x || "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
      const artistOk = (x) => { const xa = nz(x.artistName); if (!na || !xa) return true; if (xa.includes(na) || na.includes(xa)) return true; const A = tok(artist); return tok(x.artistName).some((w) => A.includes(w)); };
      let pool = all.filter(artistOk);
      if (!pool.length && !fromTitle) pool = all;   // the artist was only the channel's name (could be a label) → allow others
      // 2) the same lyrics are posted many times by different people, with slightly different timings and often a wrong length.
      //    Group copies of the same words, take the length most copies agree on, and the timing closest to what most copies say.
      const textOf = (x) => x.syncedLyrics.replace(/\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 3000);
      const times = (x) => [...x.syncedLyrics.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)].slice(0, 40).map((m) => +m[1] * 60 + +m[2]);
      const groups = new Map();
      pool.filter((x) => x.syncedLyrics).forEach((x) => { const k = textOf(x); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); });
      const cand = [...groups.values()].map((g) => {
        const votes = {}; g.forEach((x) => { const d = Math.round(x.duration || 0); if (d > 20) { votes[d] = (votes[d] || 0) + 1; votes[d - 1] = (votes[d - 1] || 0) + 0.4; votes[d + 1] = (votes[d + 1] || 0) + 0.4; } });
        const dur = +Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] || 0;
        // the timing most copies agree on: per line, the middle value; then the copy closest to it
        const T = g.map(times), L = Math.min(...T.map((t) => t.length));
        const med = Array.from({ length: L }, (_, i) => { const v = T.map((t) => t[i]).sort((a, b) => a - b); return v[v.length >> 1]; });
        let bestI = 0, bestD = Infinity; T.forEach((t, j) => { let d = 0; for (let i = 0; i < L; i++) d += Math.abs(t[i] - med[i]); if (d < bestD) { bestD = d; bestI = j; } });
        return { ...g[bestI], dur, n: g.length };
      });
      const gap = (x) => (np.dur && x.dur ? Math.abs(x.dur - np.dur) : 999);
      // the lyrics posted most win (that's the real song); if two are close, the one whose length fits better
      cand.sort((a, b) => (Math.abs(a.n - b.n) > 1 ? b.n - a.n : gap(a) - gap(b)));
      let res = cand[0] || all.find((x) => x.plainLyrics) || null;
      if (res && res.dur == null) res = { ...res, dur: res.duration || 0 };
      // the helper's word-timed lyrics: wait at most ~1.5 s in total; if they come later, they replace the lines quietly
      const late = (w) => { if (w?.yrc && /\(\d+,\d+,\d+\)/.test(w.yrc)) { const up = { ...(res || {}), yrc: w.yrc, dur: w.dur || res?.dur || 0 }; cache.set(k, up); saveLy(k, up); onLateLyrics(k, up); } };
      try {
        const w = await Promise.race([word, new Promise((r) => setTimeout(() => r("slow"), Math.max(120, 1500 - (performance.now() - t0))))]);
        if (w === "slow") { word.then(late, () => {}); throw 0; }
        // word-timed lyrics win, unless they're clearly another version and the lyrics site has a matching one
        const wGap = np.dur && w?.dur ? Math.abs(w.dur - np.dur) : 999;
        if (w?.yrc && /\(\d+,\d+,\d+\)/.test(w.yrc) && !(wGap > 3 && res?.syncedLyrics && gap(res) < 1.5 && res.n > 1)) res = { ...(res || {}), yrc: w.yrc, dur: w.dur || res?.dur || 0 };
        else if (!res?.syncedLyrics && w?.lrc) res = { ...(res || {}), syncedLyrics: w.lrc, dur: w.dur || 0 };
      } catch {}
      cache.set(k, res); if (res) saveLy(k, res); return res;
    }
    // every language: right-to-left scripts read and light up from the right; scripts whose letters join or combine
    // (Arabic, Persian, Urdu, Hindi, Thai…) keep each word whole so the letters stay connected; others pop letter by letter
    const RTL_RE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/g, LTR_RE = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/g;
    const JOIN_RE = /[\u0600-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u0900-\u0DFF\u0E00-\u0FFF\u1000-\u109F\u1780-\u18AF\u1B00-\u1B7F\uA980-\uA9DF]/;
    const isRtl = (t) => (t.match(RTL_RE) || []).length > (t.match(LTR_RE) || []).length;
    const seg = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
    // a smooth song clock: players only report the time a few times a second, so in between we count forward
    // ourselves and gently follow each new report; real jumps (seeking) are taken at once
    let clk = { base: 0, at: 0, raw: null, key: "" };
    function smooth(np) {
      const now = performance.now(), raw = np.t;
      const pred = clk.base + (np.playing ? (now - clk.at) / 1000 : 0);
      if (clk.key !== np.key || clk.raw == null || Math.abs(raw - pred) > 0.6 || !np.playing) { clk = { base: raw, at: now, raw, key: np.key }; return raw; }
      if (raw !== clk.raw) { clk.raw = raw; clk.base = pred + (raw - pred) * 0.35; clk.at = now; return clk.base; }
      return pred;
    }
    const letters = (w) => escapeHtml(w);   // whole words: letters keep their natural spacing and sit on one straight line
    // each language keeps its own direction: a line takes the direction of its first letter (like you'd type it),
    // and every stretch of Arabic / English / … inside it reads in its own direction
    const RTL1 = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
    const wordDir = (t) => RTL1.test(t) ? "rtl" : /\p{L}/u.test(t) ? "ltr" : "";
    const firstDir = (t) => { for (const ch of t) { if (RTL1.test(ch)) return "rtl"; if (/\p{L}/u.test(ch)) return "ltr"; } return "ltr"; };
    function lineHtml(i, text, toks, extra = "") {   // toks: [{ html, sp }] in the order they're sung
      const dir = firstDir(text), runs = [];
      toks.forEach((tk) => {
        const d = wordDir(tk.text) || (runs.length ? runs[runs.length - 1].d : dir);
        if (!runs.length || runs[runs.length - 1].d !== d) runs.push({ d, items: [] });
        runs[runs.length - 1].items.push(tk);
      });
      const body = runs.map((r) => {
        const last = r.items[r.items.length - 1];
        return `<span class="ly-run" dir="${r.d}">${r.items.map((tk) => tk.html + (tk.sp && tk !== last ? " " : "")).join("")}</span>${last.sp ? " " : ""}`;
      }).join("");
      return `<p class="ly-line" data-i="${i}" dir="${dir}"${JOIN_RE.test(text) ? ' data-cx="1"' : ""}>${body}${extra}</p>`;
    }
    function render(msg) {
      active = -2;   // forces the first placement: a new song starts with its first line in place, not wherever the last song was
      if (msg === "loading") {   // a little equalizer while the lyrics are found
        sc.innerHTML = `<div class="ly-loading"><span class="ly-eq"><i></i><i></i><i></i><i></i><i></i></span><span>Finding lyrics</span></div>`; sc.style.transform = ""; return;
      }
      if (msg) { sc.innerHTML = `<p class="ly-msg">${escapeHtml(msg)}</p>`; sc.style.transform = ""; return; }
      sc.innerHTML = lines.map((l, i) => {
        if (!l.text) return `<p class="ly-line ly-gap" data-i="${i}">♪</p>`;
        // background vocals — the parts in ( ) — go in small type under the line, sung at the same time
        const bg = [...l.text.matchAll(/[(（]([^)）]*)[)）]/g)].map((m) => m[1].trim()).filter(Boolean);
        const main = l.text.replace(/\s*[(（][^)）]*[)）]\s*/g, " ").replace(/\s+/g, " ").trim();
        const bgHtml = bg.length ? `<span class="ly-bg" dir="auto">${escapeHtml(bg.join("  ·  "))}</span>` : "";
        if (!main) return `<p class="ly-line ly-only-bg" data-i="${i}">${bgHtml}</p>`;   // a line that is only background vocals
        let c = 0;
        const parts = main.split(" ");
        return lineHtml(i, main, parts.map((x, k) => { const a = c; c += x.length + 1; return { text: x, sp: k < parts.length - 1, html: `<span class="ly-w" data-a="${a}" data-b="${a + x.length}">${letters(x)}</span>` }; }), bgHtml);
      }).join("");
      sc.classList.toggle("unsynced", !synced);
      sc.querySelectorAll(".ly-line").forEach((ln) => { ln.style.translate = "0 0"; });
      // mostly Arabic / Hebrew / Persian… → the ♪ breaks and bracket-only lines sit on the right too
      const rtlN = sc.querySelectorAll('.ly-line[dir="rtl"]').length, ltrN = sc.querySelectorAll('.ly-line[dir="ltr"]').length;
      box.classList.toggle("rtl", rtlN > ltrN);
      sc.style.transform = "";
    }
    let curFindKey = "", curNp = null;
    function onLateLyrics(k, r) { if (k === curFindKey && curNp && curNp.key === curKey) applyLyrics(curNp, r); }
    async function load(np) {
      curKey = np.key; lines = []; render("loading");
      const g = guess(np); curFindKey = (g.artist + "|" + g.title).toLowerCase(); curNp = np;
      const key = np.key, r = await find(np); if (key !== curKey) return;
      applyLyrics(np, r);
    }
    function applyLyrics(np, r) {
      // automatic timing: a music video longer than the song usually starts with an intro, so the words come later by that much
      autoOff = 0;
      const extra = np.dur && r?.dur ? np.dur - r.dur : 0;
      if (extra > 2.5 && extra < 75) autoOff = Math.round(extra * 4) / 4;   // first guess; the voice check below corrects it while the song plays
      document.body.classList.toggle("ly-synced", !!(r?.yrc || r?.syncedLyrics)); showSync();
      singAt = null;
      if (r?.yrc) { lines = parseYrc(r.yrc); synced = true; render(); }
      else if (r?.syncedLyrics) { lines = parse(r.syncedLyrics); synced = true; render(); }
      else if (r?.plainLyrics) { lines = r.plainLyrics.split(/\r?\n/).map((text) => ({ t: 0, text: text.trim() })); synced = false; render(); }
      else render("No lyrics found for this song");
    }
    let warmKey = "";
    setInterval(() => { const np = window.FS_nowPlaying?.(); if (np && np.title && np.key !== warmKey) { warmKey = np.key; find(np).catch(() => {}); } }, 1500);
    function follow() {
      raf = 0;
      if (!on() ) return;
      const np = window.FS_nowPlaying?.();
      if (!np) { if (curKey || sc.innerHTML) { curKey = ""; lines = []; sc.innerHTML = ""; } }
      else if (np.key !== curKey) load(np);
      else if (synced && lines.length && np.t != null) {
        const t = smooth(np) + 0.06 - syncOff();   // a hair early, like Apple Music; minus your own nudge for this song
        let i = -1; for (let k = 0; k < lines.length; k++) { if (lines[k].t <= t) i = k; else break; }
        if (i !== active) {
          runId++;
          active = i;
          sc.querySelectorAll(".ly-line").forEach((el, k) => { el.classList.toggle("on", k === i); el.classList.toggle("past", k < i); el.style.setProperty("--d", Math.min(4, Math.abs(k - i))); });
          const el = sc.querySelector(`.ly-line[data-i="${Math.max(0, i)}"]`);
          if (el) {   // Apple Music style: every line glides up on its own, the ones further down a beat later (a soft cascade)
            const y = Math.round(box.clientHeight * 0.36 - el.offsetTop), ai = Math.max(0, i);
            sc.style.transform = "";
            sc.querySelectorAll(".ly-line").forEach((ln, k) => { ln.style.setProperty("--dl", Math.max(0, Math.min(4, k - ai)) * 22 + "ms"); ln.style.translate = `0 ${y}px`; });
          }
        }
        // (simpler mode: the whole line lights up; no word-by-word sweep)
      }
      raf = requestAnimationFrame(follow);
    }
    // Apple-Music-style: the words of the current line light up as they're sung.
    // With word times in the lyrics it follows them exactly; otherwise it spreads the line over the time it's sung.
    function shine(i, t) {
      const L = lines[i], el = i >= 0 && sc.querySelector(`.ly-line[data-i="${i}"]`); if (!L || !el || !L.text) return;
      // Apple Music style: the word rises evenly as it's sung (and stays up); its letters swell in a soft wave as the glow passes,
      // more on long held notes (len = how long the word is sung, in seconds)
      // Apple Music style: the glow sweeps through each word as it's sung, and the whole word lifts a touch (all words by the same amount)
      const setW = (w, f) => {
        if (w._f === f) return; w._f = f;
        w.style.setProperty("--w", (f * 100).toFixed(1) + "%");
      };
      if (L.ww) {   // exact: each word lights up over its own sung time, and waits during pauses
        el.querySelectorAll(".ly-w").forEach((w) => { const W = L.ww[+w.dataset.k]; if (!W) return; setW(w, Math.min(1, Math.max(0, (t - W.t) / Math.max(0.05, W.e - W.t)))); });
        return;
      }
      const len = L.text.length; let c;
      if (L.words) {
        const W = L.words; let k = -1; for (let j = 0; j < W.length; j++) { if (W[j].t <= t) k = j; else break; }
        if (k < 0) c = 0;
        else { const a = W[k], b = W[k + 1] || { t: (lines[i + 1]?.t ?? a.t + 1), c: len }; c = a.c + (b.c - a.c) * Math.min(1, Math.max(0, (t - a.t) / Math.max(0.05, b.t - a.t))); }
      } else {
        // only line times known: the glow moves through the line ONLY while a voice is actually heard (helper's voice check),
        // and waits whenever the singer pauses. Without the voice check it falls back to an even pace.
        const gap = (lines[i + 1]?.t ?? L.t + 6) - L.t;
        const dur = Math.max(0.6, Math.min(gap * 0.92, len * 0.075 + 0.45));
        if (voxLive(t)) {
          if (L._key !== curKey || L._p == null || t < L.t - 0.05 || L._run !== runId) { L._key = curKey; L._p = 0; L._lt = t; L._run = runId; }
          const dt = Math.max(0, Math.min(0.12, t - L._lt)); L._lt = t;
          if (voiceNow()) L._p += dt / dur;
          L._p = Math.max(L._p, (t - L.t - 0.7) / dur);   // safety: never more than 0.7 s behind an even pace (so a line can't stay stuck)
          if (lines[i + 1] && t > lines[i + 1].t - 0.08) L._p = 1;   // the next line is starting: this one is done
          c = len * Math.min(1, L._p);
        } else c = len * Math.min(1, Math.max(0, (t - L.t) / dur));
      }
      el.querySelectorAll(".ly-w").forEach((w) => { const a = +w.dataset.a, b = +w.dataset.b; setW(w, Math.min(1, Math.max(0, (c - a) / Math.max(1, b - a)))); });
    }
    // timing nudge, remembered per song (some videos have an intro, so their lyrics run early)
    const syncBox = $("#lySync"); if (syncBox) document.body.appendChild(syncBox);
    const syncMap = () => store.get("lySync", {}) || {};
    let autoOff = 0;
    const syncOff = () => autoOff;   // fully automatic (old manual nudges are ignored)
    window.FS_lyDebug = () => ({ autoOff, voxStats, active, n: vox.length });
    let runId = 0;   // bumps when the current line changes, so a line that comes back starts its glow fresh
    // is the helper's voice check running for this song right now?
    const voxLive = (t) => { if (!voxStats || voxKey !== curKey || !vox.length) return false; const last = vox[vox.length - 1][0]; return Math.abs(t + syncOff() - last) < 1.2; };
    // is someone singing right now? (the newest few measurements, ~0.3 s)
    const voiceNow = () => {
      let n = 0, sum = 0;
      for (let k = vox.length - 1; k >= 0 && n < 3; k--, n++) { const x = vox[k]; sum += ((x[2] < voxStats.floor ? voxStats.minV : x[1]) - voxStats.mu) / voxStats.sd; }
      return n && sum / n > 0.25;
    };
    // the voice check's yardstick (average and spread for this song), refreshed every 2 s from what's been heard so far
    setInterval(() => {
      if (voxKey !== curKey || vox.length < 40) return;
      const S = vox.slice(-1500), loud = S.map((x) => x[2]).sort((a, b) => a - b), p10 = loud[Math.floor(loud.length * 0.1)], p90 = loud[Math.floor(loud.length * 0.9)];
      const floor = p90 - p10 > 10 ? p10 + 4 : -Infinity, minV = S.reduce((a, x) => Math.min(a, x[1]), Infinity);
      const V = S.map((x) => (x[2] < floor ? minV : x[1])), mu = V.reduce((a, b) => a + b, 0) / V.length;
      voxStats = { mu, sd: Math.sqrt(V.reduce((a, b) => a + (b - mu) ** 2, 0) / V.length) || 1, floor, minV };
    }, 2000);
    // ---- automatic sync: the helper tells us, moment by moment, how "voice-like" the sound is;
    // we slide the lyrics until the sung parts line up with where the voice is ----
    let vox = [], voxKey = "", singAt = null, lastAlign = 0, alignCand = null, alignLocked = false, voxStats = null, onsets = {};
    addEventListener("message", (e) => {
      if (e.data?.type !== "focuspace-vox" || !Array.isArray(e.data.s)) return;
      if (voxKey !== curKey) { vox = []; voxKey = curKey; alignCand = null; alignLocked = false; voxStats = null; onsets = {}; }
      for (const x of e.data.s) if (Array.isArray(x) && isFinite(x[0]) && isFinite(x[1])) vox.push(x);
      if (vox.length > 4000) vox.splice(0, vox.length - 4000);
    });
    function singingMask() {   // when the lyrics say someone is singing: [start, end] in lyrics time
      const iv = [];
      lines.forEach((l, i) => {
        if (!l.text) return;
        if (l.ww) l.ww.forEach((w) => iv.push([w.t, Math.max(w.e, w.t + 0.12)]));
        else { const nx = lines[i + 1]?.t ?? l.t + 5; iv.push([l.t, l.t + Math.max(0.8, Math.min(nx - l.t - 0.15, l.text.length * 0.075 + 0.5))]); }
      });
      iv.sort((a, b) => a[0] - b[0]);
      const out = []; for (const x of iv) { const p = out[out.length - 1]; if (p && x[0] - p[1] < 0.3) p[1] = Math.max(p[1], x[1]); else out.push([...x]); }
      return out;
    }
    function align() {
      if (!synced || !lines.length || voxKey !== curKey || vox.length < 200) return;
      singAt = singAt || singingMask(); if (!singAt.length) return;
      const S = [...vox].sort((a, b) => a[0] - b[0]);
      // a sample's "voice" score: middle-vs-sides, with near-silence counted as no voice
      const loud = S.map((x) => x[2]).sort((a, b) => a - b), p10 = loud[Math.floor(loud.length * 0.1)], p90 = loud[Math.floor(loud.length * 0.9)];
      const floor = p90 - p10 > 10 ? p10 + 4 : -Infinity;   // only gaps that are really quiet count as "no voice"
      const minV = S.reduce((a, x) => Math.min(a, x[1]), Infinity);
      let V = S.map((x) => (x[2] < floor ? minV : x[1]));
      const mu = V.reduce((a, b) => a + b, 0) / V.length, sd = Math.sqrt(V.reduce((a, b) => a + (b - mu) ** 2, 0) / V.length) || 1;
      V = V.map((v) => (v - mu) / sd);
      const T = S.map((x) => x[0]);
      const score = (o) => {   // correlation between the voice and the lyrics shifted by o seconds (one sweep; both lists are sorted)
        let j = 0, sm = 0, svm = 0; const n = T.length;
        for (let i = 0; i < n; i++) {
          const t = T[i] - o; while (j < singAt.length && singAt[j][1] < t) j++;
          if (j < singAt.length && singAt[j][0] <= t) { sm++; svm += V[i]; }
        }
        const pm = sm / n; if (pm < 0.08 || pm > 0.95) return -1;
        return (svm / n) / Math.sqrt(pm * (1 - pm));   // V has mean 0 and spread 1
      };
      const lo = -15, hi = 90, R = [];
      for (let o = lo; o <= hi; o += 0.1) R.push([Math.round(o * 10) / 10, score(o)]);
      const best = R.reduce((a, b) => (b[1] > a[1] ? b : a));
      const rival = R.filter((x) => Math.abs(x[0] - best[0]) > 1.5).reduce((a, b) => (b[1] > a[1] ? b : a), [0, -1]);
      voxStats = { mu, sd, floor, minV };   // used to spot the voice starting, live
      if (best[1] > 0.22 && best[1] - rival[1] > 0.05) {
        let f = best; for (let o = best[0] - 0.12; o <= best[0] + 0.12; o += 0.02) { const v = score(o); if (v > f[1]) f = [o, v]; }
        const o = Math.round(f[0] * 20) / 20;
        // big moves only when the same answer comes twice in a row (small corrections are left to the fine step below)
        if (alignCand != null && Math.abs(o - alignCand) <= 0.15 && Math.abs(o - autoOff) > 0.6) { autoOff = o; active = -2; showSync(); alignCand = o; return; }
        alignCand = o;
      }
      // fine step: where does the voice actually come in at each line? Lyrics files are often marked a little early or late.
      const lb = (x) => { let a = 0, b = T.length; while (a < b) { const m = (a + b) >> 1; if (T[m] < x) a = m + 1; else b = m; } return a; };
      const sm = (k) => (V[Math.max(0, k - 1)] + V[k] + V[Math.min(V.length - 1, k + 1)]) / 3;
      const deltas = [];
      lines.forEach((l, li) => {
        if (!l.text) return;
        const s0 = (l.ww ? l.ww[0].t : l.t) + autoOff, prev = lines[li - 1];
        if (prev && prev.text && s0 - (prev.t + autoOff) < 1.6) return;   // lines sung back-to-back have no clear start
        const a = lb(s0 - 1.2), b = lb(s0 + 1.4); if (b - a < 15) return;
        let pre = 0, pn = 0; for (let k = a; k < lb(s0 - 0.5); k++) { pre += V[k]; pn++; }
        if (!pn || pre / pn > 0.1) return;   // no quiet moment before the line → can't tell when it starts
        for (let k = a + 1; k < b; k++) if (sm(k) > 0.55 && sm(k - 1) <= 0.55) { deltas.push(T[k] - s0); break; }
      });
      if (deltas.length >= 4) {
        deltas.sort((x, y) => x - y);
        const med = deltas[deltas.length >> 1], mad = deltas.map((d) => Math.abs(d - med)).sort((x, y) => x - y)[deltas.length >> 1];
        if (mad < 0.3 && Math.abs(med) > 0.07) { autoOff = Math.round((autoOff + Math.max(-1.5, Math.min(1.5, med)) * 0.8) * 20) / 20; active = -2; showSync(); }
      }
    }
    setInterval(() => { if (on() && Date.now() - lastAlign > 4000) { lastAlign = Date.now(); try { align(); } catch {} } }, 1000);
    const showSync = () => { const o = syncOff(); const v = $("#lySyncVal"); if (v) v.textContent = (o > 0 ? "+" : o < 0 ? "−" : "") + Math.abs(o).toFixed(2).replace(/0$/, "") + "s"; };
    const nudge = (d) => { if (!curKey) return; const m = syncMap(); m[curKey] = Math.round(((+m[curKey] || 0) + d) * 100) / 100; if (!m[curKey]) delete m[curKey]; store.set("lySync", m); active = -2; showSync(); };
    syncBox?.addEventListener("click", (e) => { const b = e.target.closest("button[data-ls]"); if (b) nudge(+b.dataset.ls); });
    const on = () => settings.lyrics && document.body.dataset.view === "ambient" && !document.hidden;
    function apply() {
      btn?.classList.toggle("on", !!settings.lyrics); btn?.setAttribute("aria-pressed", String(!!settings.lyrics));
      const show = on();
      box.classList.toggle("hidden", !show); document.body.classList.toggle("lyrics-on", show);
      syncBox?.classList.toggle("hidden", !show); showSync();
      if (show && !raf) { curKey = curKey || ""; follow(); }
    }
    btn?.addEventListener("click", () => { settings.lyrics = !settings.lyrics; saveSettings(); apply(); toast(settings.lyrics ? "Lyrics on" : "Lyrics off"); });
    sc.addEventListener("click", (e) => {   // tap a line to jump there (YouTube in focuspace)
      const l = e.target.closest(".ly-line"); if (!l || !synced) return;
      const t = lines[+l.dataset.i]?.t; if (t == null) return;
      try { if (barSrc !== "ytw" && ytPlayer?.seekTo) ytPlayer.seekTo(t + syncOff(), true); } catch {}
    });
    new MutationObserver(apply).observe(document.body, { attributes: true, attributeFilter: ["data-view"] });
    document.addEventListener("visibilitychange", apply);
    apply();
  })();
  // repeat (under Shuffle): YouTube in focuspace loops; Apple Music / Spotify / YT Music windows press their own repeat button
  (() => {
    const el = $("#musicRepeat"); if (!el) return;
    el.checked = !!settings.musicRepeat;
    el.addEventListener("change", () => {
      settings.musicRepeat = el.checked; saveSettings();
      try { ytPlayer?.setLoop?.(el.checked); } catch {}
      try { if (barSrc === "ytw" && ytw?.app) ytwCmd("repeat", el.checked); } catch {}
      toast(el.checked ? "Repeat on" : "Repeat off");
    });
  })();
  // glass: dark / light, how blurry, how tinted (live while dragging)
  function applyGlass() {
    const r = document.documentElement.style, liquid = settings.glassTone === "liquid", light = settings.glassTone === "light" || liquid;
    const blur = +settings.glassBlur, tint = +settings.glassTint / 100;
    r.setProperty("--gb", light ? "255, 255, 255" : "16, 16, 22");
    const t = Math.min(0.92, tint * 1.15);           // 0% = fully clear … 80% = nearly solid
    r.setProperty("--gt", String(light ? t * 0.7 : t));
    r.setProperty("--gsheen", String(Math.min(1, t * 4) * 0.08)); // no shine at 0% tint: blur only blurs
    r.setProperty("--gsat", String(1 + t * 0.6));
    r.setProperty("--gblur", blur + "px");
    r.setProperty("--gedge", light ? ".38" : ".14");
    document.body.classList.toggle("glass-light", light);
    document.body.classList.toggle("glass-liquid", liquid);
    const bv = $("#glassBlurVal"), tv = $("#glassTintVal");
    if (bv) bv.textContent = document.body.classList.contains("no-blur") ? "off (Performance)" : blur ? blur + " px" : "none";
    if (tv) tv.textContent = Math.round(tint * 100) + "%";
    const seg = $("#glassTone");
    if (seg) { $$("button", seg).forEach((b) => b.classList.toggle("active", b.dataset.g === (settings.glassTone || "dark"))); setTimeout(() => placeThumbs?.(), 0); }
  }
  [["#glassBlur", "glassBlur"], ["#glassTint", "glassTint"]].forEach(([id, key]) => {
    const el = $(id); if (!el) return;
    el.value = settings[key];
    el.addEventListener("input", () => { settings[key] = +el.value; applyGlass(); });
    el.addEventListener("change", () => { settings[key] = +el.value; saveSettings(); applyGlass(); });
  });
  $("#glassTone")?.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-g]"); if (!b) return;
    settings.glassTone = b.dataset.g; saveSettings(); applyGlass();
  });
  applyGlass();
  bind("#setCalmMusic", "calmMusic");
  bind("#setCalmLines", "calmLines", "check");
  bind("#setConfetti", "confetti", "check");
  bind("#setNight", "night");
  bind("#setQuoteEvery", "quoteEvery");
  // settings tabs: General · Look · Timer · Focus · Speed — one group at a time instead of one long scroll
  let FS_settingsTab = null;
  (function settingsTabs() {
    const panel = $("#settingsPanel"); if (!panel || $(".set-tabs", panel)) return;
    const map = { "Profile": "general", "Colours": "general", "Glass": "general", "Quotes": "general", "Tags": "general", "More": "general",
      "Clock & focus": "time", "Timer": "time", "Calm focus": "time", "Sign-ins": "signins", "Friends": "friends", "Performance": "speed" };
    $$(".set-sec", panel).forEach((sec) => { const t = $("h4", sec)?.textContent.trim(); sec.dataset.tab = map[t] || "general"; });
    const tabs = [["general", "General"], ["time", "Time & focus"], ["signins", "Sign-ins"], ["friends", "Friends"], ["speed", "Speed"]];
    const bar = document.createElement("div");
    bar.className = "set-tabs seg tabs";
    bar.innerHTML = `<span class="seg-thumb"></span>` + tabs.map(([k, n]) => `<button type="button" data-st="${k}">${n}</button>`).join("");
    $(".panel-head", panel).after(bar);
    const show = (k) => {
      panel.dataset.stab = k; store.set("setTab", k);
      $$("button", bar).forEach((b) => b.classList.toggle("active", b.dataset.st === k));
      panel.scrollTop = 0; $$(".set-sec", panel).forEach((s) => { s.hidden = s.dataset.tab !== k; });
      setTimeout(() => { try { placeThumbs(); } catch {} }, 0);
    };
    bar.addEventListener("click", (e) => { const b = e.target.closest("button[data-st]"); if (b) show(b.dataset.st); });
    const saved = store.get("setTab", "general");
    show(tabs.some(([k]) => k === saved) ? saved : "general");
    FS_settingsTab = show;
  })();
  // sound bar options (only shown when "moving sound bars" is chosen)
  function applyBars() {
    const cm = $("#calmMusic"); if (!cm) return;
    cm.dataset.bw = settings.barWidth || "regular"; cm.dataset.bc = settings.barColor || "cover"; cm.classList.toggle("bar-mirror", !!settings.barMirror);
    cm.style.setProperty("--bar-h", (+settings.barHeight || 26) + "px");
    const hv = $("#barHeightVal"); if (hv) hv.textContent = (+settings.barHeight || 26) + " px";
    [["#barCount", String(settings.barCount || 9)], ["#barWidth", settings.barWidth || "regular"], ["#barColor", settings.barColor || "cover"]].forEach(([id, v]) => {
      const seg = $(id); if (seg) $$("button", seg).forEach((b) => b.classList.toggle("active", b.dataset.v === v)); });
    setTimeout(() => placeThumbs?.(), 0);
  }
  [["#barCount", "barCount", Number], ["#barWidth", "barWidth", String], ["#barColor", "barColor", String]].forEach(([id, key, cast]) => {
    $(id)?.addEventListener("click", (e) => { const b = e.target.closest("button[data-v]"); if (!b) return; settings[key] = cast(b.dataset.v); saveSettings(); applyBars(); });
  });
  const bh = $("#barHeight"); if (bh) { bh.value = settings.barHeight || 26; bh.addEventListener("input", () => { settings.barHeight = +bh.value; saveSettings(); applyBars(); }); }
  const bm = $("#setBarMirror"); if (bm) { bm.checked = !!settings.barMirror; bm.addEventListener("change", () => { settings.barMirror = bm.checked; saveSettings(); applyBars(); }); }
  applyBars();
  bind("#setNotify", "notify", "check");

  // --- per-mode settings (Focus / Short break / Long break each have their own) ---
  let cfgMode = "focus";
  $("#cfgSound").innerHTML = Object.entries(endSounds).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join("");
  function renderModeCfg() {
    $$("#modeTabs button").forEach((b) => b.classList.toggle("active", b.dataset.m === cfgMode));
    placeThumb($("#modeTabs"));
    $("#cfgMin").value = settings[cfgMode];
    $("#cfgSound").value = settings.modeCfg[cfgMode].sound;
    $("#cfgAuto").checked = settings.modeCfg[cfgMode].auto;
    $("#cfgAutoLabel").textContent = `Start ${modeLabels[cfgMode].toLowerCase()} automatically`;
  }
  function setLength(v) {
    v = Math.max(1, Math.min(240, Math.round(v) || defaults[cfgMode]));
    settings[cfgMode] = v; saveSettings(); $("#cfgMin").value = v;
    if (ttype() === "pomodoro" && timer.mode === cfgMode) {
      if (!timer.running && timer.remaining === timer.total) setMode(cfgMode);
      else {   // already started (paused or running): the new length applies right away, the time you've done is kept
        const diff = v * 60 - timer.total;
        timer.total += diff; timer.remaining = Math.max(1, timer.remaining + diff);
        if (timer.running) timer.endAt = Date.now() + timer.remaining * 1000;
        try { saveTimerState?.(); } catch {}
        renderTimer();
      }
      pushTimer("length");
    }
  }
  $("#modeTabs").addEventListener("click", (e) => { const b = e.target.closest("button[data-m]"); if (b) { cfgMode = b.dataset.m; renderModeCfg(); } });
  $("#cfgMin").addEventListener("change", (e) => setLength(+e.target.value));
  $$(".stepper button[data-step]").forEach((b) => b.addEventListener("click", () => setLength(settings[cfgMode] + +b.dataset.step)));
  $("#cfgSound").addEventListener("change", (e) => { settings.modeCfg[cfgMode].sound = e.target.value; saveSettings(); playSound(e.target.value); });
  $("#cfgPreview").addEventListener("click", () => playSound(settings.modeCfg[cfgMode].sound));
  $("#cfgAuto").addEventListener("change", (e) => { settings.modeCfg[cfgMode].auto = e.target.checked; saveSettings(); });
  $("#alarmVol").value = settings.alarmVol;
  $("#alarmVol").addEventListener("change", (e) => { settings.alarmVol = +e.target.value; saveSettings(); playSound(settings.modeCfg[cfgMode].sound); });
  $("#modeSettingsBtn")?.addEventListener("click", () => {
    cfgMode = timer.mode; openPanel("settingsPanel");
    setTimeout(() => { renderModeCfg(); $("#timerSettings").scrollIntoView({ behavior: "smooth" }); }, 200);
  });
  renderModeCfg();

  // --- timer style picker ---
  const timerStyles = {
    default: { name: "Default",      prev: `<b class="p-time big">25:00</b>` },
    flip:    { name: "Flip clock",   prev: `<span class="p-flip"><i>2</i><i>5</i></span>` },
    bar:     { name: "Progress bar", prev: `<b class="p-time">25:00</b><span class="p-bar"><i></i></span>` },
    gauge:   { name: "Gauge",        prev: `<svg class="p-gauge" viewBox="0 0 40 40"><circle cx="20" cy="20" r="15"/><circle class="a" cx="20" cy="20" r="15"/></svg><b class="p-time">25:00</b>` },
    dots:    { name: "Dot matrix",   prev: `<span class="p-dots">${Array.from({ length: 18 }, (_, i) => `<i class="${i % 6 < 4 ? "on" : ""}"></i>`).join("")}</span><b class="p-time">25:00</b>` },
    pie:     { name: "Pie",          prev: `<svg class="p-pie" viewBox="0 0 40 40"><circle cx="20" cy="20" r="16"/><circle class="a" cx="20" cy="20" r="8"/></svg><b class="p-time">25:00</b>` },
  };
  function renderStyleGrid() {
    $("#styleGrid").innerHTML = Object.entries(timerStyles).map(([k, v]) =>
      `<button class="style-opt ${settings.timerStyle === k ? "active" : ""}" data-style="${k}"><span class="style-prev">${v.prev}</span><small>${v.name}</small></button>`).join("");
  }
  $("#styleGrid").addEventListener("click", (e) => {
    const b = e.target.closest("[data-style]"); if (!b) return;
    settings.timerStyle = b.dataset.style; saveSettings(); renderStyleGrid(); applyTimerStyle();
    if (document.body.dataset.view !== "focus") toast(`Timer style: ${timerStyles[b.dataset.style].name}`);
  });
  renderStyleGrid();

  // --- fonts for the clock & timer ---
  const fonts = {
    bold:      { name: "Default Bold",    css: `"Inter", system-ui, sans-serif`, g: "Inter:wght@300;800", weight: 800, ls: "-0.045em" },
    light:     { name: "Default Light",   css: `"Inter", system-ui, sans-serif`, g: "Inter:wght@300;800", weight: 300, ls: "-0.04em" },
    soft:      { name: "Soft",            css: `"Nunito", sans-serif`, g: "Nunito:wght@800", weight: 800, ls: "-0.03em" },
    bubble:    { name: "Bubble",          css: `"Chewy", cursive`, g: "Chewy", weight: 400, ls: "0", style: "italic" },
    minlight:  { name: "Minimal Light",   css: `"Outfit", sans-serif`, g: "Outfit:wght@300;600", weight: 300, ls: "-0.02em" },
    minimal:   { name: "Minimal",         css: `"Outfit", sans-serif`, g: "Outfit:wght@300;600", weight: 600, ls: "-0.03em" },
    serif:     { name: "Serif",           css: `"Playfair Display", serif`, g: "Playfair+Display:wght@700", weight: 700, ls: "-0.02em" },
    serifcond: { name: "Serif Condensed", css: `"Instrument Serif", serif`, g: "Instrument+Serif", weight: 400, ls: "-0.02em" },
    sporty:    { name: "Sporty",          css: `"Anton", sans-serif`, g: "Anton", weight: 400, ls: "-0.01em", style: "italic" },
    heavywide: { name: "Heavy Wide",      css: `"Archivo", sans-serif`, g: "Archivo:wdth,wght@125,900", weight: 900, ls: "-0.02em", stretch: "125%" },
    digital:   { name: "Digital",         css: `"Share Tech Mono", monospace`, g: "Share+Tech+Mono", weight: 400, ls: "-0.02em", style: "oblique 8deg" },
    hand:      { name: "Handwritten",     css: `"Patrick Hand", cursive`, g: "Patrick+Hand", weight: 400, ls: "0.06em" },
  };
  // older saved choices → the closest new one
  const oldFont = { system: "bold", inter: "bold", outfit: "minimal", grotesk: "minimal", manrope: "minimal", poppins: "soft", thin: "light", playfair: "serif", fraunces: "serifcond", dmserif: "serif", bebas: "sporty", jetbrains: "digital", spacemono: "digital", orbitron: "digital", quicksand: "soft", caveat: "hand" };
  if (!fonts[settings.font]) { settings.font = oldFont[settings.font] || "bold"; saveSettings(); }
  const fontHref = (keys) => "https://fonts.googleapis.com/css2?" + [...new Set(keys.map((k) => fonts[k].g).filter(Boolean))].map((g) => "family=" + g).join("&") + "&display=swap";
  function applyFont() {
    const f = fonts[settings.font] || fonts.bold;
    if (f.g) $("#fontLink").href = fontHref([settings.font]);
    const r = document.documentElement.style;
    r.setProperty("--tfont", f.css); r.setProperty("--tweight", f.weight);
    r.setProperty("--tstyle", f.style || "normal"); r.setProperty("--tstretch", f.stretch || "100%"); r.setProperty("--tls", f.ls || "-0.055em");
    setTimeout(() => placeThumbs(), 300);
    queueFit(); setTimeout(queueFit, 500); setTimeout(queueFit, 1800);
  }
  let allFontsLoaded = false;
  function renderFontGrid() {
    if (!allFontsLoaded) { // load every font once so the previews show correctly
      const l = document.createElement("link"); l.rel = "stylesheet"; l.href = fontHref(Object.keys(fonts)); document.head.appendChild(l);
      allFontsLoaded = true;
    }
    $("#fontGrid").innerHTML = Object.entries(fonts).map(([k, f]) =>
      `<button class="font-opt ${settings.font === k ? "active" : ""}" data-font="${k}"><b style="font-family:${f.css.replace(/"/g, "&quot;")};font-weight:${f.weight};font-style:${f.style || "normal"};font-stretch:${f.stretch || "100%"};letter-spacing:${f.ls || "0"}">12:24</b><small>${f.name}</small></button>`).join("");
  }
  $("#fontGrid").addEventListener("click", (e) => {
    const b = e.target.closest("[data-font]"); if (!b) return;
    settings.font = b.dataset.font; saveSettings(); applyFont(); renderFontGrid();
  });
  applyFont();

  // --- performance switches ---
  const PERF = ["perfBlur", "perfYtGlass", "perfVideo", "perfAnim", "perfLand", "perfFxFull"];
  function applyPerf() {
    const b = document.body;
    b.classList.toggle("no-blur", settings.perfBlur === false);
    b.classList.toggle("no-anim", settings.perfAnim === false);
    b.classList.toggle("no-motion-bg", settings.perfVideo === false);
    b.classList.toggle("yt-solid", settings.perfYtGlass === false);
    if (typeof applyGlass === "function") applyGlass();
    $$("#bgVideo video").forEach((v) => { if (settings.perfVideo === false) v.pause(); else if (v.classList.contains("top") && !b.classList.contains("app-open")) v.play().catch(() => {}); });
    $$("#yaBody iframe").forEach((f) => { try { f.contentWindow.postMessage({ type: "focuspace-yt-cmd", cmd: "glass", value: settings.perfYtGlass !== false }, new URL(f.src).origin); } catch {} });
    PERF.forEach((k) => { $("#" + k).checked = settings[k] !== false; });
    $("#perfMode").checked = PERF.every((k) => settings[k] === false);
  }
  PERF.forEach((k) => $("#" + k).addEventListener("change", (e) => {
    settings[k] = e.target.checked; saveSettings(); applyPerf();
    if (k === "perfLand" || k === "perfFxFull") fx.refresh();
  }));
  $("#perfMode").addEventListener("change", (e) => {
    PERF.forEach((k) => (settings[k] = !e.target.checked)); saveSettings(); applyPerf(); fx.refresh();
    toast(e.target.checked ? "Performance mode on: everything heavy is off" : "Performance mode off");
  });
  applyPerf();

  // --- clock size ---
  const clockSizes = { small: { name: "Small", z: 0.62 }, regular: { name: "Regular", z: 1 }, huge: { name: "Huge", z: 1.32 } };
  // a slider from 50% to 150%, with Small / Regular / Huge pills as quick picks
  const clockZ = () => { const n = +settings.clockScale; return n >= 0.5 && n <= 1.5 ? n : (clockSizes[settings.clockSize] || clockSizes.regular).z; };
  function applyClockSize() { document.documentElement.style.setProperty("--csize", clockZ()); queueFit(); }
  function renderSizeGrid() {
    const z = clockZ(), box = $("#sizeGrid"); if (!box) return;
    if (!box.dataset.built) {
      box.dataset.built = "1";
      box.innerHTML = `<div class="size-slider"><span class="ss-a">A</span><input type="range" id="clockScale" min="50" max="150" step="1" aria-label="Clock size" /><span class="ss-b">A</span><b class="ss-val"></b></div>
        <div class="size-pills">${Object.entries(clockSizes).map(([k, s]) => `<button type="button" data-size="${k}">${s.name}</button>`).join("")}</div>`;
      const r = $("#clockScale", box);
      r.addEventListener("input", () => { settings.clockScale = +r.value / 100; applyClockSize(); renderSizeGrid(); });
      r.addEventListener("change", () => saveSettings());
    }
    const r = $("#clockScale", box); if (document.activeElement !== r) r.value = Math.round(z * 100);
    r.style.setProperty("--p", ((z * 100 - 50) / 100 * 100) + "%");
    $(".ss-val", box).textContent = Math.round(z * 100) + "%";
    $$(".size-pills button", box).forEach((b) => b.classList.toggle("active", Math.abs(clockSizes[b.dataset.size].z - z) < 0.015));
  }
  $("#sizeGrid").addEventListener("click", (e) => {
    const b = e.target.closest("[data-size]"); if (!b) return;
    settings.clockSize = b.dataset.size; settings.clockScale = clockSizes[b.dataset.size].z; saveSettings(); applyClockSize(); renderSizeGrid();
  });
  applyClockSize();

  // --- tag editor ---
  function renderTagEditor() {
    $("#tagEditor").innerHTML = settings.tagList.map((t, i) => `
      <li data-i="${i}">
        <label class="color-dot" style="--c:${t.color}"><input type="color" value="${t.color}" data-act="color" /></label>
        <input type="text" value="${escapeHtml(t.name)}" maxlength="24" data-act="name" />
        <button type="button" class="mh-btn" data-act="del" title="Delete tag">${icon("trash")}</button>
      </li>`).join("") || `<li class="muted small">No tags yet.</li>`;
  }
  $("#tagEditor").addEventListener("input", (e) => {
    const li = e.target.closest("li[data-i]"); if (!li) return;
    const t = settings.tagList[+li.dataset.i];
    if (e.target.dataset.act === "color") { t.color = e.target.value; li.querySelector(".color-dot").style.setProperty("--c", t.color); }
    saveSettings(); renderTagPill();
  });
  $("#tagEditor").addEventListener("change", (e) => {
    const li = e.target.closest("li[data-i]"); if (!li || e.target.dataset.act !== "name") return;
    const t = settings.tagList[+li.dataset.i]; const v = e.target.value.trim();
    if (!v) { e.target.value = t.name; return; }
    if (settings.currentTag === t.name) settings.currentTag = v;
    t.name = v; saveSettings(); renderTagPill();
  });
  $("#tagEditor").addEventListener("click", (e) => {
    const b = e.target.closest('[data-act="del"]'); if (!b) return;
    const i = +b.closest("li").dataset.i; const t = settings.tagList[i];
    settings.tagList.splice(i, 1); if (settings.currentTag === t.name) settings.currentTag = "";
    saveSettings(); renderTagEditor(); renderTagPill();
  });
  $("#addTag").addEventListener("click", () => {
    const palette = ["#ff9f0a", "#30d158", "#0a84ff", "#bf5af2", "#ff375f", "#64d2ff", "#ffd60a", "#ac8e68"];
    settings.tagList.push({ name: "New tag", color: palette[settings.tagList.length % palette.length] });
    saveSettings(); renderTagEditor(); renderTagPill();
    const inputs = $$('#tagEditor input[data-act="name"]'); const last = inputs[inputs.length - 1]; last?.focus(); last?.select();
  });
  renderTagEditor();

  // ---------- panels / dock ----------
  function openPanel(id) {
    const already = $("#" + id).classList.contains("open");
    $$(".panel").forEach((p) => p.classList.remove("open"));
    $$(".cbtn[data-panel]").forEach((b) => b.classList.remove("active"));
    document.body.classList.remove("left-open");
    if (!already) {
      $("#" + id).classList.add("open");
      document.body.classList.toggle("left-open", $("#" + id).classList.contains("left"));
      $(`.cbtn[data-panel="${id}"]`)?.classList.add("active");
      if (id === "statsPanel") renderStats();
      if (id === "musicPanel") placeThumb($("#musicTabs"));
      if (id === "calendarPanel") { renderCalendar(); setTimeout(() => placeThumb($("#calTabs")), 30); }
      if (id === "settingsPanel") { renderFontGrid(); renderSizeGrid(); setTimeout(() => placeThumb($("#modeTabs")), 50); }
      if (id === "tasksPanel") setTimeout(() => $("#taskInput").focus(), 200);
    }
  }
  const closePanels = () => { document.body.classList.remove("left-open"); $$(".panel").forEach((p) => p.classList.remove("open")); $$(".cbtn[data-panel]").forEach((b) => b.classList.remove("active")); };
  $$(".cbtn[data-panel]").forEach((b) => b.addEventListener("click", () => openPanel(b.dataset.panel)));
  $$(".panel .close").forEach((b) => b.addEventListener("click", closePanels));
  // click anywhere else (outside the open panel and its button) to close it
  document.addEventListener("pointerdown", (e) => {
    if (!document.querySelector(".panel.open")) return;
    if (e.target.closest?.(".panel, .cbtn[data-panel], .brand-wrap, .chat-lightbox, .toast, .tag-menu, .tp-menu, .ya-bar, #ytApp")) return;
    closePanels();
  }, true);
  // clicking into a music app (an iframe) doesn't reach us, but the page loses focus: close then too
  addEventListener("blur", () => { setTimeout(() => { if (document.activeElement?.closest?.("#ytApp") && document.querySelector(".panel.open")) closePanels(); }, 0); });

  // fullscreen
  function toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  }
  $("#fullscreenBtn").addEventListener("click", toggleFullscreen);
  document.addEventListener("fullscreenchange", () => {
    const on = !!document.fullscreenElement;
    document.body.classList.toggle("is-fs", on);
    $("#fullscreenBtn").dataset.tip = on ? "Exit fullscreen" : "Fullscreen";
  });

  // ---------- views: ambient / home / focus ----------
  function placeThumb(seg) {
    const active = $("button.active", seg), thumb = $(".seg-thumb", seg);
    if (!active || !thumb) return;
    thumb.style.width = active.offsetWidth + "px";
    thumb.style.transform = `translateX(${active.offsetLeft - (parseFloat(getComputedStyle(thumb).left) || 0)}px)`;   // exactly under the button
  }
  const placeThumbs = () => $$(".seg").forEach(placeThumb);
  addEventListener("resize", placeThumbs);
  document.fonts?.ready.then(placeThumbs);

  function setView(v) {
    document.body.dataset.view = v;
    $$(".view-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
    store.set("view", v);
    placeThumbs();
    updateIsland();
    if (v === "ambient") { updateSceneName(); renderSide(); }
    if (typeof startDrift === "function") { startDrift(); wake(); }
  }
  $$(".view-btn").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
  $("#island").addEventListener("click", () => setView("focus"));

  // ---------- notes ----------
  const notesArea = $("#notesArea");
  notesArea.value = store.get("notes", "");
  let notesT;
  notesArea.addEventListener("input", () => {
    $("#notesSaved").textContent = "Saving…";
    clearTimeout(notesT);
    notesT = setTimeout(() => { store.set("notes", notesArea.value); $("#notesSaved").textContent = "Saved automatically"; }, 400);
  });
  $("#notesCopy").addEventListener("click", () => {
    navigator.clipboard?.writeText(notesArea.value).then(() => toast("Notes copied"), () => toast("Couldn't copy"));
  });

  // ---------- ambient scene switcher ----------
  const scenes = allScenes;
  function sceneIndex() {
    if (settings.videoBg) { const v = scenes.findIndex((t) => (t.mk && settings.videoBg === "mixkit:" + t.mk) || (t.video && settings.videoBg.includes(t.video))); if (v >= 0) return v; }
    return scenes.findIndex((t) => (t.id && "u:" + t.id === settings.theme) || (t.art && "art:" + t.art === settings.theme));
  }
  function updateSceneName() {
    const sc = scenes[sceneIndex()];
    let name = sc ? sc.name : (themes[settings.theme]?.name || "Custom");
    $("#sceneName").textContent = name;
  }
  function stepScene(d) {
    let i = sceneIndex();
    i = i < 0 ? 0 : (i + d + scenes.length) % scenes.length;
    const sc = scenes[i];
    if (sc.mk) { settings.fx = "none"; $("#fxSelect").value = "none"; fx.set("none"); setVideoBg("mixkit:" + sc.mk); updateSceneName(); return; }
    if (sc.video) { setVideoBg(sc.video); updateSceneName(); return; }
    if (settings.videoBg) { settings.videoBg = null; applyVideo(); }
    settings.theme = sc.art ? "art:" + sc.art : "u:" + sc.id;
    settings.fx = sc.fx || "none";
    if (sc.level) setRainLevel(sc.level);
    $("#fxSelect").value = settings.fx;
    saveSettings(); applyBg(); updateSceneName();
  }
  $("#scenePrev").addEventListener("click", () => stepScene(-1));
  $("#sceneNext").addEventListener("click", () => stepScene(1));

  // Notion embed mode: ?embed=1 shows only the timer
  if (new URLSearchParams(location.search).has("embed")) document.body.classList.add("embed");

  // keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) {
      if (e.key === "Escape") e.target.blur();
      return;
    }
    // while a music app's window is open, keys belong to it (YouTube's shortcuts etc.), not to focuspace
    const app = $("#ytApp");
    if (realYt && !isDesktop && app && !app.classList.contains("hidden") && !app.classList.contains("ya-min") && e.key !== "Escape") {
      const f = $("#yaView");
      if (f && !e.target.closest?.("#ytApp .ya-bar")) {
        e.preventDefault();
        try { f.contentWindow.postMessage({ type: "focuspace-yt-cmd", cmd: "key", key: e.key, code: e.code, shift: e.shiftKey }, new URL(f.src).origin); } catch {}
        f.focus(); // and the next keys go straight to it
      }
      return;
    }
    const k = e.key.toLowerCase();
    if (e.code === "Space") { e.preventDefault(); (document.body.dataset.view === "focus" && fpPage === 1 ? $("#swStart") : $("#startBtn")).click(); }
    else if (k === "r") $("#resetBtn").click();
    else if (k === "m" && document.body.dataset.view === "focus" && fpPage === 1) addMark();
    else if (k === "arrowright" && document.body.dataset.view === "focus") setFocusPage(1);
    else if (k === "arrowleft" && document.body.dataset.view === "focus") setFocusPage(0);
    else if (k === "t") openPanel("tasksPanel");
    else if (k === "s") openPanel("soundsPanel");
    else if (k === "b") openPanel("themesPanel");
    else if (k === "f") toggleFullscreen();
    else if (k === "n") openPanel("notesPanel");
    else if (k === "c") openPanel("calendarPanel");
    else if (k === "1") setView("ambient");
    else if (k === "2") setView("home");
    else if (k === "3") setView("focus");
    else if (k === "arrowright" && document.body.dataset.view === "ambient") stepScene(1);
    else if (k === "arrowleft" && document.body.dataset.view === "ambient") stepScene(-1);
    else if (k === "escape") closePanels();
  });

  // refresh date-based things after midnight
  let lastDay = todayKey();
  setInterval(() => {
    if (todayKey() !== lastDay) { lastDay = todayKey(); renderFocus(); renderQuote(); renderStats(); }
  }, 60000);

  // ---------- calendar ----------
  let localEvents = store.get("events", []);
  let icsEvents = store.get("icsEvents", []);
  let gEvents = store.get("gEvents", []), gCals = store.get("gCals", []);
  const gHidden = new Set(store.get("gHidden", []));
  const DAY = 86400000;
  const dayStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const fmtTime = (ms) => new Date(ms).toLocaleTimeString([], settings.h24 ? { hour: "2-digit", minute: "2-digit", hour12: false } : { hour: "numeric", minute: "2-digit" });
  const srcInfo = { local: ["Focus Space", "var(--ui)"], google: ["Google", "#4c8bf5"], ics: ["Imported", "#ff9f0a"] };

  function allEvents() {
    const from = dayStart(Date.now());
    return [...localEvents, ...icsEvents, ...gEvents.filter((e) => !gHidden.has(e.calId))].filter((e) => (e.end || e.start) > from).sort((a, b) => a.start - b.start);
  }
  const icsDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  function googleAddLink(e) {
    const dates = e.allDay
      ? `${new Date(e.start).toISOString().slice(0, 10).replace(/-/g, "")}/${new Date(e.start + DAY).toISOString().slice(0, 10).replace(/-/g, "")}`
      : `${icsDate(e.start)}/${icsDate(e.end)}`;
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${dates}&details=${encodeURIComponent("Added from Focus Space")}`;
  }
  function downloadIcs(e) {
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Focus Space//EN", "BEGIN:VEVENT", `UID:${e.id}@focusspace`, `DTSTAMP:${icsDate(Date.now())}`,
      e.allDay ? `DTSTART;VALUE=DATE:${new Date(e.start).toISOString().slice(0, 10).replace(/-/g, "")}` : `DTSTART:${icsDate(e.start)}`,
      e.allDay ? "" : `DTEND:${icsDate(e.end)}`, `SUMMARY:${e.title.replace(/[,;]/g, "\\$&")}`, "END:VEVENT", "END:VCALENDAR"].filter(Boolean);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/calendar" }));
    a.download = (e.title.replace(/[^\w\s-]/g, "").trim() || "event") + ".ics"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function renderCalendar() {
    $("#calToday").textContent = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
    const today = dayStart(Date.now()), now = Date.now();
    // something that started earlier but is still going (e.g. a 5-day reading period) is listed under Today
    const evs = allEvents().filter((e) => e.start < now + 30 * DAY && !(!e.allDay && e.end <= now - 3 * 3600000))
      .map((e) => ({ e, d: Math.max(dayStart(e.start), today) })).sort((a, b) => a.d - b.d || (b.e.allDay - a.e.allDay) || a.e.start - b.e.start);
    let html = "", lastDay = null;
    const dShort = (ms) => new Date(ms).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    evs.forEach(({ e, d }) => {
      if (d !== lastDay) {
        const label = d === today ? "Today" : d === today + DAY ? "Tomorrow" : new Date(d).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
        html += `<h5 class="cal-day">${label}</h5>`; lastDay = d;
      }
      const live = !e.allDay && e.start <= now && e.end > now, past = !e.allDay && e.end <= now;
      const [srcName, srcColor] = srcInfo[e.src] || srcInfo.local;
      const multi = e.allDay && e.end - e.start > DAY, lastDayMs = e.end - DAY;
      const sub = live ? "Happening now" : multi ? (dayStart(e.start) < today ? `Until ${dShort(lastDayMs)}` : `${dShort(e.start)} – ${dShort(lastDayMs)}`) : "";
      html += `<div class="ev ${live ? "live" : ""} ${past ? "past" : ""}" data-id="${e.id}" data-src="${e.src}" style="--ec:${escapeHtml(e.color || srcColor)}">
        <div class="ev-time">${e.allDay ? "All day" : fmtTime(e.start)}${e.allDay ? "" : `<small>${fmtTime(e.end)}</small>`}</div>
        <div class="ev-main"><b>${escapeHtml(e.title)}</b><small><i class="ev-cal"></i>${escapeHtml(e.cal || srcName)}${sub ? ` · ${sub}` : ""}</small></div>
        <div class="ev-actions">
          <button data-act="focus" title="Focus on this">${icon("timer")}</button>
          ${e.src === "google" && e.link ? `<a href="${escapeHtml(e.link)}" target="_blank" rel="noopener" title="Open in Google Calendar">${icon("arrowsquareout")}</a>` : ""}
          ${e.src !== "google" ? `<a href="${googleAddLink(e)}" target="_blank" rel="noopener" title="Add to Google Calendar">${icon("arrowsquareout")}</a>` : ""}
          <button data-act="ics" title="Download for Apple Calendar / Outlook">${icon("download")}</button>
          ${e.src !== "google" ? `<button data-act="del" title="Delete">${icon("trash")}</button>` : ""}
        </div></div>`;
    });
    $("#calList").innerHTML = html || `<div class="empty">No upcoming events.<br><span class="small">Add one, or connect a calendar in <b>Sync</b>.</span></div>`;
    renderUpNext();
  }
  function renderUpNext() {
    const now = Date.now();
    const next = allEvents().find((e) => !e.allDay && e.end > now && e.start < now + 12 * 3600000);
    const el = $("#upNext");
    if (!next) { el.classList.add("hidden"); return; }
    const live = next.start <= now;
    el.classList.remove("hidden");
    el.innerHTML = `${icon("calendarblank")}<span>${live ? "Now" : "Up next · " + fmtTime(next.start)}</span><b>${escapeHtml(next.title)}</b>`;
  }
  $("#upNext").addEventListener("click", () => openPanel("calendarPanel"));
  $("#calList").addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-act]"); if (!b) return;
    const row = b.closest(".ev"); const e = allEvents().find((x) => x.id === row.dataset.id); if (!e) return;
    if (b.dataset.act === "del") {
      if (e.src === "local") { localEvents = localEvents.filter((x) => x.id !== e.id); store.set("events", localEvents); }
      else { icsEvents = icsEvents.filter((x) => x.id !== e.id); store.set("icsEvents", icsEvents); }
      renderCalendar();
    } else if (b.dataset.act === "ics") downloadIcs(e);
    else if (b.dataset.act === "focus") {
      $("#workingOn").value = e.title; store.set("workingOn", e.title);
      closePanels(); setView("focus"); toast(`Focusing on “${e.title}”`);
    }
  });

  // tabs
  $("#calTabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]"); if (!b) return;
    $$("#calTabs button").forEach((x) => x.classList.toggle("active", x === b));
    $$("#calendarPanel .tab-pane").forEach((p) => p.classList.toggle("hidden", p.dataset.pane !== b.dataset.tab));
    placeThumb($("#calTabs"));
  });

  // add event
  $("#evDate").value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  $("#eventForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const title = $("#evTitle").value.trim(); if (!title) return;
    const [y, m, d] = $("#evDate").value.split("-").map(Number);
    const t = $("#evTime").value;
    const allDay = !t;
    const start = allDay ? new Date(y, m - 1, d).getTime() : new Date(y, m - 1, d, ...t.split(":").map(Number)).getTime();
    const end = allDay ? start + DAY : start + +$("#evDur").value * 60000;
    localEvents.push({ id: uid(), title, start, end, allDay, src: "local" });
    store.set("events", localEvents);
    $("#evTitle").value = ""; $("#evTime").value = "";
    renderCalendar(); toast("Event added");
    $('#calTabs button[data-tab="agenda"]').click();
  });

  // .ics import (Apple Calendar, Outlook, Google export…)
  function parseIcsDate(prop, val) {
    if (!val) return null;
    const m = val.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
    if (!m) return null;
    const [, Y, Mo, D, h, mi, se, z] = m;
    if (!h) return { ms: new Date(+Y, +Mo - 1, +D).getTime(), allDay: true };
    return { ms: z ? Date.UTC(+Y, +Mo - 1, +D, +h, +mi, +se) : new Date(+Y, +Mo - 1, +D, +h, +mi, +se).getTime(), allDay: false };
  }
  function parseIcs(text) {
    const lines = text.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/);
    const out = []; let cur = null;
    for (const line of lines) {
      if (line === "BEGIN:VEVENT") cur = {};
      else if (line === "END:VEVENT" && cur) { out.push(cur); cur = null; }
      else if (cur) {
        const i = line.indexOf(":"); if (i < 0) continue;
        const key = line.slice(0, i).split(";")[0].toUpperCase(), val = line.slice(i + 1);
        cur[key] = val;
      }
    }
    const horizon = Date.now() + 120 * DAY, from = Date.now() - DAY;
    const events = [];
    out.forEach((v, idx) => {
      const st = parseIcsDate("DTSTART", v.DTSTART); if (!st) return;
      const en = parseIcsDate("DTEND", v.DTEND);
      const dur = en ? en.ms - st.ms : st.allDay ? DAY : 3600000;
      const title = (v.SUMMARY || "Untitled").replace(/\\([,;\\])/g, "$1").replace(/\\n/gi, " ");
      const push = (ms, k) => { if (ms + dur >= from && ms <= horizon) events.push({ id: `ics-${idx}-${k}`, title, start: ms, end: ms + dur, allDay: st.allDay, src: "ics" }); };
      const rr = v.RRULE && Object.fromEntries(v.RRULE.split(";").map((p) => p.split("=")));
      if (rr && (rr.FREQ === "DAILY" || rr.FREQ === "WEEKLY")) {
        const step = (rr.FREQ === "DAILY" ? DAY : 7 * DAY) * (+rr.INTERVAL || 1);
        const until = rr.UNTIL ? parseIcsDate("UNTIL", rr.UNTIL).ms : horizon;
        const count = +rr.COUNT || Infinity;
        for (let k = 0, ms = st.ms; k < count && ms <= Math.min(until, horizon) && k < 400; k++, ms += step) push(ms, k);
      } else push(st.ms, 0);
    });
    return events;
  }
  $("#icsFile").addEventListener("change", (e) => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then((txt) => {
      icsEvents = parseIcs(txt);
      store.set("icsEvents", icsEvents);
      store.set("icsName", f.name);
      renderSync(); renderCalendar();
      toast(`Imported ${icsEvents.length} upcoming events`);
    });
    e.target.value = "";
  });
  $("#icsClear").addEventListener("click", () => { icsEvents = []; store.set("icsEvents", []); renderSync(); renderCalendar(); });

  // Google Calendar (read-only, via Google Identity Services in the browser)
  let gToken = null, gClient = null;
  $("#gClientId").value = settings.gClientId || "";
  $("#gClientId").addEventListener("change", (e) => { settings.gClientId = e.target.value.trim(); saveSettings(); gClient = null; });
  function loadGsi() {
    return new Promise((res, rej) => {
      if (window.google?.accounts?.oauth2) return res();
      const sc = document.createElement("script"); sc.src = "https://accounts.google.com/gsi/client"; sc.async = true;
      sc.onload = () => res(); sc.onerror = () => rej(new Error("Couldn't load Google sign-in"));
      document.head.appendChild(sc);
    });
  }
  // remember the sign-in for its lifetime (about 1 hour) so a reload doesn't lose it
  const gTok = store.get("gTok", null);
  if (gTok && gTok.exp > Date.now() + 60000) gToken = gTok.t;
  const gRange = () => ({ timeMin: new Date(Date.now() - DAY / 2).toISOString(), timeMax: new Date(Date.now() + 60 * DAY).toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "250" });
  async function gGet(url) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${gToken}` } });
    if (r.status === 401) { gToken = null; store.set("gTok", null); renderSync(); throw new Error("Google sign-in expired. Press Sync now"); }
    if (!r.ok) throw new Error("Google Calendar error " + r.status);
    return r.json();
  }
  async function fetchGoogle() {
    // every calendar you have switched on in Google Calendar, not just the main one
    let cals = [{ id: "primary", summary: "Calendar", backgroundColor: "#4c8bf5" }];
    try {
      const l = await gGet("https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader&maxResults=100");
      const on = (l.items || []).filter((c) => c.selected !== false && !c.deleted && !c.hidden);
      if (on.length) cals = on;
    } catch (e) { if (!gToken) throw e; }
    // Google's own event colours (when an event has its own colour instead of its calendar's)
    let evColors = store.get("gEvColors", null);
    if (!evColors) { try { evColors = (await gGet("https://www.googleapis.com/calendar/v3/colors")).event || {}; store.set("gEvColors", evColors); } catch { evColors = {}; } }
    gCals = cals.map((c) => ({ id: c.id, name: c.summaryOverride || c.summary || "Calendar", color: c.backgroundColor || "#4c8bf5", primary: !!c.primary }))
      .sort((a, b) => (b.primary - a.primary) || a.name.localeCompare(b.name));
    store.set("gCals", gCals);
    const p = new URLSearchParams(gRange()), seen = new Set(), all = [];
    const res = await Promise.allSettled(cals.map((c) => gGet(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(c.id)}/events?${p}`).then((j) => ({ c, j }))));
    if (!gToken) throw new Error("Google sign-in expired. Press Sync now");
    if (!res.some((x) => x.status === "fulfilled")) throw res[0].reason;
    res.forEach((x) => {
      if (x.status !== "fulfilled") return;
      const { c, j } = x.value, calName = c.summaryOverride || c.summary || "Calendar";
      (j.items || []).forEach((e) => {
        if (e.status === "cancelled" || !e.start) return;
        const allDay = !e.start.dateTime;
        const start = allDay ? new Date(e.start.date + "T00:00").getTime() : new Date(e.start.dateTime).getTime();
        const end = allDay ? new Date((e.end?.date || e.start.date) + "T00:00").getTime() : new Date(e.end?.dateTime || e.start.dateTime).getTime();
        const title = e.summary || "(No title)";
        const key = title.trim().toLowerCase() + "|" + start + "|" + end;   // same event in two calendars → show once
        if (seen.has(key)) return; seen.add(key);
        const color = (e.colorId && evColors[e.colorId]?.background) || c.backgroundColor || "#4c8bf5";
        all.push({ id: "g-" + e.id, title, start, end, allDay, src: "google", color, cal: calName, calId: c.id, link: e.htmlLink || "" });
      });
    });
    gEvents = all.sort((a, b) => a.start - b.start);
    store.set("gEvents", gEvents); store.set("gConnected", true); store.set("gSynced", Date.now());
    renderSync(); renderCalendar(); if (typeof renderUpNext === "function") renderUpNext();
  }
  // keep it fresh on its own while the sign-in is still valid (never opens a Google popup by itself)
  const gAuto = () => { if (gToken && store.get("gConnected", false)) fetchGoogle().catch(() => {}); };
  setTimeout(gAuto, 1500); setInterval(gAuto, 5 * 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - store.get("gSynced", 0) > 60000) gAuto(); });
  async function connectGoogle() {
    const id = $("#gClientId").value.trim();
    if (!/\.apps\.googleusercontent\.com$/.test(id)) { toast("Paste your Google Client ID first (see GOOGLE-SETUP.md)"); return; }
    if (location.protocol === "file:") { toast("Google sign-in only works on your live website"); return; }
    settings.gClientId = id; saveSettings();
    try {
      await loadGsi();
      if (!gClient) gClient = google.accounts.oauth2.initTokenClient({
        client_id: id, scope: "https://www.googleapis.com/auth/calendar.readonly",
        callback: (resp) => {
          if (resp.error) { toast("Google: " + resp.error); return; }
          gToken = resp.access_token; store.set("gTok", { t: gToken, exp: Date.now() + (+resp.expires_in || 3600) * 1000 });
          fetchGoogle().then(() => toast("Google Calendar synced"), (err) => toast(err.message));
        },
      });
      gClient.requestAccessToken({ prompt: store.get("gConnected") ? "" : "consent" });
    } catch (err) { toast(err.message); }
  }
  $("#gConnect").addEventListener("click", connectGoogle);
  $("#gRefresh").addEventListener("click", () => (gToken ? fetchGoogle().then(() => toast("Synced"), (e) => toast(e.message)) : connectGoogle()));
  $("#gDisconnect").addEventListener("click", () => {
    if (gToken && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(gToken, () => {});
    gToken = null; store.set("gTok", null); gEvents = []; store.set("gEvents", []); store.set("gConnected", false);
    renderSync(); renderCalendar();
  });
  $("#gCals")?.addEventListener("click", (e) => {
    const b = e.target.closest(".g-cal"); if (!b) return;
    const id = b.dataset.cal; gHidden.has(id) ? gHidden.delete(id) : gHidden.add(id);
    store.set("gHidden", [...gHidden]); renderSync(); renderCalendar();
  });
  $("#gAdv")?.addEventListener("toggle", (e) => { e.currentTarget._touched = true; });
  function renderSync() {
    const g = store.get("gConnected", false);
    $("#gStatus").textContent = g ? `Connected · synced ${ago(store.get("gSynced", Date.now()))}` : "Not connected";
    $("#gStatus").classList.toggle("on", g);
    $("#gConnect").classList.toggle("hidden", g);
    $("#gRefresh").classList.toggle("hidden", !g);
    $("#gDisconnect").classList.toggle("hidden", !g);
    $("#gHelp")?.classList.toggle("hidden", g);
    const adv = $("#gAdv"); if (adv && !adv._touched) adv.open = !g && !$("#gClientId").value;
    const gc = $("#gCals");
    if (gc) {
      gc.classList.toggle("hidden", !g || !gCals.length);
      gc.innerHTML = gCals.map((c) => `<button type="button" class="g-cal ${gHidden.has(c.id) ? "off" : ""}" data-cal="${escapeHtml(c.id)}" role="switch" aria-checked="${!gHidden.has(c.id)}" style="--cc:${escapeHtml(c.color)}">
        <i class="g-dot"></i><span>${escapeHtml(c.name)}</span><span class="g-sw" aria-hidden="true"></span></button>`).join("");
    }
    $("#icsClear").classList.toggle("hidden", !icsEvents.length);
    $("#icsInfo").textContent = icsEvents.length ? `${icsEvents.length} events from ${store.get("icsName", "your file")}` : "";
  }

  // reminders
  $("#calRemind").checked = settings.calRemind !== false;
  $("#calRemind").addEventListener("change", (e) => { settings.calRemind = e.target.checked; saveSettings(); });
  const reminded = new Set(store.get("reminded", []));
  setInterval(() => {
    renderUpNext();
    if (settings.calRemind === false) return;
    const now = Date.now();
    allEvents().forEach((e) => {
      if (e.allDay || reminded.has(e.id + e.start)) return;
      const mins = (e.start - now) / 60000;
      if (mins <= 5 && mins > -1) {
        reminded.add(e.id + e.start); store.set("reminded", [...reminded].slice(-200));
        playSound("chime"); toast(`📅 ${e.title} ${mins > 0.5 ? "in " + Math.round(mins) + " min" : "is starting"}`);
        notify("Upcoming: " + e.title, `Starts at ${fmtTime(e.start)}`);
      }
    });
  }, 30000);
  renderSync(); renderCalendar();

  // ---------- welcome (asks for your name the first time) ----------
  if (!settings.name && !store.get("welcomed", false) && !new URLSearchParams(location.search).has("embed")) {
    const w = $("#welcome");
    w.classList.remove("hidden");
    setTimeout(() => $("#welcomeName").focus(), 400);
    const done = (save) => {
      const v = $("#welcomeName").value.trim();
      if (save && v) { settings.name = v; saveSettings(); $("#nameInput").value = v; updateClock(); toast(`Nice to meet you, ${v.split(" ")[0]} 👋`); }
      store.set("welcomed", true);
      w.classList.add("leaving");
      setTimeout(() => w.classList.add("hidden"), 500);
    };
    $("#welcomeForm").addEventListener("submit", (e) => { e.preventDefault(); done(true); });
    $("#welcomeSkip").addEventListener("click", () => done(false));
  }

  // ---------- API for rooms.js ----------
  window.FS = Object.assign(window.FS || {}, {
    yt: { connect: () => ytConnect(), signOut: () => ytSignOut(), signedIn: () => ytLinked(), name: () => ytData.channel?.title || "" },
    gcal: { connected: () => !!store.get("gConnected", false), connect: () => $("#gConnect")?.click(), disconnect: () => $("#gDisconnect")?.click() },
    showSettingsTab: (k) => { openPanel?.("settingsPanel"); FS_settingsTab?.(k); },
    $, $$, toast, escapeHtml, icon: window.icon, openPanel, closePanels, playSound, store,
    settings, saveSettings, tagColor, modeLabels,
    timerState,
    applyRemoteTimer(st) { // set the local timer from the room, without echoing back
      if (ttype() !== "pomodoro") return;
      if (typeof st.cycleDone === "number") { timer.cycleDone = st.cycleDone; saveCycle(); }
      clearInterval(timer.handle);
      timer.mode = st.mode; timer.total = st.total;
      if (st.running) {
        timer.running = true; timer.endAt = st.endAt; timer.lastTick = Date.now();
        timer.remaining = (st.endAt - Date.now()) / 1000;
        timer.handle = setInterval(tick, 250);
      } else { timer.running = false; timer.remaining = st.remaining; }
      renderTimer();
    },
    profile() {
      const status = timer.running ? (timer.mode === "focus" ? "focus" : "break") : (timer.remaining < timer.total ? "paused" : "idle");
      const td = stats.days[todayKey()] || { sec: 0 };
      return { name: settings.name || "", task: $("#workingOn").value.trim(), tag: settings.currentTag || "", tagColor: settings.currentTag ? tagColor(settings.currentTag) : "", status, mode: timer.mode,
        todaySec: Math.round(td.sec || 0), day: todayKey(), endAt: timer.running && timer.endAt ? Math.round(timer.endAt / 1000) * 1000 : 0 };
    },
    loadMusic, stopMusic,
    currentMusic: () => ($("#player").classList.contains("hidden") ? null : store.get("music", null)),
    setView,
  });
  // ---------- Ctrl+K: jump anywhere ----------
  (function palette() {
    const box = document.createElement("div"); box.className = "cmdk"; box.hidden = true;
    box.innerHTML = `<div class="cmdk-card" role="dialog" aria-label="Quick switcher"><div class="cmdk-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg><input id="cmdkInput" placeholder="Type a command, a background, a task…" autocomplete="off" spellcheck="false" /><kbd>esc</kbd></div><div class="cmdk-list" id="cmdkList" role="listbox"></div><div class="cmdk-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>↵</kbd> run</span><span><kbd>Ctrl</kbd><kbd>K</kbd> open anytime</span></div></div>`;
    document.body.appendChild(box);
    const inp = $("#cmdkInput", box), list = $("#cmdkList", box);
    const go = (v) => { setView(v); };
    const panel = (id) => () => { setTimeout(() => openPanel(id), 60); };
    const applyScene = (sc) => {
      if (sc.mk) { settings.fx = "none"; $("#fxSelect").value = "none"; fx.set("none"); setVideoBg("mixkit:" + sc.mk); return; }
      if (settings.videoBg) { settings.videoBg = null; applyVideo(); }
      settings.theme = sc.art ? "art:" + sc.art : "u:" + sc.id;
      settings.fx = sc.fx || "none"; if (sc.level) setRainLevel(sc.level);
      $("#fxSelect").value = settings.fx; saveSettings(); applyBg();
    };
    const base = () => [
      { g: "Timer", ic: "▶", t: timer.running ? "Pause the timer" : "Start the timer", k: "start pause play timer focus", run: () => { go("focus"); $("#startBtn").click(); } },
      { g: "Timer", ic: "↺", t: "Reset the timer", k: "reset restart", run: () => $("#resetBtn").click() },
      { g: "Timer", ic: "⏭", t: "Skip to the next session", k: "skip next session", run: () => $("#skipBtn").click() },
      { g: "Timer", ic: "🎯", t: "Focus session", k: "mode focus pomodoro", run: () => { go("focus"); setMode("focus"); } },
      { g: "Timer", ic: "☕", t: "Short break", k: "mode short break", run: () => { go("focus"); setMode("short"); } },
      { g: "Timer", ic: "🌿", t: "Long break", k: "mode long break", run: () => { go("focus"); setMode("long"); } },
      { g: "Timer", ic: "⇅", t: settings.countDir === "up" ? "Count down instead" : "Count up instead", k: "count up down direction clock", run: () => { settings.countDir = settings.countDir === "up" ? "down" : "up"; saveSettings(); renderTimer(); try { renderTypeTabs(); } catch {} } },
      { g: "Go to", ic: "🏠", t: "Home", k: "home view clock", run: () => go("home") },
      { g: "Go to", ic: "⏱", t: "Focus", k: "focus view timer", run: () => go("focus") },
      { g: "Go to", ic: "🌄", t: "Ambient", k: "ambient view scene", run: () => go("ambient") },
      { g: "Open", ic: "✓", t: "Tasks", k: "tasks todo list", run: panel("tasksPanel") },
      { g: "Open", ic: "♫", t: "Music", k: "music youtube spotify play", run: panel("musicPanel") },
      { g: "Open", ic: "🖼", t: "Backgrounds", k: "backgrounds themes scenes wallpaper", run: panel("themesPanel") },
      { g: "Open", ic: "🌧", t: "Ambient sounds", k: "sounds rain noise ambient", run: panel("soundsPanel") },
      { g: "Open", ic: "👥", t: "Rooms", k: "rooms friends chat together", run: panel("roomsPanel") },
      { g: "Open", ic: "📝", t: "Notes", k: "notes write", run: panel("notesPanel") },
      { g: "Open", ic: "📅", t: "Calendar", k: "calendar events", run: panel("calendarPanel") },
      { g: "Open", ic: "📊", t: "Stats", k: "stats statistics history", run: panel("statsPanel") },
      { g: "Open", ic: "⚙", t: "Settings", k: "settings preferences options", run: panel("settingsPanel") },
      { g: "Music", ic: "⏯", t: "Play / pause music", k: "music play pause song", run: () => $("#pbPlay")?.click() },
      { g: "Music", ic: "⏭", t: "Next song", k: "music next song skip track", run: () => $("#pbNext")?.click() },
      { g: "Music", ic: "🔀", t: settings.ytShuffle ? "Turn shuffle off" : "Shuffle playlists", k: "shuffle random playlist", run: () => { const c = $("#ytShuffle"); if (c) { c.checked = !c.checked; c.dispatchEvent(new Event("change")); } } },
      ...(typeof lofiList === "function" ? lofiList().slice(0, 6).map((s) => ({ g: "Lofi", ic: "📻", t: s.name.split(/ [-–] /)[0].slice(0, 60), k: "lofi radio stream " + s.name, run: () => { try { chooseLofi(s.id); } catch {} } })) : []),
      { g: "Look", ic: "🎲", t: "Random background", k: "random background shuffle scene", run: () => { const all = allScenes.filter((x) => x.id || x.art || x.mk); applyScene(all[Math.floor(Math.random() * all.length)]); } },
      { g: "Look", ic: "🌙", t: "Calm mode " + (settings.calm ? "off" : "on"), k: "calm mode fade", run: () => { settings.calm = !settings.calm; saveSettings(); const c = $("#setCalm"); if (c) c.checked = settings.calm; toast(settings.calm ? "Calm mode on" : "Calm mode off"); } },
      { g: "Look", ic: "⛶", t: "Fullscreen", k: "fullscreen full screen", run: () => toggleFullscreen() },
      ...allScenes.filter((x) => x.id || x.art || x.mk).map((sc) => ({ g: "Backgrounds", ic: sc.mk ? "▶" : sc.art ? "✎" : "🖼", t: sc.name, k: "background scene wallpaper " + sc.name + " " + (sceneLib.find((c) => c.items.includes(sc))?.cat || ""), hint: sceneLib.find((c) => c.items.includes(sc))?.cat || "", run: () => applyScene(sc), bg: true })),
    ];
    let items = [], sel = 0;
    const score = (it, q) => {
      const hay = (it.t + " " + it.k).toLowerCase(), words = q.split(/\s+/).filter(Boolean);
      let s = 0;
      for (const w of words) { const i = hay.indexOf(w); if (i < 0) return -1; s += i === 0 ? 30 : hay.includes(" " + w) ? 20 : 10; }
      if (it.t.toLowerCase().startsWith(q)) s += 40;
      return s - (it.bg ? 8 : 0);
    };
    function render() {
      const q = inp.value.trim().toLowerCase();
      if (!q) items = base().filter((x) => !x.bg).slice(0, 14);
      else {
        items = base().map((x) => [x, score(x, q)]).filter(([, s]) => s >= 0).sort((a, b) => b[1] - a[1]).map(([x]) => x).slice(0, 30);
        items.push({ g: "Add", ic: "＋", t: `Add task “${inp.value.trim()}”`, run: () => { addTaskFromBox(inp.value.trim()); renderTasks?.(); } });
        items.push({ g: "Search", ic: "🔎", t: `Search YouTube for “${inp.value.trim()}”`, run: () => { const q2 = inp.value.trim(); openPanel("musicPanel"); setTimeout(() => { $("#musicTabs [data-tab=yt]")?.click(); setTimeout(() => { const s = $("#ytQ"); if (s) { s.value = q2; $("#ytSearchForm")?.requestSubmit?.(); } }, 250); }, 120); } });
      }
      sel = Math.min(sel, items.length - 1);
      let last = "";
      list.innerHTML = items.map((it, i) => { const h = it.g !== last ? `<div class="cmdk-g">${escapeHtml(it.g)}</div>` : ""; last = it.g;
        return h + `<button type="button" class="cmdk-item ${i === sel ? "sel" : ""}" data-i="${i}" role="option"><span class="ci">${it.ic}</span><span class="ct">${escapeHtml(it.t)}</span>${it.hint ? `<small>${escapeHtml(it.hint)}</small>` : ""}</button>`; }).join("")
        || `<p class="cmdk-empty">Nothing found</p>`;
      list.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
    }
    function open() { box.hidden = false; inp.value = ""; sel = 0; render(); requestAnimationFrame(() => { box.classList.add("in"); inp.focus(); }); }
    function close() { box.classList.remove("in"); setTimeout(() => { box.hidden = true; }, 160); }
    function run(i) { const it = items[i]; if (!it) return; close(); setTimeout(() => { try { it.run(); } catch (e) { console.warn(e); } }, 40); }
    inp.addEventListener("input", () => { sel = 0; render(); });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); render(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
      else if (e.key === "Enter") { e.preventDefault(); run(sel); }
      else if (e.key === "Escape") { e.preventDefault(); close(); }
      e.stopPropagation();
    });
    list.addEventListener("click", (e) => { const b = e.target.closest(".cmdk-item"); if (b) run(+b.dataset.i); });
    list.addEventListener("mousemove", (e) => { const b = e.target.closest(".cmdk-item"); if (b && +b.dataset.i !== sel) { sel = +b.dataset.i; list.querySelectorAll(".cmdk-item").forEach((x) => x.classList.toggle("sel", +x.dataset.i === sel)); } });
    box.addEventListener("pointerdown", (e) => { if (e.target === box) close(); });
    addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); e.stopPropagation(); box.hidden ? open() : close(); }
    }, true);
    window.FS_openPalette = open;
  })();
  window.dispatchEvent(new Event("fs-ready"));

  setView(new URLSearchParams(location.search).has("embed") ? "focus" : store.get("view", "home"));
  window.addEventListener("beforeunload", saveStats);
})();
