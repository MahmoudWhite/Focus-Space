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
      try { localStorage.setItem("fs_" + k, JSON.stringify(v)); return true; }
      catch { return false; }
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
    name: "", focus: 25, short: 5, long: 15, interval: 4,
    h24: false, autoStart: false, chime: true, showQuote: true, notify: false,
    theme: "dusk", customBg: null, dim: 0.25,
  };
  const settings = Object.assign({}, defaults, store.get("settings", {}));
  const saveSettings = () => store.set("settings", settings);

  // ---------- clock & greeting ----------
  function updateClock() {
    const now = new Date();
    let h = now.getHours();
    const m = pad(now.getMinutes());
    let text;
    if (settings.h24) text = `${pad(h)}:${m}`;
    else { const h12 = h % 12 || 12; text = `${h12}:${m}`; }
    $("#clock").textContent = text;

    const part = h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : h < 22 ? "Good evening" : "Good night";
    $("#greeting").textContent = settings.name ? `${part}, ${settings.name}.` : `${part}.`;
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
  ];
  function renderQuote() {
    const q = $("#quote");
    q.classList.toggle("hidden", !settings.showQuote);
    const d = new Date();
    const idx = (d.getFullYear() * 400 + d.getMonth() * 31 + d.getDate()) % quotes.length;
    const [text, who] = quotes[idx];
    q.innerHTML = `“${escapeHtml(text)}”<cite>— ${escapeHtml(who)}</cite>`;
  }
  renderQuote();

  // ---------- audio context (shared) ----------
  let ctx = null;
  const getCtx = () => {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  };

  function chime() {
    if (!settings.chime) return;
    const ac = getCtx();
    const t0 = ac.currentTime;
    [523.25, 659.25, 783.99].forEach((f, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + i * 0.18);
      g.gain.linearRampToValueAtTime(0.25, t0 + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + i * 0.18 + 1.4);
      o.connect(g).connect(ac.destination);
      o.start(t0 + i * 0.18);
      o.stop(t0 + i * 0.18 + 1.5);
    });
  }

  // ---------- stats ----------
  const stats = Object.assign({ days: {}, totalSec: 0 }, store.get("stats", {}));
  const saveStats = () => store.set("stats", stats);
  function addFocusSeconds(sec) {
    const k = todayKey();
    stats.days[k] = stats.days[k] || { sec: 0, sessions: 0 };
    stats.days[k].sec += sec;
    stats.totalSec += sec;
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
    $("#streakBadge").textContent = `🔥 ${s}`;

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
  }
  $("#resetStats").addEventListener("click", () => {
    if (!confirm("Reset all focus stats? This cannot be undone.")) return;
    stats.days = {}; stats.totalSec = 0; saveStats(); renderStats();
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
    handle: null,
  };
  const modeLabels = { focus: "Focus", short: "Short break", long: "Long break" };
  const modeMsgs = { focus: "Let's get to work", short: "Breathe. Stretch. Hydrate.", long: "Take a real break, you earned it" };

  function durationFor(mode) { return settings[mode] * 60; }

  function renderTimer() {
    const r = Math.max(0, Math.ceil(timer.remaining));
    const text = `${pad(Math.floor(r / 60))}:${pad(r % 60)}`;
    $("#time").textContent = text;
    $("#progressBar").style.width = `${(1 - timer.remaining / timer.total) * 100}%`;
    $("#startBtn").textContent = timer.running ? "Pause" : timer.remaining < timer.total ? "Resume" : "Start";
    $$(".mode").forEach((b) => b.classList.toggle("active", b.dataset.mode === timer.mode));
    $("#sessionInfo").textContent = `Session ${timer.session} · ${modeMsgs[timer.mode]}`;
    document.title = timer.running || timer.remaining < timer.total
      ? `${text} · ${modeLabels[timer.mode]}`
      : "Focus Space";
  }

  function setMode(mode, autostart = false) {
    stopTimer();
    timer.mode = mode;
    timer.total = timer.remaining = durationFor(mode);
    renderTimer();
    if (autostart) startTimer();
  }

  function tick() {
    const now = Date.now();
    const delta = (now - timer.lastTick) / 1000;
    timer.lastTick = now;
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
    timer.endAt = Date.now() + timer.remaining * 1000;
    timer.lastTick = Date.now();
    clearInterval(timer.handle);
    timer.handle = setInterval(tick, 250);
    renderTimer();
  }
  function stopTimer() {
    if (timer.running) tick();
    timer.running = false;
    clearInterval(timer.handle);
    saveStats();
    renderTimer();
  }

  function notify(title, body) {
    if (settings.notify && "Notification" in window && Notification.permission === "granted") {
      try { new Notification(title, { body }); } catch {}
    }
  }

  function complete() {
    timer.running = false;
    clearInterval(timer.handle);
    chime();
    let next;
    if (timer.mode === "focus") {
      addSession();
      next = timer.session % settings.interval === 0 ? "long" : "short";
      toast(next === "long" ? "Session done! Time for a long break 🌿" : "Session done! Take a short break ☕");
      notify("Focus session complete", "Time for a break.");
    } else {
      timer.session += 1;
      store.set("sessionCount", timer.session);
      next = "focus";
      toast("Break over. Back to focus ✨");
      notify("Break is over", "Ready for the next session?");
    }
    saveStats();
    renderStats();
    setMode(next, settings.autoStart);
  }

  $("#startBtn").addEventListener("click", () => (timer.running ? stopTimer() : startTimer()));
  $("#resetBtn").addEventListener("click", () => setMode(timer.mode));
  $("#skipBtn").addEventListener("click", () => { stopTimer(); timer.remaining = 0; complete(); });
  $$(".mode").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
  renderTimer();

  // ---------- tasks ----------
  let tasks = store.get("tasks", []);
  const saveTasks = () => store.set("tasks", tasks);

  function renderTasks() {
    const list = $("#taskList");
    if (!tasks.length) {
      list.innerHTML = `<li class="empty">No tasks yet. Add one above.</li>`;
    } else {
      list.innerHTML = tasks.map((t) => `
        <li class="task ${t.done ? "done" : ""}" draggable="true" data-id="${t.id}">
          <input type="checkbox" ${t.done ? "checked" : ""} />
          <span>${escapeHtml(t.text)}</span>
          <button class="del" title="Delete">✕</button>
        </li>`).join("");
    }
    const left = tasks.filter((t) => !t.done).length;
    $("#taskCount").textContent = `${left} of ${tasks.length} left`;
  }

  $("#taskForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = $("#taskInput").value.trim();
    if (!v) return;
    tasks.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text: v, done: false });
    $("#taskInput").value = "";
    saveTasks(); renderTasks();
  });
  $("#taskList").addEventListener("click", (e) => {
    const li = e.target.closest(".task");
    if (!li) return;
    const t = tasks.find((x) => x.id === li.dataset.id);
    if (e.target.matches("input")) { t.done = e.target.checked; }
    else if (e.target.matches(".del")) { tasks = tasks.filter((x) => x !== t); }
    else if (e.target.matches("span")) {
      const text = prompt("Edit task", t.text);
      if (text && text.trim()) t.text = text.trim();
    } else return;
    saveTasks(); renderTasks();
  });
  $("#clearDone").addEventListener("click", () => { tasks = tasks.filter((t) => !t.done); saveTasks(); renderTasks(); });

  // drag to reorder
  let dragId = null;
  $("#taskList").addEventListener("dragstart", (e) => {
    const li = e.target.closest(".task"); if (!li) return;
    dragId = li.dataset.id; li.classList.add("dragging");
  });
  $("#taskList").addEventListener("dragend", (e) => { e.target.closest(".task")?.classList.remove("dragging"); });
  $("#taskList").addEventListener("dragover", (e) => {
    e.preventDefault();
    const over = e.target.closest(".task");
    if (!over || over.dataset.id === dragId) return;
    const from = tasks.findIndex((t) => t.id === dragId);
    const to = tasks.findIndex((t) => t.id === over.dataset.id);
    const [moved] = tasks.splice(from, 1);
    tasks.splice(to, 0, moved);
    saveTasks(); renderTasks();
    $(`.task[data-id="${dragId}"]`)?.classList.add("dragging");
  });
  renderTasks();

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

  // Each builder returns { output, nodes[] } and connects source → filters → output
  const soundDefs = [
    { id: "rain", icon: "🌧", name: "Rain", build(ac, out) {
      const s = ac.createBufferSource(); s.buffer = noiseBuffer(ac, "pink"); s.loop = true;
      const hp = ac.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 600;
      const lp = ac.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 7000;
      s.connect(hp).connect(lp).connect(out); s.start(); return [s];
    } },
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

  const soundVols = store.get("soundVols", {});
  const active = {}; // id -> { gain, nodes }
  let master = null;
  const getMaster = () => {
    const ac = getCtx();
    if (!master) { master = ac.createGain(); master.gain.value = +$("#masterVol").value; master.connect(ac.destination); }
    return master;
  };

  function toggleSound(def, row) {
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

  $("#soundList").innerHTML = soundDefs.map((d) => `
    <div class="sound" data-id="${d.id}">
      <button title="Play / stop">${d.icon}</button>
      <b>${d.name}</b>
      <input type="range" min="0" max="1" step="0.01" value="${soundVols[d.id] ?? 0.5}" />
    </div>`).join("");
  $$(".sound").forEach((row) => {
    const def = soundDefs.find((d) => d.id === row.dataset.id);
    $("button", row).addEventListener("click", () => toggleSound(def, row));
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
  function embedUrl(url) {
    try {
      const u = new URL(url);
      const host = u.hostname.replace(/^www\.|^m\./, "");
      if (host === "youtube.com" || host === "youtu.be" || host === "music.youtube.com") {
        const list = u.searchParams.get("list");
        let id = u.searchParams.get("v");
        if (host === "youtu.be") id = u.pathname.slice(1);
        const m = u.pathname.match(/^\/(live|embed|shorts)\/([\w-]+)/);
        if (m) id = m[2];
        if (id) return { src: `https://www.youtube.com/embed/${id}?autoplay=1${list ? "&list=" + list : ""}`, h: 210 };
        if (list) return { src: `https://www.youtube.com/embed/videoseries?list=${list}&autoplay=1`, h: 210 };
      }
      if (host === "open.spotify.com") {
        const m = u.pathname.match(/(track|album|playlist|episode|show|artist)\/([\w]+)/);
        if (m) return { src: `https://open.spotify.com/embed/${m[1]}/${m[2]}`, h: m[1] === "track" ? 152 : 380 };
      }
    } catch {}
    return null;
  }
  function loadMusic(url, quiet) {
    const e = embedUrl(url);
    if (!e) { if (!quiet) toast("That link isn't a YouTube or Spotify link"); return; }
    $("#musicEmbed").innerHTML = `<iframe src="${e.src}" height="${e.h}" allow="autoplay; encrypted-media; clipboard-write; fullscreen; picture-in-picture" loading="lazy"></iframe>`;
    store.set("music", url);
  }
  $("#musicForm").addEventListener("submit", (e) => { e.preventDefault(); loadMusic($("#musicInput").value.trim()); });
  const presets = [["Lofi beats (live)", "https://www.youtube.com/watch?v=jfKfPfyJRdk"]];
  $("#musicPresets").innerHTML = presets.map(([n, u]) => `<button data-url="${u}">${n}</button>`).join("");
  $("#musicPresets").addEventListener("click", (e) => { if (e.target.dataset.url) { $("#musicInput").value = e.target.dataset.url; loadMusic(e.target.dataset.url); } });
  const savedMusic = store.get("music", null);
  if (savedMusic) {
    $("#musicInput").value = savedMusic;
    // load without autoplay until opened
    const e = embedUrl(savedMusic);
    if (e) $("#musicEmbed").innerHTML = `<iframe src="${e.src.replace("autoplay=1", "autoplay=0")}" height="${e.h}" allow="autoplay; encrypted-media; clipboard-write; fullscreen; picture-in-picture" loading="lazy"></iframe>`;
  }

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

  function applyBg() {
    const bg = $("#bg");
    if (settings.theme === "custom" && settings.customBg) {
      bg.style.background = `url("${settings.customBg}") center/cover no-repeat`;
    } else {
      bg.style.background = (themes[settings.theme] || themes.dusk).css;
    }
    document.documentElement.style.setProperty("--dim", settings.dim);
    $$(".theme").forEach((t) => t.classList.toggle("active", t.dataset.theme === settings.theme));
  }
  function renderThemes() {
    let html = Object.entries(themes).map(([k, t]) =>
      `<button class="theme" data-theme="${k}" style="background:${t.css}"><small>${t.name}</small></button>`).join("");
    if (settings.customBg) html += `<button class="theme" data-theme="custom" style="background:url('${settings.customBg}') center/cover"><small>Custom</small></button>`;
    $("#themeGrid").innerHTML = html;
    applyBg();
  }
  $("#themeGrid").addEventListener("click", (e) => {
    const t = e.target.closest(".theme"); if (!t) return;
    settings.theme = t.dataset.theme; saveSettings(); applyBg();
  });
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
  $("#dimRange").value = settings.dim;
  $("#dimRange").addEventListener("input", (e) => { settings.dim = +e.target.value; saveSettings(); applyBg(); });
  renderThemes();

  // ---------- settings panel ----------
  const bind = (id, key, type = "value") => {
    const el = $(id);
    el[type === "check" ? "checked" : "value"] = settings[key];
    el.addEventListener("change", () => {
      let v = type === "check" ? el.checked : type === "num" ? Math.max(+el.min || 1, Math.min(+el.max || 999, parseInt(el.value) || defaults[key])) : el.value.trim();
      if (type === "num") el.value = v;
      settings[key] = v; saveSettings();
      onSettingChange(key);
    });
  };
  function onSettingChange(key) {
    if (key === "name" || key === "h24") updateClock();
    if (key === "showQuote") renderQuote();
    if (["focus", "short", "long"].includes(key) && !timer.running && timer.remaining === timer.total) setMode(timer.mode);
    if (key === "notify" && settings.notify && "Notification" in window) {
      Notification.requestPermission().then((p) => { if (p !== "granted") { settings.notify = false; $("#setNotify").checked = false; saveSettings(); toast("Notifications blocked by browser"); } });
    }
  }
  bind("#nameInput", "name");
  bind("#setFocus", "focus", "num");
  bind("#setShort", "short", "num");
  bind("#setLong", "long", "num");
  bind("#setInterval", "interval", "num");
  bind("#set24h", "h24", "check");
  bind("#setAutoStart", "autoStart", "check");
  bind("#setChime", "chime", "check");
  bind("#setQuote", "showQuote", "check");
  bind("#setNotify", "notify", "check");

  // ---------- panels / dock ----------
  function openPanel(id) {
    const already = $("#" + id).classList.contains("open");
    $$(".panel").forEach((p) => p.classList.remove("open"));
    $$(".dock-btn").forEach((b) => b.classList.remove("active"));
    if (!already) {
      $("#" + id).classList.add("open");
      $(`.dock-btn[data-panel="${id}"]`).classList.add("active");
      if (id === "statsPanel") renderStats();
      if (id === "tasksPanel") setTimeout(() => $("#taskInput").focus(), 200);
    }
  }
  const closePanels = () => { $$(".panel").forEach((p) => p.classList.remove("open")); $$(".dock-btn").forEach((b) => b.classList.remove("active")); };
  $$(".dock-btn").forEach((b) => b.addEventListener("click", () => openPanel(b.dataset.panel)));
  $$(".panel .close").forEach((b) => b.addEventListener("click", closePanels));

  // fullscreen
  function toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  }
  $("#fullscreenBtn").addEventListener("click", toggleFullscreen);

  // keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) {
      if (e.key === "Escape") e.target.blur();
      return;
    }
    const k = e.key.toLowerCase();
    if (e.code === "Space") { e.preventDefault(); $("#startBtn").click(); }
    else if (k === "r") setMode(timer.mode);
    else if (k === "t") openPanel("tasksPanel");
    else if (k === "s") openPanel("soundsPanel");
    else if (k === "b") openPanel("themesPanel");
    else if (k === "f") toggleFullscreen();
    else if (k === "escape") closePanels();
  });

  // refresh date-based things after midnight
  let lastDay = todayKey();
  setInterval(() => {
    if (todayKey() !== lastDay) { lastDay = todayKey(); renderFocus(); renderQuote(); renderStats(); }
  }, 60000);

  window.addEventListener("beforeunload", saveStats);
})();
