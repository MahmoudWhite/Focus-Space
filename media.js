// Runs only inside a music app (YouTube, YouTube Music, Spotify, Apple Music, SoundCloud) when it is shown
// inside focuspace. Never on a normal tab. It tells focuspace what's playing, so the mini player can show
// and control it, and gives YouTube focuspace's glass look.
(() => {
  if (window.top === window) return;
  const anc = location.ancestorOrigins ? [...location.ancestorOrigins] : [];
  const parent = anc[anc.length - 1] || "";
  if (!/^https:\/\/focus-space-o2kk\.onrender\.com$|^http:\/\/localhost(:\d+)?$/.test(parent)) return;
  if (window.parent !== window.top) return; // only the app window itself, not frames inside it
  const host = location.hostname;
  const isYT = host === "www.youtube.com" || host === "m.youtube.com";

  // ---- YouTube: glass look ----
  if (isYT) {
    const html = document.documentElement;
    const keepDark = () => { if (!html.hasAttribute("dark")) html.setAttribute("dark", ""); };
    keepDark(); new MutationObserver(keepDark).observe(html, { attributes: true, attributeFilter: ["dark"] });
    const css = document.createElement("style");
    css.textContent = `
      html, html[dark] { color-scheme: dark;
        --yt-spec-base-background: transparent; --yt-spec-general-background-a: transparent;
        --yt-spec-general-background-b: transparent; --yt-spec-general-background-c: transparent;
        --yt-spec-raised-background: rgba(255,255,255,.06); --yt-spec-menu-background: rgba(28,28,34,.94);
        --yt-spec-additive-background: rgba(255,255,255,.08); --yt-spec-badge-chip-background: rgba(255,255,255,.1);
        --yt-spec-10-percent-layer: rgba(255,255,255,.12); --yt-frosted-glass-desktop: transparent; }
      html, body, ytd-app, #content.ytd-app, ytd-page-manager, ytd-browse, ytd-watch-flexy, ytd-search,
      #masthead-container, ytd-masthead, #background.ytd-masthead, #frosted-glass, #chips-wrapper,
      ytd-feed-filter-chip-bar-renderer, #header.ytd-rich-grid-renderer, tp-yt-app-drawer #contentContainer,
      ytd-mini-guide-renderer, #guide-content, #guide-inner-content, ytd-tabbed-page-header,
      ytd-playlist-header-renderer, ytd-c4-tabbed-header-renderer, #tabs-inner-container, tp-yt-app-header,
      #header.ytd-browse, ytd-two-column-browse-results-renderer { background: transparent !important; background-color: transparent !important; }
      #frosted-glass { display: none !important; }
      ytd-masthead { box-shadow: none !important; }
      #container.ytd-searchbox, #search-icon-legacy, ytd-searchbox #container { background: rgba(255,255,255,.08) !important; border-color: rgba(255,255,255,.12) !important; }
      ytd-playlist-panel-renderer #container, ytd-engagement-panel-section-list-renderer, #description.ytd-watch-metadata,
      ytd-comments-header-renderer, ytd-merch-shelf-renderer { background: rgba(255,255,255,.05) !important; border-color: rgba(255,255,255,.08) !important; }
      ytd-thumbnail #thumbnail, ytd-thumbnail img, .yt-core-image { border-radius: 14px !important; }
      #player-container-outer, #player.ytd-watch-flexy, .html5-video-player { border-radius: 16px; overflow: hidden; }
    `;
    (document.head || html).appendChild(css);
  }

  // ---- no scrollbars (scrolling still works) ----
  const noBars = document.createElement("style");
  noBars.textContent = `*{scrollbar-width:none!important}*::-webkit-scrollbar{display:none!important;width:0!important;height:0!important}`;
  (document.head || document.documentElement).appendChild(noBars);

  // ---- helpers ----
  const send = (msg) => window.parent.postMessage(msg, parent);
  let ver = ""; try { ver = chrome.runtime.getManifest().version; } catch {}
  send({ type: "focuspace-yt-hello", version: ver });
  let lastClick = 0;
  addEventListener("pointerdown", () => { lastClick = Date.now(); }, true);
  addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") lastClick = Date.now(); }, true);
  // find elements, including inside open shadow roots (Apple Music uses those)
  function deepAll(sel, root = document, out = []) {
    root.querySelectorAll(sel).forEach((el) => out.push(el));
    root.querySelectorAll("*").forEach((el) => { if (el.shadowRoot) deepAll(sel, el.shadowRoot, out); });
    return out;
  }
  const visible = (el) => !!(el && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  let cachedMedia = null, lastScan = 0;
  document.addEventListener("play", (e) => { if (e.target instanceof HTMLMediaElement) cachedMedia = e.target; }, true);
  function media() {
    if (cachedMedia && cachedMedia.isConnected && (!cachedMedia.paused || Date.now() - lastScan < 4000)) return cachedMedia;
    const quick = [...document.querySelectorAll("video, audio")];
    let els = quick;
    if (!quick.length && Date.now() - lastScan > 3000) els = deepAll("video, audio"); // shadow roots: look rarely
    lastScan = Date.now();
    cachedMedia = els.find((m) => !m.paused) || els.find((m) => m.currentSrc || m.src) || cachedMedia || null;
    return cachedMedia;
  }
  const text = (sel) => (document.querySelector(sel)?.textContent || "").trim();
  function button(kind) {
    const sel = {
      "open.spotify.com": { toggle: '[data-testid="control-button-playpause"]', next: '[data-testid="control-button-skip-forward"]', prev: '[data-testid="control-button-skip-back"]' },
      "soundcloud.com": { toggle: ".playControl", next: ".skipControl__next", prev: ".skipControl__previous" },
      "music.youtube.com": { toggle: "#play-pause-button", next: ".next-button", prev: ".previous-button" },
    }[host]?.[kind];
    if (sel) { const el = document.querySelector(sel); if (el) return el; }
    const re = { toggle: /^(play|pause)\b/i, next: /^(next|skip (to )?(the )?next|skip forward|next track)/i, prev: /^(previous|skip (to )?(the )?previous|skip back|previous track)/i }[kind];
    return deepAll("button, [role=button]").find((b) => re.test((b.getAttribute("aria-label") || b.title || "").trim()) && visible(b)) || null;
  }

  // ---- now playing → focuspace ----
  let lastJson = "", lastKey = "", lastTime = 0;
  function state() {
    const m = media();
    const ms = navigator.mediaSession;
    const md = ms && ms.metadata;
    let id = "", title = "", channel = "", art = "";
    if (isYT) {
      const q = new URLSearchParams(location.search);
      id = location.pathname === "/watch" ? q.get("v") || "" : "";
      if (!id && document.querySelector("ytd-miniplayer[active]")) id = lastKey;
      title = text("ytd-watch-metadata h1 yt-formatted-string") || text("h1.ytd-watch-metadata") || (document.title || "").replace(/^\(\d+\)\s*/, "").replace(/ - YouTube$/, "");
      channel = text("ytd-watch-metadata ytd-channel-name a") || text("#owner #channel-name a");
      if (!id || !m || !(m.currentSrc || m.src)) return { has: false };
    } else {
      if (md && md.title) {
        title = md.title; channel = [md.artist, md.album].filter(Boolean)[0] || "";
        const a = [...(md.artwork || [])].sort((x, y) => (parseInt(y.sizes) || 0) - (parseInt(x.sizes) || 0));
        art = (a.find((x) => (parseInt(x.sizes) || 0) <= 512) || a[0] || {}).src || "";
      }
      if (!title) return { has: false };
    }
    const playing = ms && ms.playbackState === "playing" ? true : ms && ms.playbackState === "paused" ? false : !!(m && !m.paused);
    return {
      has: true, v: id, title, channel, art, paused: !playing, ended: !!(m && m.ended),
      volume: m ? Math.round(m.volume * 100) : null, muted: m ? m.muted : false,
    };
  }
  function report(force) {
    const st = { type: "focuspace-yt-state", ...state() };
    if (!st.has) { if (lastJson !== "none") { lastJson = "none"; send({ type: "focuspace-yt-state", has: false }); } return; }
    const key = st.v || st.title;
    if (key !== lastKey && !st.paused) { lastKey = key; send({ type: "focuspace-yt-started", v: st.v, byClick: Date.now() - lastClick < 5000 }); }
    const json = JSON.stringify(st), now = Date.now();
    if (force || json !== lastJson || (!st.paused && now - lastTime > 1000)) { lastJson = json; lastTime = now; send(st); }
  }
  ["play", "pause", "volumechange", "loadeddata", "ended"].forEach((ev) => document.addEventListener(ev, () => setTimeout(() => report(true), 60), true));
  setInterval(report, 600);

  // ---- focuspace mini player → the app ----
  window.addEventListener("message", (e) => {
    if (e.origin !== parent || !e.data || e.data.type !== "focuspace-yt-cmd") return;
    const c = e.data.cmd, m = media();
    const click = (k) => { const b = button(k); if (b) { b.click(); return true; } return false; };
    if (c === "toggle") { if (isYT && m) m.paused ? m.play() : m.pause(); else if (!click("toggle") && m) m.paused ? m.play() : m.pause(); }
    else if (c === "pause") { if (isYT && m) m.pause(); else if (state().paused === false) { if (!click("toggle") && m) m.pause(); } }
    else if (c === "play") { if (m && m.paused) (isYT ? m.play() : (click("toggle") || m.play())); }
    else if (c === "next") { if (isYT) document.querySelector(".ytp-next-button")?.click(); else click("next"); }
    else if (c === "prev") { if (isYT) { if (m && m.currentTime > 4) m.currentTime = 0; else history.back(); } else click("prev"); }
    else if (c === "volume" && m) { const n = Math.max(0, Math.min(100, +e.data.value || 0)); m.volume = n / 100; m.muted = n === 0; }
    else if (c === "seek" && m && isFinite(e.data.value)) m.currentTime = e.data.value;
    else if (c === "back") history.back();
    else if (c === "fwd") history.forward();
    else if (c === "state") { send({ type: "focuspace-yt-hello", version: ver }); report(true); }
    setTimeout(() => report(true), 250);
  });
})();
