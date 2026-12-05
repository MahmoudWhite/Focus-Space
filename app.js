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
    theme: "u:1761319914911-71b059a655d8", customBg: null, dim: 0.3,
    tags: "Study, Work, Reading, Coding, Personal", videoBg: null,
    fx: "none", motion: true, rainLevel: 0.5, accent: "white",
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
    $("#greeting").textContent = settings.name ? `${part}, ${settings.name.split(" ")[0]}.` : `${part}.`;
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
  const stats = Object.assign({ days: {}, totalSec: 0, history: [] }, store.get("stats", {}));
  stats.history = stats.history || [];
  const saveStats = () => store.set("stats", stats);
  const currentTag = () => $("#tagSelect")?.value || "None";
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
      <div class="tag-row"><span>${escapeHtml(k)}</span><div class="track"><div class="fill" style="width:${(v / tmax) * 100}%"></div></div><span>${fmtMin(v)}</span></div>`).join("")
      : `<p class="muted small">No tagged focus time yet.</p>`;

    $("#history").innerHTML = stats.history.length ? stats.history.slice(0, 15).map((h) => {
      const d = new Date(h.t);
      const when = d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
      return `<li><span><span class="tag-chip">${escapeHtml(h.tag)}</span>${escapeHtml(h.text || "Focus session")}</span><em>${fmtMin(h.sec)} · ${when}</em></li>`;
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
    $("#startBtn .lbl").textContent = timer.running ? "Pause" : timer.remaining < timer.total ? "Resume" : "Start";
    $("#startBtn").classList.toggle("is-running", timer.running);
    $$(".mode").forEach((b) => b.classList.toggle("active", b.dataset.mode === timer.mode));
    placeThumb($(".modes"));
    updateIsland(text);
    $("#sessionInfo").textContent = `Session ${timer.session} of ${settings.interval} · ${modeMsgs[timer.mode]}`;
    document.title = timer.running || timer.remaining < timer.total
      ? `${text} · ${modeLabels[timer.mode]}`
      : "Focus Space";
  }

  function updateIsland(text) {
    const isl = $("#island");
    if (!isl) return;
    const active = timer.running || timer.remaining < timer.total;
    isl.classList.toggle("hidden", !active || document.body.dataset.view === "focus");
    isl.classList.toggle("running", timer.running);
    isl.classList.toggle("paused", !timer.running);
    if (text) $("#islandTime").textContent = text;
    $("#islandMode").textContent = modeLabels[timer.mode];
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
      logSession(timer.total - Math.max(0, timer.remaining));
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
  $("#skipBtn").addEventListener("click", () => {
    stopTimer();
    if (timer.mode === "focus") {
      // count a skipped focus session only in history, not as a completed session
      logSession(timer.total - timer.remaining);
      renderStats();
      setMode(timer.session % settings.interval === 0 ? "long" : "short");
    } else { timer.remaining = 0; complete(); }
  });
  $$(".mode").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

  // quick add minutes
  $$(".quick-add button").forEach((b) => b.addEventListener("click", () => {
    const add = +b.dataset.add * 60;
    timer.remaining += add;
    timer.total += add;
    if (timer.running) timer.endAt += add * 1000;
    renderTimer();
  }));

  // working on + tags
  $("#workingOn").value = store.get("workingOn", "");
  $("#workingOn").addEventListener("input", (e) => store.set("workingOn", e.target.value));
  function renderTags() {
    const list = ["None", ...settings.tags.split(",").map((s) => s.trim()).filter(Boolean)];
    const saved = store.get("tag", "None");
    $("#tagSelect").innerHTML = list.map((t) => `<option ${t === saved ? "selected" : ""}>${escapeHtml(t)}</option>`).join("");
  }
  $("#tagSelect").addEventListener("change", (e) => store.set("tag", e.target.value));
  renderTags();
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
      ${d.extra ? `<div class="rain-ctl"><span>☂ <b class="rain-label"></b></span><input class="rain-level" type="range" min="0" max="1" step="0.01" title="Light ⟷ Heavy" /><span class="muted small">Light ⟷ Heavy</span></div>` : ""}
    </div>`).join("");
  $$(".rain-level").forEach((el) => el.addEventListener("input", (e) => setRainLevel(+e.target.value)));
  setRainLevel(settings.rainLevel);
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
      if (list && /^(RD(?!CLAK)|LL|WL)/.test(list) && !id) {
        return { error: "YouTube Mixes, Liked videos and Watch Later can't be embedded. Use a normal public playlist" };
      }
      if (id) {
        // a video that is part of a playlist: start at that video and continue the list
        const keepList = list && !/^(RD(?!CLAK)|LL|WL)/.test(list);
        return { src: `https://www.youtube.com/embed/${id}?${p}${keepList ? "&list=" + list : ""}`, h: 210, kind: "youtube" };
      }
      if (list) return { src: `https://www.youtube.com/embed/videoseries?list=${list}&${p}`, h: 210, kind: "youtube" };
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
  function playerHtml(e, autoplay = true) {
    const src = autoplay ? e.src : e.src.replace("autoplay=1", "autoplay=0");
    return `<iframe src="${src}" height="${e.h}" allow="autoplay *; encrypted-media *; clipboard-write; fullscreen *; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" loading="lazy"></iframe>` +
      (e.kind === "apple" ? `<p class="muted small">Sign in to Apple Music in this browser to hear full songs (otherwise you get previews).</p>` : "") +
      (e.kind === "youtube" && location.protocol === "file:" ? `<p class="muted small">YouTube won't play when the page is opened as a file. Open it from your live site (GitHub Pages / Render) instead.</p>` : "");
  }
  function loadMusic(url) {
    const e = embedUrl(url);
    if (e.error) { toast(e.error); return; }
    $("#musicEmbed").innerHTML = playerHtml(e);
    store.set("music", url);
    $('[data-panel="musicPanel"]').classList.add("playing");
  }
  $("#musicForm").addEventListener("submit", (e) => { e.preventDefault(); loadMusic($("#musicInput").value); });
  const presets = [["Lofi beats (live)", "https://www.youtube.com/watch?v=jfKfPfyJRdk"]];
  $("#musicPresets").innerHTML = presets.map(([n, u]) => `<button data-url="${u}">${n}</button>`).join("") +
    `<button id="musicStop">Stop music</button>`;
  $("#musicPresets").addEventListener("click", (e) => {
    if (e.target.id === "musicStop") { $("#musicEmbed").innerHTML = ""; $('[data-panel="musicPanel"]').classList.remove("playing"); return; }
    if (e.target.dataset.url) { $("#musicInput").value = e.target.dataset.url; loadMusic(e.target.dataset.url); }
  });
  const savedMusic = store.get("music", null);
  if (savedMusic) {
    $("#musicInput").value = savedMusic;
    const e = embedUrl(savedMusic);
    if (!e.error) $("#musicEmbed").innerHTML = playerHtml(e, false); // loaded, but waits for you to press play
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

  // ---------- live effects (canvas) ----------
  const fx = (() => {
    const cv = document.getElementById("fx");
    const c = cv.getContext("2d");
    let W = 0, H = 0, dpr = 1, mode = "none", parts = [], raf = 0, last = 0, shooting = null;
    const rnd = (a, b) => a + Math.random() * (b - a);
    function resize() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr;
      cv.style.width = innerWidth + "px"; cv.style.height = innerHeight + "px";
      if (mode !== "none") seed();
    }
    function make() {
      if (mode === "rain") return { x: rnd(-W * 0.2, W), y: rnd(-H, H), z: rnd(0.4, 1) };
      if (mode === "snow") return { x: rnd(0, W), y: rnd(-H, H), r: rnd(1, 3.5) * dpr, s: rnd(0.3, 1), p: rnd(0, 6.28) };
      if (mode === "fireflies") return { x: rnd(0, W), y: rnd(H * 0.3, H), a: rnd(0, 6.28), p: rnd(0, 6.28), v: rnd(0.2, 0.6) };
      if (mode === "stars") return { x: rnd(0, W), y: rnd(0, H * 0.75), r: rnd(0.4, 1.6) * dpr, p: rnd(0, 6.28), f: rnd(0.5, 2) };
      if (mode === "embers") return { x: rnd(W * 0.05, W * 0.95), y: rnd(H * 0.55, H * 1.1), v: rnd(0.4, 1.3) * dpr, r: rnd(0.8, 2.4) * dpr, p: rnd(0, 6.28), life: rnd(0.4, 1) };
      if (mode === "fog") return { x: rnd(-W * 0.3, W), y: rnd(H * 0.35, H), r: rnd(0.25, 0.5) * W, v: rnd(0.05, 0.2) * dpr, o: rnd(0.05, 0.12) };
    }
    function count() {
      const area = (innerWidth * innerHeight) / (1400 * 850);
      return Math.round(area * ({ rain: 900, snow: 220, fireflies: 45, stars: 260, fog: 7, embers: 70 }[mode] || 0));
    }
    function seed() { parts = Array.from({ length: count() }, make); }
    function frame(t) {
      const dt = Math.min(50, t - (last || t)) / 16.67; last = t;
      c.clearRect(0, 0, W, H);
      if (mode === "rain") {
        const lvl = settings.rainLevel;
        const n = Math.round(parts.length * (0.12 + 0.88 * lvl));
        const wind = (0.5 + lvl * 2.5) * dpr;
        c.strokeStyle = `rgba(200,215,235,${0.25 + lvl * 0.25})`;
        c.lineWidth = 1 * dpr; c.beginPath();
        for (let i = 0; i < n; i++) {
          const d = parts[i];
          const sp = (14 + lvl * 16) * d.z * dpr, len = (10 + lvl * 22) * d.z * dpr;
          d.y += sp * dt; d.x += wind * dt;
          if (d.y > H) { d.y = rnd(-80, 0) * dpr; d.x = rnd(-W * 0.2, W); }
          c.moveTo(d.x, d.y); c.lineTo(d.x - wind * len / sp, d.y - len);
        }
        c.stroke();
      } else if (mode === "snow") {
        c.fillStyle = "rgba(255,255,255,0.85)"; c.beginPath();
        for (const d of parts) {
          d.p += 0.01 * dt; d.y += d.s * d.r * 0.35 * dt; d.x += Math.sin(d.p) * 0.4 * dpr * dt;
          if (d.y > H + 5) { d.y = -5; d.x = rnd(0, W); }
          c.moveTo(d.x + d.r, d.y); c.arc(d.x, d.y, d.r, 0, 6.28);
        }
        c.fill();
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
      raf = requestAnimationFrame(frame);
    }
    addEventListener("resize", resize);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else if (mode !== "none") { last = 0; raf = requestAnimationFrame(frame); }
    });
    resize();
    return {
      set(m) {
        if (m === mode) return;
        mode = m || "none"; cancelAnimationFrame(raf); c.clearRect(0, 0, W, H);
        if (mode !== "none") { seed(); last = 0; raf = requestAnimationFrame(frame); }
      },
    };
  })();

  // Free photos from Unsplash (unsplash.com/license: free to use, no attribution required)
  const U = (id, w) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;
  // Scene library: free photos from Unsplash, grouped by category. fx = moving effect on top.
  const sceneLib = [
    { cat: "Cozy", items: [
      { name: "Fireside",          id: "1761319914911-71b059a655d8", fx: "embers" },
      { name: "Crackling fire",    id: "1543393470-b2c833b98dce",    fx: "embers" },
      { name: "Stone hearth",      id: "1773847408152-4e06dec54cf4", fx: "embers" },
      { name: "Armchairs by fire", id: "1773847400278-3b409bd5aa76", fx: "embers" },
      { name: "Fire in the dark",  id: "1697834158336-705dbfa2cc9a", fx: "embers" },
      { name: "Fireplace lounge",  id: "1696814543693-31fcf942ccb7" },
      { name: "Forest lounge",     id: "1762545112336-646c69e4888b" },
      { name: "Firepit night",     id: "1579761804843-f997ade7fa35", fx: "embers" },
      { name: "Cozy bedroom",      id: "1541004995602-b3e898709909" },
      { name: "Plant corner",      id: "1499916078039-922301b0eb9b" },
    ] },
    { cat: "Christmas", items: [
      { name: "Christmas living room", id: "1766145366660-a92d5c0efb31" },
      { name: "Reading by the tree",   id: "1701848734617-192d502be55a" },
      { name: "Book & tree lights",    id: "1765723822143-6820604c22cc" },
      { name: "Festive restaurant",    id: "1764276680194-0bcbaa3eb8be" },
      { name: "Christmas trees",       id: "1766391374856-eccaa085b661", fx: "snow" },
      { name: "Snowy string lights",   id: "1768209911426-48cadde4b9c9", fx: "snow" },
      { name: "Hot cocoa",             id: "1607196707151-2db8b71294ba" },
      { name: "Snowy cabin",           id: "1510798831971-661eb04b3739", fx: "snow" },
      { name: "Cabin at night",        id: "1741948924635-13a7ddbc6a05", fx: "snow" },
    ] },
    { cat: "Café", items: [
      { name: "Café lights",       id: "1511081692775-05d0f180a065" },
      { name: "Latte & book",      id: "1542372147193-a7aca54189cd" },
      { name: "Rustic café",       id: "1600093463592-8e36ae95ef56" },
      { name: "Sunlit barista",    id: "1769114474398-a7aef0625ef0" },
      { name: "Coffee bar",        id: "1567880905822-56f8e06fe630" },
      { name: "Morning latte",     id: "1509042239860-f550ce710b93" },
      { name: "Tokyo coffee shop", id: "1612741389124-b659f38b528e" },
      { name: "Rainy window",      id: "1501691223387-dd0500403074", fx: "rain", level: 0.4 },
    ] },
    { cat: "Study", items: [
      { name: "Library lights",    id: "1481627834876-b7833e8f5570" },
      { name: "Old library",       id: "1535905557558-afc4877a26fc" },
      { name: "Bookshelf",         id: "1568667256549-094345857637" },
      { name: "Sunlit library",    id: "1764728671460-34931d8261f5" },
      { name: "Desk with plants",  id: "1775513999069-318837c9b21b" },
      { name: "Wooden desk",       id: "1614624532983-4ce03382d63d" },
    ] },
    { cat: "Nature", items: [
      { name: "Mountain lake",     id: "1465056836041-7f43ac27dcb5" },
      { name: "Dolomites",         id: "1615729947596-a598e5de0ab3" },
      { name: "Golden ridges",     id: "1604223190546-a43e4c7f29d7" },
      { name: "Golden larches",    id: "1508255139162-e1f7b7288ab7" },
      { name: "Autumn path",       id: "1445855743215-296f71d4b49c" },
      { name: "Autumn lake cabin", id: "1759675001595-7b1e5ff997f0" },
      { name: "Misty river",       id: "1759892588920-b449913d0ffd", fx: "fog" },
      { name: "Misty lake",        id: "1473448912268-2022ce9509d8", fx: "fog" },
      { name: "Firefly forest",    id: "1511497584788-876760111969", fx: "fireflies" },
      { name: "Sunlit forest",     id: "1448375240586-882707db888b" },
      { name: "Golden beach",      id: "1507525428034-b723cf961d3e" },
      { name: "Waves",             id: "1475924156734-496f6cac6ec1" },
      { name: "Mount Fuji",        id: "1528164344705-47542687000d" },
      { name: "Cherry blossoms",   id: "1542931287-023b922fa89b" },
    ] },
    { cat: "Night", items: [
      { name: "Aurora forest",     id: "1483347756197-71ef80e95f73", fx: "stars" },
      { name: "Aurora peaks",      id: "1531366936337-7c912a4589a7", fx: "stars" },
      { name: "Lofoten aurora",    id: "1593378026483-2a1fd46a35bd", fx: "snow" },
      { name: "Milky Way",         id: "1488866022504-f2584929ca5f", fx: "stars" },
      { name: "Starry peaks",      id: "1606247357835-d27fe83fc6a3", fx: "stars" },
      { name: "Rainy Tokyo",       id: "1601042879364-f3947d3f9c16", fx: "rain", level: 0.6 },
      { name: "Lantern alley",     id: "1573455494060-c5595004fb6c", fx: "rain", level: 0.35 },
      { name: "City rain",         id: "1511634829096-045a111727eb", fx: "rain", level: 0.8 },
      { name: "City skyline",      id: "1611416457332-946853cc75d6" },
    ] },
  ];
  const allScenes = sceneLib.flatMap((c) => c.items);
  // kept for the ambient scene switcher
  const liveThemes = allScenes.filter((t) => t.fx);
  const photoThemes = allScenes.filter((t) => !t.fx);
  // Your own photos: put images in /images with these names (missing ones are hidden)
  const localPhotos = ["mountains", "lake", "forest", "beach", "city", "room", "cafe", "snow", "desert"]
    .map((n) => ({ name: n[0].toUpperCase() + n.slice(1), file: `images/${n}.jpg` }));

  function themeSrc(key) {
    if (key.startsWith("u:")) return U(key.slice(2), 2400);
    if (key.startsWith("photo:")) return key.slice(6);
    if (key === "custom") return settings.customBg;
    return null;
  }
  function applyBg() {
    const bg = $("#bg");
    const src = themeSrc(settings.theme);
    if (src) {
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
  }
  let themeCat = store.get("themeCat", "Cozy");
  function renderThemes() {
    const tile = (t) =>
      `<button class="theme photo" data-theme="u:${t.id}" data-fx="${t.fx || "none"}" data-level="${t.level ?? ""}" style="background-image:url('${U(t.id, 400)}')"><img src="${U(t.id, 400)}" alt="" hidden onerror="this.parentElement.remove()" />${t.fx ? `<i class="live-badge">LIVE</i>` : ""}<small>${t.name}</small></button>`;
    const cats = [...sceneLib.map((c) => c.cat), "Colors"];
    let html = `<div class="chips">` + cats.map((c) => `<button class="chip ${c === themeCat ? "active" : ""}" data-cat="${c}">${c}</button>`).join("") + `</div>`;
    if (themeCat === "Colors") {
      html += `<div class="theme-grid">` + Object.entries(themes).map(([k, t]) =>
        `<button class="theme" data-theme="${k}" style="background:${t.css}"><small>${t.name}</small></button>`).join("");
      if (settings.customBg) html += `<button class="theme" data-theme="custom" style="background:url('${settings.customBg}') center/cover"><small>Custom</small></button>`;
      html += `</div>`;
    } else {
      const c = sceneLib.find((x) => x.cat === themeCat) || sceneLib[0];
      html += `<div class="theme-grid">` + c.items.map(tile).join("") + `</div>`;
    }
    html += `<div class="local-wrap hidden"><h5>Your photos</h5><div class="theme-grid">` + localPhotos.map((p) =>
      `<button class="theme photo hidden" data-theme="photo:${p.file}" style="background-image:url('${p.file}')"><img src="${p.file}" alt="" hidden onload="this.parentElement.classList.remove('hidden');this.closest('.local-wrap').classList.remove('hidden')" /><small>${p.name}</small></button>`).join("") + `</div></div>`;
    $("#themeGrid").innerHTML = html;
    applyBg();
  }
  $("#themeGrid").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (chip) { themeCat = chip.dataset.cat; store.set("themeCat", themeCat); renderThemes(); }
  });
  $("#themeGrid").addEventListener("click", (e) => {
    const t = e.target.closest(".theme"); if (!t) return;
    settings.theme = t.dataset.theme;
    settings.fx = t.dataset.fx || "none";
    if (t.dataset.level) setRainLevel(+t.dataset.level);
    $("#fxSelect").value = settings.fx;
    saveSettings(); applyBg();
  });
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
  function applyVideo() {
    const id = settings.videoBg && ytId(settings.videoBg);
    $("#bgVideo").innerHTML = id
      ? `<iframe src="https://www.youtube.com/embed/${id}?autoplay=1&mute=1&loop=1&playlist=${id}&controls=0&showinfo=0&modestbranding=1&playsinline=1&rel=0" allow="autoplay; encrypted-media"></iframe>`
      : "";
    $("#videoOff").classList.toggle("hidden", !id);
  }
  $("#videoForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const url = $("#videoInput").value.trim();
    if (!ytId(url)) return toast("Please paste a YouTube video link");
    settings.videoBg = url; saveSettings(); applyVideo();
  });
  $("#videoOff").addEventListener("click", () => { settings.videoBg = null; saveSettings(); applyVideo(); });
  $("#videoInput").value = settings.videoBg || "";
  applyVideo();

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
    if (key === "tags") renderTags();
    if (key === "name" || key === "h24") updateClock();
    if (key === "showQuote") renderQuote();
    if (["focus", "short", "long"].includes(key) && !timer.running && timer.remaining === timer.total) setMode(timer.mode);
    if (key === "notify" && settings.notify && "Notification" in window) {
      Notification.requestPermission().then((p) => { if (p !== "granted") { settings.notify = false; $("#setNotify").checked = false; saveSettings(); toast("Notifications blocked by browser"); } });
    }
  }
  // accent colour for selected buttons
  const accents = {
    white:  ["#ffffff", "#111111", "rgba(255,255,255,.35)"],
    violet: ["#8b5cf6", "#ffffff", "rgba(139,92,246,.55)"],
    blue:   ["#0a84ff", "#ffffff", "rgba(10,132,255,.5)"],
    mint:   ["#30d158", "#06240f", "rgba(48,209,88,.45)"],
    amber:  ["#ffb340", "#2a1600", "rgba(255,179,64,.5)"],
    rose:   ["#ff375f", "#ffffff", "rgba(255,55,95,.5)"],
  };
  function applyAccent() {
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
  bind("#setFocus", "focus", "num");
  bind("#setShort", "short", "num");
  bind("#setLong", "long", "num");
  bind("#setInterval", "interval", "num");
  bind("#set24h", "h24", "check");
  bind("#setAutoStart", "autoStart", "check");
  bind("#setChime", "chime", "check");
  bind("#setQuote", "showQuote", "check");
  bind("#setNotify", "notify", "check");
  bind("#tagsInput", "tags");

  // ---------- panels / dock ----------
  function openPanel(id) {
    const already = $("#" + id).classList.contains("open");
    $$(".panel").forEach((p) => p.classList.remove("open"));
    $$(".cbtn[data-panel]").forEach((b) => b.classList.remove("active"));
    if (!already) {
      $("#" + id).classList.add("open");
      $(`.cbtn[data-panel="${id}"]`).classList.add("active");
      if (id === "statsPanel") renderStats();
      if (id === "tasksPanel") setTimeout(() => $("#taskInput").focus(), 200);
    }
  }
  const closePanels = () => { $$(".panel").forEach((p) => p.classList.remove("open")); $$(".cbtn[data-panel]").forEach((b) => b.classList.remove("active")); };
  $$(".cbtn[data-panel]").forEach((b) => b.addEventListener("click", () => openPanel(b.dataset.panel)));
  $$(".panel .close").forEach((b) => b.addEventListener("click", closePanels));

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
    thumb.style.transform = `translateX(${active.offsetLeft - 4}px)`;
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
    if (v === "ambient") updateSceneName();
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
  function sceneIndex() { return scenes.findIndex((t) => "u:" + t.id === settings.theme); }
  function updateSceneName() {
    const sc = scenes[sceneIndex()];
    let name = sc ? sc.name : (themes[settings.theme]?.name || "Custom");
    $("#sceneName").textContent = name;
  }
  function stepScene(d) {
    let i = sceneIndex();
    i = i < 0 ? 0 : (i + d + scenes.length) % scenes.length;
    const sc = scenes[i];
    settings.theme = "u:" + sc.id;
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
    const k = e.key.toLowerCase();
    if (e.code === "Space") { e.preventDefault(); $("#startBtn").click(); }
    else if (k === "r") setMode(timer.mode);
    else if (k === "t") openPanel("tasksPanel");
    else if (k === "s") openPanel("soundsPanel");
    else if (k === "b") openPanel("themesPanel");
    else if (k === "f") toggleFullscreen();
    else if (k === "n") openPanel("notesPanel");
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

  setView(new URLSearchParams(location.search).has("embed") ? "focus" : store.get("view", "home"));
  window.addEventListener("beforeunload", saveStats);
})();
