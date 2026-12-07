// focuspace: drawn, animated lofi-style scenes (original art, made in code; works offline)
(() => {
  // small seeded random, so every scene looks the same each time
  const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const f = (n) => Math.round(n * 10) / 10;

  // rain streaks in one 120px-high tile, repeated; moving the group by exactly one tile loops without a jump
  function rain(p, x, y, w, h, dens, col, seed) {
    const r = rng(seed); let lines = "";
    const tiles = Math.ceil(h / 120) + 2;
    const tile = [];
    for (let i = 0; i < dens; i++) tile.push([f(r() * (w + 60)), f(r() * 120), f(14 + r() * 22)]);
    for (let t = -1; t < tiles - 1; t++) tile.forEach(([lx, ly, len]) => { lines += `<path d="M${f(x + lx)} ${f(y + ly + t * 120)}l-6 ${len}"/>`; });
    return `<g class="${p}rain" stroke="${col}" stroke-width="1.6" stroke-linecap="round">${lines}</g>`;
  }
  // snowflakes in a 200px tile, repeated
  function snow(p, x, y, w, h, dens, seed) {
    const r = rng(seed); let dots = "";
    const tiles = Math.ceil(h / 200) + 2, tile = [];
    for (let i = 0; i < dens; i++) tile.push([f(r() * w), f(r() * 200), f(1.2 + r() * 2.6), f(0.5 + r() * 0.5)]);
    for (let t = -1; t < tiles - 1; t++) tile.forEach(([sx, sy, rad, o]) => { dots += `<circle cx="${f(x + sx)}" cy="${f(y + sy + t * 200)}" r="${rad}" opacity="${o}"/>`; });
    return `<g class="${p}snow" fill="#fff">${dots}</g>`;
  }
  // a row of buildings with lit windows that softly twinkle
  function city(p, x0, x1, base, minH, maxH, body, lit, seed, scale = 1) {
    const r = rng(seed); let out = "", x = x0;
    while (x < x1) {
      const w = (50 + r() * 90) * scale, h = minH + r() * (maxH - minH);
      out += `<rect x="${f(x)}" y="${f(base - h)}" width="${f(w)}" height="${f(h + 4)}" fill="${body}"/>`;
      if (r() > 0.6) out += `<rect x="${f(x + w * 0.4)}" y="${f(base - h - 18 * scale)}" width="${f(3 * scale)}" height="${f(18 * scale)}" fill="${body}"/>`;
      const cw = 7 * scale, ch = 9 * scale, gx = 14 * scale, gy = 18 * scale;
      for (let wy = base - h + 12 * scale; wy < base - 14 * scale; wy += gy)
        for (let wx = x + 9 * scale; wx < x + w - 12 * scale; wx += gx)
          if (r() > 0.62) out += `<rect class="${p}win" style="animation-delay:${f(-r() * 9)}s;animation-duration:${f(5 + r() * 9)}s" x="${f(wx)}" y="${f(wy)}" width="${f(cw)}" height="${f(ch)}" rx="1" fill="${lit}"/>`;
      x += w + (r() * 10 - 2) * scale;
    }
    return out;
  }
  const steam = (p, x, y, s = 1) => `<g class="${p}steam" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="${3 * s}" stroke-linecap="round">
    <path class="${p}s1" d="M${x} ${y}c${-8 * s} ${-12 * s} ${8 * s} ${-22 * s} 0 ${-36 * s}c${-8 * s} ${-12 * s} ${6 * s} ${-20 * s} 0 ${-30 * s}"/>
    <path class="${p}s2" d="M${x + 14 * s} ${y}c${-8 * s} ${-12 * s} ${8 * s} ${-22 * s} 0 ${-36 * s}c${-8 * s} ${-12 * s} ${6 * s} ${-20 * s} 0 ${-30 * s}"/></g>`;
  const commonCss = (p) => `
    .${p}rain{animation:${p}fall .55s linear infinite}
    @keyframes ${p}fall{from{transform:translate(0,0)}to{transform:translate(-20px,120px)}}
    .${p}snow{animation:${p}snowfall 9s linear infinite}
    @keyframes ${p}snowfall{from{transform:translate(0,0)}to{transform:translate(18px,200px)}}
    .${p}win{animation:${p}tw 8s ease-in-out infinite}
    @keyframes ${p}tw{0%,100%{opacity:1}45%{opacity:1}50%{opacity:.25}55%{opacity:1}}
    .${p}steam path{transform-box:fill-box;transform-origin:50% 100%;animation:${p}rise 3.6s ease-in-out infinite;opacity:0}
    .${p}s2{animation-delay:-1.8s!important}
    @keyframes ${p}rise{0%{opacity:0;transform:translateY(8px) scaleX(.8)}35%{opacity:.8}100%{opacity:0;transform:translateY(-26px) scaleX(1.25)}}
    .${p}sway{transform-box:fill-box;transform-origin:50% 0%;animation:${p}sw 6s ease-in-out infinite alternate}
    @keyframes ${p}sw{from{transform:rotate(-1.6deg)}to{transform:rotate(1.6deg)}}
    .${p}leaf{transform-box:fill-box;transform-origin:50% 100%;animation:${p}lf 5s ease-in-out infinite alternate}
    @keyframes ${p}lf{from{transform:rotate(-3deg)}to{transform:rotate(3deg)}}
    .${p}glow{animation:${p}gl 4s ease-in-out infinite alternate}
    @keyframes ${p}gl{from{opacity:.85}to{opacity:1}}
    .${p}twk{animation:${p}twk 2.4s ease-in-out infinite alternate}
    @keyframes ${p}twk{from{opacity:.35}to{opacity:1}}
    .${p}tail{transform-box:fill-box;transform-origin:0% 100%;animation:${p}tail 3.2s ease-in-out infinite alternate}
    @keyframes ${p}tail{from{transform:rotate(-10deg)}to{transform:rotate(14deg)}}
    .${p}flame{transform-box:fill-box;transform-origin:50% 100%;animation:${p}fl .9s ease-in-out infinite alternate}
    @keyframes ${p}fl{0%{transform:scale(1,1) skewX(0)}50%{transform:scale(.92,1.08) skewX(3deg)}100%{transform:scale(1.04,.94) skewX(-2deg)}}
    .${p}drift{animation:${p}dr 90s linear infinite}
    @keyframes ${p}dr{from{transform:translateX(-200px)}to{transform:translateX(200px)}}
    .${p}bird{animation:${p}bd 40s linear infinite}
    @keyframes ${p}bd{from{transform:translate(-300px,40px)}to{transform:translate(1900px,-60px)}}
    @media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
  const wrap = (p, defs, css, body) =>
    `<svg class="art-svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><defs>${defs}</defs><style>${commonCss(p)}${css}</style>${body}</svg>`;

  // ---------------- 1. Rainy night desk ----------------
  function nightDesk(p) {
    const defs = `
      <linearGradient id="${p}wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#191a36"/><stop offset="1" stop-color="#2b2350"/></linearGradient>
      <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b0f2c"/><stop offset=".6" stop-color="#2a2a5e"/><stop offset="1" stop-color="#6b3f74"/></linearGradient>
      <radialGradient id="${p}moon"><stop offset="0" stop-color="#fff3cf" stop-opacity=".55"/><stop offset="1" stop-color="#fff3cf" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}lamp" cx=".5" cy="0" r="1"><stop offset="0" stop-color="#ffcf7a" stop-opacity=".55"/><stop offset="1" stop-color="#ffcf7a" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}pool"><stop offset="0" stop-color="#ffb963" stop-opacity=".45"/><stop offset="1" stop-color="#ffb963" stop-opacity="0"/></radialGradient>
      <linearGradient id="${p}desk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3048"/><stop offset="1" stop-color="#2a1c30"/></linearGradient>
      <radialGradient id="${p}screen"><stop offset="0" stop-color="#9ec0ff" stop-opacity=".35"/><stop offset="1" stop-color="#9ec0ff" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
      <clipPath id="${p}win"><rect x="520" y="100" width="600" height="480" rx="6"/></clipPath>`;
    const r = rng(7); let stars = "";
    for (let i = 0; i < 40; i++) stars += `<circle class="${p}twk" style="animation-delay:${f(-r() * 3)}s" cx="${f(520 + r() * 600)}" cy="${f(100 + r() * 200)}" r="${f(0.8 + r() * 1.4)}" fill="#fff"/>`;
    const body = `
      <rect width="1600" height="900" fill="url(#${p}wall)"/>
      <!-- poster & shelf -->
      <rect x="190" y="150" width="190" height="250" rx="6" fill="#3a2f5e"/><rect x="205" y="165" width="160" height="220" rx="3" fill="#e07a9b" opacity=".55"/>
      <circle cx="285" cy="250" r="46" fill="#ffd27a" opacity=".7"/><path d="M205 385l60-70 40 40 30-30 30 60z" fill="#2b2350" opacity=".7"/>
      <rect x="1230" y="250" width="240" height="12" rx="3" fill="#3d2c4a"/>
      <rect x="1250" y="196" width="18" height="54" fill="#8c6bd6"/><rect x="1270" y="206" width="14" height="44" fill="#e07a9b"/><rect x="1286" y="190" width="20" height="60" fill="#5fb3a1"/><rect x="1308" y="212" width="16" height="38" rx="2" fill="#f2c46d" transform="rotate(12 1316 231)"/>
      <path d="M1400 250c-10-40 30-46 26-6" fill="#4f9c75"/><rect x="1388" y="226" width="38" height="24" rx="5" fill="#c86f5a"/>
      <g class="${p}leaf"><path d="M1405 226c-20-30-6-56 10-60 6 22-2 44-10 60z" fill="#5fb37c"/><path d="M1410 226c14-28 40-30 46-22-10 18-30 24-46 22z" fill="#4f9c75"/></g>
      <!-- window -->
      <rect x="500" y="80" width="640" height="520" rx="12" fill="#14132a"/>
      <g clip-path="url(#${p}win)">
        <rect x="520" y="100" width="600" height="480" fill="url(#${p}sky)"/>
        ${stars}
        <circle cx="960" cy="190" r="110" fill="url(#${p}moon)"/><circle cx="960" cy="190" r="34" fill="#fff1cc"/>
        ${city(p, 500, 1140, 600, 120, 260, "#161735", "#ffd27a", 11, 0.9)}
        ${city(p, 480, 1140, 600, 40, 130, "#0f1028", "#ffb45e", 23, 1.1)}
        ${rain(p, 500, 60, 640, 560, 55, "rgba(190,210,255,.35)", 5)}
      </g>
      <rect x="815" y="100" width="10" height="480" fill="#14132a"/><rect x="520" y="330" width="600" height="9" fill="#14132a"/>
      <rect x="480" y="596" width="680" height="22" rx="4" fill="#2a2246"/>
      <!-- cat on the sill -->
      <g transform="translate(1030 520)">
        <path class="${p}tail" d="M58 70c30 4 44-14 40-36" fill="none" stroke="#0d0c1c" stroke-width="10" stroke-linecap="round"/>
        <ellipse cx="34" cy="50" rx="34" ry="28" fill="#0d0c1c"/><circle cx="20" cy="18" r="18" fill="#0d0c1c"/>
        <path d="M6 8l2-20 12 12zM24 4l10-16 4 20z" fill="#0d0c1c"/>
      </g>
      <!-- lamp light -->
      <path d="M210 470L60 900h520z" fill="url(#${p}lamp)" class="${p}glow"/>
      <ellipse cx="300" cy="720" rx="360" ry="90" fill="url(#${p}pool)" class="${p}glow"/>
      <!-- desk -->
      <rect x="0" y="690" width="1600" height="210" fill="url(#${p}desk)"/><rect x="0" y="682" width="1600" height="14" fill="#5a3b58"/>
      <!-- lamp -->
      <rect x="180" y="672" width="90" height="14" rx="6" fill="#d9a05b"/>
      <path d="M225 672L180 520l80-60" fill="none" stroke="#d9a05b" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M232 448l74 30-30 50-76-26z" fill="#e9b46a"/><ellipse cx="236" cy="512" rx="26" ry="7" fill="#fff2c4" transform="rotate(24 236 512)"/>
      <!-- laptop -->
      <ellipse cx="800" cy="600" rx="260" ry="120" fill="url(#${p}screen)"/>
      <path d="M660 680l26-150h260l26 150z" fill="#26243f"/><path d="M676 670l22-128h236l22 128z" fill="#6f8fd9" opacity=".85"/>
      <path d="M700 560h160M700 584h200M700 608h120M700 632h180" stroke="#cfe0ff" stroke-width="7" stroke-linecap="round" opacity=".5"/>
      <rect x="610" y="676" width="420" height="16" rx="6" fill="#3a3858"/>
      <!-- books -->
      <rect x="1080" y="640" width="190" height="22" rx="4" fill="#8c6bd6"/><rect x="1092" y="618" width="170" height="22" rx="4" fill="#e07a9b"/><rect x="1072" y="662" width="210" height="22" rx="4" fill="#5fb3a1"/>
      <!-- mug -->
      <rect x="1340" y="608" width="70" height="76" rx="12" fill="#f2e6d8"/><path d="M1410 626c30 0 30 40 0 40" fill="none" stroke="#f2e6d8" stroke-width="10"/>
      <rect x="1346" y="614" width="58" height="10" rx="5" fill="#6a3b2a"/>
      ${steam(p, 1362, 596)}
      <!-- plant -->
      <rect x="440" y="626" width="70" height="60" rx="8" fill="#c86f5a"/>
      <g class="${p}leaf"><path d="M474 626c-40-40-30-90 0-110 20 40 14 80 0 110z" fill="#5fb37c"/></g>
      <g class="${p}leaf" style="animation-delay:-2s"><path d="M478 628c10-50 50-70 70-60-10 40-40 58-70 60z" fill="#4f9c75"/></g>
      <g class="${p}leaf" style="animation-delay:-1s"><path d="M470 630c-20-40-60-50-76-40 14 30 44 42 76 40z" fill="#67c08a"/></g>
      <rect width="1600" height="900" fill="url(#${p}vig)"/>`;
    return wrap(p, defs, "", body);
  }

  // ---------------- 2. Lofi café on a rainy day ----------------
  function cafe(p) {
    const defs = `
      <linearGradient id="${p}wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a221d"/><stop offset="1" stop-color="#57352a"/></linearGradient>
      <linearGradient id="${p}out" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2b4a"/><stop offset=".7" stop-color="#3b5578"/><stop offset="1" stop-color="#5d6f8a"/></linearGradient>
      <radialGradient id="${p}bulb"><stop offset="0" stop-color="#ffd68a" stop-opacity=".7"/><stop offset="1" stop-color="#ffd68a" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}street"><stop offset="0" stop-color="#ffcf80" stop-opacity=".6"/><stop offset="1" stop-color="#ffcf80" stop-opacity="0"/></radialGradient>
      <linearGradient id="${p}wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a5a3b"/><stop offset="1" stop-color="#5a3825"/></linearGradient>
      <radialGradient id="${p}vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>
      <clipPath id="${p}win"><rect x="160" y="120" width="1280" height="440"/></clipPath>`;
    const lamp = (x, len, d) => `<g class="${p}sway" style="animation-delay:${d}s"><line x1="${x}" y1="0" x2="${x}" y2="${len}" stroke="#1a100c" stroke-width="3"/>
      <circle cx="${x}" cy="${len + 40}" r="120" fill="url(#${p}bulb)"/>
      <path d="M${x - 34} ${len + 34}l14-34h40l14 34z" fill="#2c4a3e"/><circle cx="${x}" cy="${len + 38}" r="9" fill="#fff0c2"/></g>`;
    const body = `
      <rect width="1600" height="900" fill="url(#${p}wall)"/>
      <!-- big front window with the rainy street -->
      <rect x="140" y="100" width="1320" height="480" rx="10" fill="#22140f"/>
      <g clip-path="url(#${p}win)">
        <rect x="160" y="120" width="1280" height="440" fill="url(#${p}out)"/>
        ${city(p, 140, 1460, 520, 140, 300, "#22304a", "#ffcf80", 31, 1)}
        <rect x="160" y="520" width="1280" height="40" fill="#2b3346"/>
        <circle cx="420" cy="380" r="70" fill="url(#${p}street)"/><rect x="417" y="380" width="6" height="140" fill="#141a26"/><circle cx="420" cy="378" r="9" fill="#ffe2a8"/>
        <circle cx="1120" cy="380" r="70" fill="url(#${p}street)"/><rect x="1117" y="380" width="6" height="140" fill="#141a26"/><circle cx="1120" cy="378" r="9" fill="#ffe2a8"/>
        <!-- someone with an umbrella -->
        <g transform="translate(760 430)"><path d="M-40 10a40 26 0 0 1 80 0z" fill="#e07a9b"/><line x1="0" y1="10" x2="0" y2="40" stroke="#111" stroke-width="3"/><rect x="-10" y="22" width="20" height="60" rx="8" fill="#121826"/></g>
        ${rain(p, 140, 80, 1320, 520, 110, "rgba(200,220,255,.4)", 9)}
      </g>
      <rect x="575" y="120" width="12" height="440" fill="#22140f"/><rect x="1013" y="120" width="12" height="440" fill="#22140f"/>
      <!-- painted name on the glass -->
      <text x="800" y="200" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="54" fill="#f6d9a8" opacity=".85">the little café</text>
      <!-- hanging lamps -->
      ${lamp(360, 60, -1)}${lamp(800, 40, -3)}${lamp(1240, 70, -2)}
      <!-- counter -->
      <rect x="0" y="640" width="1600" height="260" fill="url(#${p}wood)"/><rect x="0" y="626" width="1600" height="20" rx="4" fill="#a87350"/>
      <path d="M0 700h1600M0 780h1600" stroke="#4a2e1f" stroke-width="3" opacity=".6"/>
      <!-- espresso machine -->
      <rect x="230" y="500" width="230" height="126" rx="12" fill="#b9bcc4"/><rect x="230" y="500" width="230" height="22" rx="10" fill="#d8dbe2"/>
      <rect x="262" y="560" width="40" height="18" rx="4" fill="#3b3d44"/><rect x="390" y="560" width="40" height="18" rx="4" fill="#3b3d44"/>
      <circle cx="345" cy="550" r="18" fill="#e9ecf2"/><circle cx="345" cy="550" r="6" fill="#d05a4a"/>
      <rect x="268" y="590" width="28" height="30" rx="4" fill="#f2e6d8"/>${steam(p, 282, 586, 0.7)}
      <!-- cups -->
      <ellipse cx="700" cy="630" rx="58" ry="12" fill="#efe4d6"/><rect x="668" y="580" width="64" height="48" rx="10" fill="#f6ede2"/>
      <path d="M732 592c22 0 22 28 0 28" fill="none" stroke="#f6ede2" stroke-width="8"/>${steam(p, 690, 572, 0.85)}
      <ellipse cx="880" cy="630" rx="52" ry="11" fill="#efe4d6"/><rect x="852" y="588" width="56" height="40" rx="10" fill="#e07a9b"/>
      <!-- cake dome -->
      <path d="M1050 626a80 80 0 0 1 160 0z" fill="rgba(255,255,255,.18)" stroke="rgba(255,255,255,.4)" stroke-width="2"/>
      <rect x="1086" y="590" width="88" height="36" rx="4" fill="#f2c46d"/><rect x="1086" y="590" width="88" height="10" rx="4" fill="#fff3e0"/><circle cx="1130" cy="584" r="7" fill="#d0414f"/>
      <!-- plant & menu jar -->
      <rect x="1330" y="572" width="60" height="56" rx="8" fill="#c86f5a"/>
      <g class="${p}leaf"><path d="M1360 574c-30-36-20-78 0-90 16 32 10 66 0 90z" fill="#5fb37c"/></g>
      <g class="${p}leaf" style="animation-delay:-2.5s"><path d="M1362 576c10-40 40-54 56-46-8 32-32 46-56 46z" fill="#4f9c75"/></g>
      <rect width="1600" height="900" fill="url(#${p}vig)"/>`;
    return wrap(p, defs, "", body);
  }

  // ---------------- 3. Sunset bedroom with fairy lights ----------------
  function sunsetRoom(p) {
    const defs = `
      <linearGradient id="${p}wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1f40"/><stop offset="1" stop-color="#432c54"/></linearGradient>
      <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6d58c9"/><stop offset=".45" stop-color="#f08bb0"/><stop offset=".8" stop-color="#ffb38a"/><stop offset="1" stop-color="#ffd59a"/></linearGradient>
      <radialGradient id="${p}sun"><stop offset="0" stop-color="#fff2c9" stop-opacity=".9"/><stop offset="1" stop-color="#ffb38a" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}bulb"><stop offset="0" stop-color="#ffd98a" stop-opacity=".85"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}warm" cx=".3" cy=".3" r=".8"><stop offset="0" stop-color="#ff9fb8" stop-opacity=".25"/><stop offset="1" stop-color="#ff9fb8" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>
      <clipPath id="${p}win"><rect x="560" y="140" width="560" height="420" rx="8"/></clipPath>`;
    // fairy lights along a sagging string
    let bulbs = "", d = "M80 90";
    for (let i = 0; i < 4; i++) { const x0 = 80 + i * 360; d += ` Q${x0 + 180} 200 ${x0 + 360} 90`; }
    const r = rng(41);
    for (let i = 0; i <= 32; i++) {
      const t = i / 32, seg = Math.min(3, Math.floor(t * 4)), lt = t * 4 - seg;
      const x = 80 + seg * 360 + lt * 360, y = 90 + 220 * lt * (1 - lt);
      const c = ["#ffd98a", "#ff9fb8", "#a8e6ff", "#c5b3ff"][i % 4];
      bulbs += `<g class="${p}twk" style="animation-delay:${f(-r() * 2.4)}s"><circle cx="${f(x)}" cy="${f(y + 8)}" r="22" fill="url(#${p}bulb)"/><circle cx="${f(x)}" cy="${f(y + 8)}" r="6" fill="${c}"/></g>`;
    }
    const body = `
      <rect width="1600" height="900" fill="url(#${p}wall)"/>
      <rect width="1600" height="900" fill="url(#${p}warm)"/>
      <!-- window with the sunset -->
      <rect x="540" y="120" width="600" height="460" rx="12" fill="#1f1530"/>
      <g clip-path="url(#${p}win)">
        <rect x="560" y="140" width="560" height="420" fill="url(#${p}sky)"/>
        <circle cx="840" cy="470" r="170" fill="url(#${p}sun)"/><circle cx="840" cy="470" r="52" fill="#fff0c4"/>
        <g class="${p}drift"><ellipse cx="700" cy="260" rx="90" ry="18" fill="#ffd1dc" opacity=".55"/><ellipse cx="980" cy="220" rx="70" ry="14" fill="#ffe1c9" opacity=".5"/><ellipse cx="860" cy="320" rx="60" ry="10" fill="#ffd1dc" opacity=".4"/></g>
        <path d="M560 500q120-60 240-10t320-30v100H560z" fill="#7a4f8f"/><path d="M560 530q160-40 300 0t260-20v50H560z" fill="#56386e"/>
        <g class="${p}bird" fill="none" stroke="#3b2a55" stroke-width="3" stroke-linecap="round"><path d="M600 260q8-8 16 0q8-8 16 0"/><path d="M640 280q6-6 12 0q6-6 12 0"/></g>
      </g>
      <rect x="834" y="140" width="12" height="420" fill="#1f1530"/><rect x="560" y="344" width="560" height="10" fill="#1f1530"/>
      <!-- curtains -->
      <path d="M500 100c40 160-20 320 30 500h-80c-30-180 20-340-10-500z" fill="#e07a9b" opacity=".75"/>
      <path d="M1180 100c-40 160 20 320-30 500h80c30-180-20-340 10-500z" fill="#e07a9b" opacity=".75"/>
      <rect x="430" y="92" width="820" height="10" rx="5" fill="#b06a8a"/>
      <!-- fairy lights -->
      <path d="${d}" fill="none" stroke="#2a1d38" stroke-width="2.5"/>${bulbs}
      <!-- posters -->
      <rect x="170" y="230" width="150" height="200" rx="6" fill="#ffd59a" opacity=".85"/><circle cx="245" cy="310" r="40" fill="#f08bb0"/><rect x="190" y="380" width="110" height="10" rx="5" fill="#6d58c9"/>
      <rect x="1320" y="240" width="130" height="170" rx="6" fill="#a8e6ff" opacity=".7"/><path d="M1330 400l40-60 30 40 20-24 20 44z" fill="#6d58c9"/>
      <!-- bed -->
      <rect x="0" y="640" width="1600" height="260" fill="#2a1d38"/>
      <rect x="60" y="600" width="900" height="200" rx="26" fill="#f3d9e6"/>
      <path d="M60 680c180-30 420 40 900-10v130H60z" fill="#c5b3ff"/>
      <path d="M60 700c200-20 420 36 900-6" fill="none" stroke="#a796e8" stroke-width="6"/>
      <rect x="100" y="560" width="220" height="80" rx="34" fill="#fff4f8"/><rect x="330" y="574" width="190" height="66" rx="30" fill="#ffd1dc"/>
      <rect x="40" y="520" width="30" height="300" rx="10" fill="#6b4a5e"/>
      <!-- bedside table, lamp, plant -->
      <rect x="1060" y="640" width="200" height="160" rx="12" fill="#6b4a5e"/>
      <path d="M1110 640l14-80h52l14 80z" fill="#ffd59a" class="${p}glow"/><rect x="1144" y="560" width="12" height="20" fill="#6b4a5e"/>
      <circle cx="1150" cy="600" r="120" fill="url(#${p}bulb)" opacity=".5" class="${p}glow"/>
      <rect x="1360" y="660" width="90" height="90" rx="12" fill="#c86f5a"/>
      <g class="${p}leaf"><path d="M1405 660c-50-50-40-120 0-140 24 50 16 100 0 140z" fill="#5fb37c"/></g>
      <g class="${p}leaf" style="animation-delay:-2s"><path d="M1408 664c14-60 60-84 86-72-12 48-50 70-86 72z" fill="#4f9c75"/></g>
      <g class="${p}leaf" style="animation-delay:-3.5s"><path d="M1400 666c-24-50-74-62-94-50 18 38 54 52 94 50z" fill="#67c08a"/></g>
      <rect width="1600" height="900" fill="url(#${p}vig)"/>`;
    return wrap(p, defs, "", body);
  }

  // ---------------- 4. Snowy cabin window ----------------
  function snowyCabin(p) {
    const defs = `
      <linearGradient id="${p}wall" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3b2418"/><stop offset="1" stop-color="#2a1a12"/></linearGradient>
      <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1730"/><stop offset=".7" stop-color="#22406a"/><stop offset="1" stop-color="#4a6c94"/></linearGradient>
      <radialGradient id="${p}fire" cx="0" cy=".7" r="1"><stop offset="0" stop-color="#ff8a3d" stop-opacity=".55"/><stop offset="1" stop-color="#ff8a3d" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}candle"><stop offset="0" stop-color="#ffc66b" stop-opacity=".7"/><stop offset="1" stop-color="#ffc66b" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}cabin"><stop offset="0" stop-color="#ffcf80" stop-opacity=".8"/><stop offset="1" stop-color="#ffcf80" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
      <clipPath id="${p}win"><rect x="460" y="110" width="680" height="470" rx="6"/></clipPath>`;
    let planks = "";
    for (let y = 0; y < 900; y += 64) planks += `<rect x="0" y="${y}" width="1600" height="60" fill="url(#${p}wall)"/><rect x="0" y="${y + 60}" width="1600" height="4" fill="#1c110b"/>`;
    const tree = (x, y, s) => `<path d="M${x} ${y - 120 * s}l${46 * s} ${80 * s}h${-22 * s}l${40 * s} ${60 * s}h${-128 * s}l${40 * s} ${-60 * s}h${-22 * s}z" fill="#0f2233"/><path d="M${x} ${y - 120 * s}l${16 * s} ${28 * s}h${-32 * s}z" fill="#e8f1ff"/>`;
    const r = rng(77); let trees = "";
    for (let i = 0; i < 9; i++) trees += tree(f(480 + i * 80 + r() * 30), f(520 + r() * 30), f(0.6 + r() * 0.5));
    const body = `
      ${planks}
      <rect width="700" height="900" fill="url(#${p}fire)" class="${p}glow"/>
      <!-- window -->
      <rect x="440" y="90" width="720" height="510" rx="10" fill="#1c110b"/>
      <g clip-path="url(#${p}win)">
        <rect x="460" y="110" width="680" height="470" fill="url(#${p}sky)"/>
        <circle cx="1010" cy="200" r="30" fill="#f3f0ff" opacity=".9"/>
        <path d="M460 470q170-70 340-20t340-30v160H460z" fill="#cfdcf0"/>
        <path d="M460 520q200-40 380 0t300-10v70H460z" fill="#e8f1ff"/>
        ${trees}
        <circle cx="1050" cy="460" r="40" fill="url(#${p}cabin)"/><rect x="1030" y="448" width="40" height="30" fill="#2a1a12"/><path d="M1024 450l26-22 26 22z" fill="#e8f1ff"/><rect x="1043" y="458" width="12" height="10" fill="#ffd27a"/>
        ${snow(p, 440, 60, 720, 560, 70, 3)}
      </g>
      <rect x="795" y="110" width="10" height="470" fill="#1c110b"/><rect x="460" y="340" width="680" height="9" fill="#1c110b"/>
      <!-- snow on the frame corners -->
      <path d="M460 580q60-14 120 0t120-4 120 4 120-2 120 2 80 0v8H460z" fill="#e8f1ff" opacity=".7"/>
      <!-- sill -->
      <rect x="400" y="596" width="800" height="26" rx="4" fill="#5a3825"/>
      <!-- candles -->
      <circle cx="560" cy="540" r="90" fill="url(#${p}candle)" class="${p}glow"/>
      <rect x="540" y="540" width="40" height="56" rx="4" fill="#f2e6d8"/><path class="${p}flame" d="M560 508c-10 14-10 26 0 30 10-4 10-16 0-30z" fill="#ffcf6b"/>
      <rect x="590" y="560" width="30" height="36" rx="4" fill="#f2e6d8"/><path class="${p}flame" style="animation-delay:-.4s" d="M605 532c-8 11-8 21 0 24 8-3 8-13 0-24z" fill="#ffcf6b"/>
      <!-- mug -->
      <rect x="1010" y="534" width="66" height="62" rx="12" fill="#c8524a"/><path d="M1076 550c26 0 26 34 0 34" fill="none" stroke="#c8524a" stroke-width="9"/>
      ${steam(p, 1030, 526, 0.9)}
      <!-- knitted blanket over a chair -->
      <path d="M0 720c200-40 420-20 600 30v150H0z" fill="#8a3b3b"/>
      <path d="M0 740c200-40 420-20 600 30" fill="none" stroke="#a84d4d" stroke-width="10" stroke-dasharray="14 10"/>
      <path d="M0 790c200-34 420-16 600 26" fill="none" stroke="#a84d4d" stroke-width="10" stroke-dasharray="14 10"/>
      <path d="M1100 900c20-120 160-160 300-150 80 6 160 30 200 60v90z" fill="#3e5a4a"/>
      <path d="M1140 900c20-90 140-120 260-110" fill="none" stroke="#4f7360" stroke-width="12" stroke-dasharray="16 12"/>
      <rect width="1600" height="900" fill="url(#${p}vig)"/>`;
    return wrap(p, defs, "", body);
  }

  // ---------------- 5. Rooftop under the stars ----------------
  function rooftop(p) {
    const defs = `
      <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070b24"/><stop offset=".55" stop-color="#1d2357"/><stop offset=".85" stop-color="#6b3c7a"/><stop offset="1" stop-color="#d0708a"/></linearGradient>
      <radialGradient id="${p}moon"><stop offset="0" stop-color="#fff3cf" stop-opacity=".5"/><stop offset="1" stop-color="#fff3cf" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}bulb"><stop offset="0" stop-color="#ffd98a" stop-opacity=".8"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}vig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>`;
    const r = rng(19); let stars = "";
    for (let i = 0; i < 140; i++) stars += `<circle class="${p}twk" style="animation-delay:${f(-r() * 3)}s;animation-duration:${f(1.6 + r() * 2.4)}s" cx="${f(r() * 1600)}" cy="${f(r() * 480)}" r="${f(0.6 + r() * 1.6)}" fill="#fff"/>`;
    let bulbs = "";
    for (let i = 0; i <= 16; i++) { const t = i / 16, x = 60 + t * 640, y = 520 + Math.sin(t * Math.PI) * 60; bulbs += `<g class="${p}twk" style="animation-delay:${f(-r() * 2)}s"><circle cx="${f(x)}" cy="${f(y)}" r="18" fill="url(#${p}bulb)"/><circle cx="${f(x)}" cy="${f(y)}" r="5" fill="#ffd98a"/></g>`; }
    const body = `
      <rect width="1600" height="900" fill="url(#${p}sky)"/>
      ${stars}
      <path class="${p}shoot" d="M1200 120l-160 80" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="1240" cy="170" r="160" fill="url(#${p}moon)"/><circle cx="1240" cy="170" r="52" fill="#fff1cc"/><circle cx="1258" cy="160" r="52" fill="#1d2357" opacity=".25"/>
      ${city(p, -20, 1640, 720, 180, 380, "#141638", "#ffd27a", 5, 1)}
      ${city(p, -20, 1640, 760, 80, 200, "#0d0e26", "#ffb45e", 17, 1.2)}
      <!-- rooftop -->
      <rect x="0" y="740" width="1600" height="160" fill="#1a1530"/><rect x="0" y="730" width="1600" height="14" fill="#2a2246"/>
      <path d="M60 520Q380 640 700 520" fill="none" stroke="#2a1d38" stroke-width="2"/>${bulbs}
      <rect x="56" y="500" width="8" height="240" fill="#2a1d38"/><rect x="696" y="500" width="8" height="240" fill="#2a1d38"/>
      <!-- blanket, record player, plant -->
      <path d="M180 760c120-30 300-20 420 10v40H180z" fill="#8c6bd6"/><path d="M200 768c120-24 280-16 380 8" fill="none" stroke="#a88cf0" stroke-width="6" stroke-dasharray="12 10"/>
      <rect x="760" y="700" width="160" height="40" rx="6" fill="#6b4a5e"/><ellipse cx="830" cy="700" rx="58" ry="10" fill="#111"/><circle cx="830" cy="700" r="9" fill="#e07a9b"/>
      <rect x="1360" y="680" width="80" height="60" rx="10" fill="#c86f5a"/>
      <g class="${p}leaf"><path d="M1400 680c-40-40-30-90 0-110 20 40 14 80 0 110z" fill="#5fb37c"/></g>
      <g class="${p}leaf" style="animation-delay:-2s"><path d="M1404 684c10-50 50-70 70-60-10 40-40 58-70 60z" fill="#4f9c75"/></g>
      <rect width="1600" height="900" fill="url(#${p}vig)"/>`;
    const css = `.${p}shoot{opacity:0;animation:${p}shoot 11s ease-in infinite}
      @keyframes ${p}shoot{0%,88%{opacity:0;transform:translate(0,0)}90%{opacity:1}100%{opacity:0;transform:translate(-260px,130px)}}`;
    return wrap(p, defs, css, body);
  }

  // pine silhouettes along a line
  function pines(x0, x1, base, hMin, hMax, col, seed) {
    const r = rng(seed); let out = "", x = x0;
    while (x < x1) { const h = hMin + r() * (hMax - hMin), w = h * (0.32 + r() * 0.1);
      out += `<path d="M${f(x)} ${f(base)}L${f(x + w / 2)} ${f(base - h)}L${f(x + w)} ${f(base)}z" fill="${col}"/>`; x += w * (0.45 + r() * 0.35); }
    return out;
  }
  const birds = (p, n, seed) => { const r = rng(seed); let o = ""; for (let i = 0; i < n; i++) { const x = f(r() * 200), y = f(120 + r() * 90), s = f(0.7 + r() * 0.6);
    o += `<path d="M${x} ${y}q${f(7 * s)} ${f(-7 * s)} ${f(14 * s)} 0q${f(7 * s)} ${f(-7 * s)} ${f(14 * s)} 0" fill="none" stroke="#2a1838" stroke-width="2.4" stroke-linecap="round"/>`; }
    return `<g class="${p}bird">${o}</g>`; };

  // ---------------- 6. Sunset lake ----------------
  function sunsetLake(p) {
    const defs = `
      <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1b4d"/><stop offset=".45" stop-color="#8c3f78"/><stop offset=".8" stop-color="#f08a6a"/><stop offset="1" stop-color="#ffc48a"/></linearGradient>
      <radialGradient id="${p}sun"><stop offset="0" stop-color="#fff1c2"/><stop offset=".35" stop-color="#ffd38a" stop-opacity=".9"/><stop offset="1" stop-color="#ff9a6a" stop-opacity="0"/></radialGradient>
      <linearGradient id="${p}water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9577a"/><stop offset=".35" stop-color="#5a2f62"/><stop offset="1" stop-color="#1a1230"/></linearGradient>
      <radialGradient id="${p}vig" cx=".5" cy=".45" r=".78"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".5"/></radialGradient>`;
    const r = rng(42); let shimmer = "", flies = "";
    for (let i = 0; i < 26; i++) { const y = 600 + i * 11, w = f(260 - i * 7 + r() * 60);
      shimmer += `<rect class="${p}shim" style="animation-delay:${f(-r() * 3)}s" x="${f(800 - w / 2 + (r() - .5) * 30)}" y="${y}" width="${w}" height="3" rx="1.5" fill="#ffd9a0" opacity="${f(0.75 - i * 0.025)}"/>`; }
    for (let i = 0; i < 18; i++) flies += `<circle class="${p}twk" style="animation-delay:${f(-r() * 3)}s;animation-duration:${f(1.6 + r() * 2)}s" cx="${f(r() < .5 ? 60 + r() * 360 : 1180 + r() * 360)}" cy="${f(470 + r() * 140)}" r="${f(1.6 + r() * 1.6)}" fill="#ffe9a0"/>`;
    const body = `
      <rect width="1600" height="900" fill="url(#${p}sky)"/>
      <circle cx="800" cy="520" r="260" fill="url(#${p}sun)" class="${p}glow"/><circle cx="800" cy="530" r="78" fill="#fff0c4"/>
      ${birds(p, 5, 3)}
      <path d="M0 560L140 430L260 500L420 360L560 470L700 410L820 500L980 380L1120 470L1260 400L1420 480L1600 410V600H0z" fill="#7a3f6e" opacity=".75"/>
      <path d="M0 580L180 480L320 540L470 450L640 545L760 510L900 560L1060 470L1220 540L1380 490L1600 540V600H0z" fill="#4b2752"/>
      <rect y="580" width="1600" height="320" fill="url(#${p}water)"/>
      ${shimmer}
      <g opacity=".95">${pines(-20, 430, 600, 120, 230, "#1d1230", 8)}${pines(1170, 1640, 600, 120, 240, "#1d1230", 9)}</g>
      <g opacity=".35" transform="translate(0 1200) scale(1 -1)">${pines(-20, 430, 600, 120, 230, "#1d1230", 8)}${pines(1170, 1640, 600, 120, 240, "#1d1230", 9)}</g>
      <g class="${p}drift"><g transform="translate(760 700)"><path d="M-70 0h140l-24 22h-92z" fill="#1d1230"/><line x1="0" y1="0" x2="0" y2="-60" stroke="#1d1230" stroke-width="4"/><path d="M2 -58l40 50h-40z" fill="#f3d2b0" opacity=".9"/></g></g>
      <path d="M1600 760h-330v14h330z" fill="#2a1a34"/>${[1300, 1380, 1460, 1540].map((x) => `<rect x="${x}" y="760" width="8" height="70" fill="#2a1a34"/>`).join("")}
      ${flies}
      <rect width="1600" height="900" fill="url(#${p}vig)"/>`;
    const css = `.${p}shim{animation:${p}shim 3.2s ease-in-out infinite alternate}@keyframes ${p}shim{from{transform:translateX(-10px);opacity:.35}to{transform:translateX(10px)}}`;
    return wrap(p, defs, css, body);
  }

  // ---------------- 7. Night train over the bridge ----------------
  function nightTrain(p) {
    const defs = `
      <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c1033"/><stop offset=".55" stop-color="#32286a"/><stop offset=".85" stop-color="#a5577f"/><stop offset="1" stop-color="#e48a7c"/></linearGradient>
      <linearGradient id="${p}water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c2457"/><stop offset="1" stop-color="#0d0b22"/></linearGradient>
      <radialGradient id="${p}moon"><stop offset="0" stop-color="#fff3cf" stop-opacity=".5"/><stop offset="1" stop-color="#fff3cf" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}vig" cx=".5" cy=".45" r=".78"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>`;
    const r = rng(17); let stars = "";
    for (let i = 0; i < 70; i++) stars += `<circle class="${p}twk" style="animation-delay:${f(-r() * 3)}s" cx="${f(r() * 1600)}" cy="${f(r() * 360)}" r="${f(0.7 + r() * 1.5)}" fill="#fff"/>`;
    let cars = "";
    for (let c = 0; c < 6; c++) { const x = c * 200;
      cars += `<rect x="${x}" y="0" width="190" height="56" rx="12" fill="#1a1736"/>`;
      for (let w = 0; w < 6; w++) cars += `<rect x="${x + 14 + w * 29}" y="12" width="20" height="18" rx="3" fill="#ffd27a" opacity="${f(0.75 + r() * 0.25)}"/>`; }
    cars += `<path d="M1200 0h70q40 0 50 56h-120z" fill="#1a1736"/><circle cx="1312" cy="40" r="6" fill="#fff1c4"/>`;
    let arches = "";
    for (let a = -1; a < 9; a++) arches += `<path d="M${a * 200} 900V700a100 100 0 0 1 200 0V900" fill="none" stroke="#120f2a" stroke-width="26"/>`;
    const body = `
      <rect width="1600" height="900" fill="url(#${p}sky)"/>${stars}
      <circle cx="1240" cy="170" r="120" fill="url(#${p}moon)"/><circle cx="1240" cy="170" r="38" fill="#fff1cc"/>
      <g id="${p}cty">${city(p, -20, 1640, 620, 80, 240, "#1c1840", "#ffcf80", 51, 1.1)}</g>
      <rect y="600" width="1600" height="300" fill="url(#${p}water)"/>
      <use href="#${p}cty" opacity=".22" transform="translate(0 1220) scale(1 -1)"/>
      <rect y="590" width="1600" height="26" fill="#120f2a"/><rect y="578" width="1600" height="8" fill="#241e4a"/>
      ${arches}
      <g class="${p}train"><g transform="translate(0 522)">${cars}</g></g>
      <rect width="1600" height="900" fill="url(#${p}vig)"/>`;
    const css = `.${p}train{animation:${p}tr 26s linear infinite;animation-delay:-11s}@keyframes ${p}tr{from{transform:translateX(-1500px)}to{transform:translateX(1700px)}}`;
    return wrap(p, defs, css, body);
  }

  // ---------------- 8. Rainy city street (brick buildings, a glowing bookshop) ----------------
  function rainyStreet(p) {
    const defs = `
      <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f1630"/><stop offset="1" stop-color="#2c3556"/></linearGradient>
      <linearGradient id="${p}road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b2034"/><stop offset="1" stop-color="#0c0f1c"/></linearGradient>
      <radialGradient id="${p}lamp"><stop offset="0" stop-color="#ffd89a" stop-opacity=".75"/><stop offset="1" stop-color="#ffd89a" stop-opacity="0"/></radialGradient>
      <linearGradient id="${p}shop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffcf86"/><stop offset="1" stop-color="#f08a4a"/></linearGradient>
      <linearGradient id="${p}refl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc77a" stop-opacity=".55"/><stop offset="1" stop-color="#ffc77a" stop-opacity="0"/></linearGradient>
      <radialGradient id="${p}vig" cx=".5" cy=".45" r=".78"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>`;
    const r = rng(77);
    const facade = (x, y, w, h, col, seed) => { const q = rng(seed); let o = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${col}"/>`;
      for (let wy = y + 30; wy < y + h - 60; wy += 84) for (let wx = x + 26; wx < x + w - 50; wx += 74) {
        const lit = q() > 0.45; o += `<rect x="${wx}" y="${wy}" width="40" height="56" rx="3" fill="${lit ? "#ffcb7a" : "#1a1d33"}" ${lit ? `class="${p}win" style="animation-delay:${f(-q() * 8)}s"` : ""}/><rect x="${wx - 4}" y="${wy + 56}" width="48" height="6" fill="rgba(0,0,0,.35)"/>`; }
      return o; };
    let refl = "";
    for (let i = 0; i < 9; i++) refl += `<rect class="${p}rip" style="animation-delay:${f(-r() * 2)}s" x="${f(100 + r() * 1400)}" y="${f(760 + r() * 110)}" width="${f(40 + r() * 120)}" height="3" rx="1.5" fill="#ffd9a0" opacity=".35"/>`;
    const lampPost = (x) => `<circle cx="${x}" cy="420" r="130" fill="url(#${p}lamp)" class="${p}glow"/><rect x="${x - 4}" y="420" width="8" height="330" fill="#0b0d18"/><rect x="${x - 16}" y="404" width="32" height="26" rx="5" fill="#0b0d18"/><rect x="${x - 10}" y="410" width="20" height="16" rx="3" fill="#ffe7b0"/>
      <ellipse cx="${x}" cy="800" rx="16" ry="70" fill="url(#${p}refl)" opacity=".7"/>`;
    const body = `
      <rect width="1600" height="900" fill="url(#${p}sky)"/>
      ${city(p, 380, 1220, 420, 120, 260, "#1a2240", "#ffcf80", 61, 1)}
      ${facade(-20, 120, 460, 640, "#6a2f2a", 5)}
      <path d="M440 120v640" stroke="#4d211e" stroke-width="10"/>
      ${[260, 430, 600].map((y) => `<rect x="60" y="${y}" width="300" height="8" fill="#1a1414"/><path d="M60 ${y}v-60M360 ${y}v-60M60 ${y - 60}h300" stroke="#1a1414" stroke-width="4" fill="none"/>`).join("")}
      ${facade(1150, 80, 470, 680, "#3f2b4a", 9)}
      <!-- the bookshop -->
      <rect x="1180" y="560" width="400" height="200" fill="#2a1a2e"/><rect x="1210" y="600" width="250" height="150" rx="4" fill="url(#${p}shop)" class="${p}glow"/>
      ${[0, 1, 2, 3, 4].map((i) => `<rect x="${1224 + i * 46}" y="${670}" width="${30}" height="${60 - (i % 2) * 14}" fill="${["#8c6bd6", "#5fb3a1", "#e07a9b", "#3b5578", "#d05a4a"][i]}" opacity=".85"/>`).join("")}
      <path d="M1180 560h400l-20 34h-360z" fill="#c24a3c"/>${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => `<path d="M${1200 + i * 46} 560l-6 34h22l6-34z" fill="#f3e6d0" opacity=".85"/>`).join("")}
      <text x="1335" y="590" text-anchor="middle" font-family="Georgia, serif" font-size="22" font-style="italic" fill="#fff3dd">books</text>
      <rect x="1478" y="610" width="60" height="140" rx="4" fill="#1a1020"/><circle cx="1490" cy="680" r="4" fill="#ffcf86"/>
      <!-- street -->
      <rect y="756" width="1600" height="144" fill="url(#${p}road)"/><rect y="748" width="1600" height="12" fill="#2b3046"/>
      <ellipse cx="1335" cy="810" rx="120" ry="60" fill="url(#${p}refl)" opacity=".8"/>
      ${lampPost(560)}${lampPost(1020)}
      ${refl}
      <!-- someone with an umbrella -->
      <g class="${p}walk"><g transform="translate(0 640)"><path d="M-46 14a46 30 0 0 1 92 0z" fill="#d7c26a"/><line x1="0" y1="14" x2="0" y2="48" stroke="#111" stroke-width="3"/><rect x="-12" y="30" width="24" height="76" rx="9" fill="#141827"/><rect x="-10" y="100" width="7" height="16" fill="#141827"/><rect x="3" y="100" width="7" height="16" fill="#141827"/></g></g>
      ${rain(p, -40, 0, 1680, 900, 70, "rgba(200,220,255,.35)", 21)}
      <rect width="1600" height="900" fill="url(#${p}vig)"/>`;
    const css = `.${p}walk{animation:${p}walk 60s linear infinite}@keyframes ${p}walk{from{transform:translateX(-80px)}to{transform:translateX(1700px)}}
      .${p}rip{animation:${p}rip 2.4s ease-in-out infinite alternate}@keyframes ${p}rip{from{transform:scaleX(.6);opacity:.15}to{transform:scaleX(1.1);opacity:.45}}
      .${p}rip{transform-box:fill-box;transform-origin:50% 50%}`;
    return wrap(p, defs, css, body);
  }

  // ---------------- 9. Lighthouse by the sea ----------------
  function lighthouse(p) {
    const defs = `
      <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070b22"/><stop offset=".7" stop-color="#1d2a55"/><stop offset="1" stop-color="#3c4f7c"/></linearGradient>
      <linearGradient id="${p}sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2c55"/><stop offset="1" stop-color="#070b1c"/></linearGradient>
      <linearGradient id="${p}beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff3c4" stop-opacity=".55"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></linearGradient>
      <radialGradient id="${p}lamp"><stop offset="0" stop-color="#fff3c4" stop-opacity=".9"/><stop offset="1" stop-color="#fff3c4" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}moon"><stop offset="0" stop-color="#e6ecff" stop-opacity=".45"/><stop offset="1" stop-color="#e6ecff" stop-opacity="0"/></radialGradient>
      <radialGradient id="${p}vig" cx=".5" cy=".45" r=".78"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>`;
    const r = rng(23); let stars = "", waves = "";
    for (let i = 0; i < 90; i++) stars += `<circle class="${p}twk" style="animation-delay:${f(-r() * 3)}s" cx="${f(r() * 1600)}" cy="${f(r() * 480)}" r="${f(0.6 + r() * 1.5)}" fill="#fff"/>`;
    for (let i = 0; i < 7; i++) { const y = 620 + i * 40; let d = `M-200 ${y}`; for (let x = -200; x < 1900; x += 80) d += ` q20 -8 40 0 q20 8 40 0`;
      waves += `<path class="${p}wave" style="animation-duration:${8 + i * 2}s" d="${d}" fill="none" stroke="rgba(170,195,255,${f(0.28 - i * 0.03)})" stroke-width="2"/>`; }
    const body = `
      <rect width="1600" height="900" fill="url(#${p}sky)"/>${stars}
      <circle cx="1180" cy="200" r="140" fill="url(#${p}moon)"/><circle cx="1180" cy="200" r="42" fill="#eef2ff"/>
      <rect y="600" width="1600" height="300" fill="url(#${p}sea)"/>
      <rect x="1150" y="610" width="60" height="260" fill="#cdd8ff" opacity=".08"/>
      ${waves}
      <!-- beam sweeping -->
      <g class="${p}beam"><path d="M380 300L1700 160V440z" fill="url(#${p}beam)"/></g>
      <!-- cliff & lighthouse -->
      <path d="M0 900V560c80-30 170-40 260-20 90 20 150 10 220 40 60 26 90 90 120 160 20 50 60 90 90 160z" fill="#0c1020"/>
      <path d="M330 560l12-250h76l12 250z" fill="#eef0f6"/>${[0, 1, 2].map((i) => `<path d="M${336 + i * 4} ${470 - i * 70}h${88 - i * 8}l-2 30h${-84 + i * 8}z" fill="#d04a4a"/>`).join("")}
      <rect x="338" y="276" width="84" height="36" rx="4" fill="#1a1a2c"/><circle cx="380" cy="294" r="70" fill="url(#${p}lamp)" class="${p}glow"/><rect x="350" y="282" width="60" height="22" rx="4" fill="#fff3c4"/>
      <path d="M326 276h108l-54-34z" fill="#1a1a2c"/><rect x="320" y="310" width="120" height="8" fill="#1a1a2c"/>
      <rect x="140" y="500" width="120" height="70" fill="#1a1d30"/><path d="M130 500h140l-70-44z" fill="#11132a"/><rect x="170" y="520" width="26" height="24" fill="#ffcb7a" class="${p}win"/>
      <rect width="1600" height="900" fill="url(#${p}vig)"/>`;
    const css = `.${p}beam{transform-box:view-box;transform-origin:380px 294px;animation:${p}beam 7s ease-in-out infinite}
      @keyframes ${p}beam{0%{transform:scaleX(1);opacity:.9}45%{transform:scaleX(.04);opacity:.15}50%{transform:scaleX(-.04);opacity:0}55%{transform:scaleX(-.04);opacity:0}95%{transform:scaleX(1);opacity:.9}100%{transform:scaleX(1);opacity:.9}}
      .${p}wave{animation:${p}wave 10s linear infinite}@keyframes ${p}wave{from{transform:translateX(0)}to{transform:translateX(80px)}}`;
    return wrap(p, defs, css, body);
  }

  window.FS_ART = {
    nightdesk: { name: "Rainy night desk", base: "#1b1b38", svg: nightDesk },
    cafe:      { name: "Lofi café",        base: "#3a221d", svg: cafe },
    sunset:    { name: "Sunset bedroom",   base: "#2b1f40", svg: sunsetRoom },
    cabin:     { name: "Snowy cabin",      base: "#2a1a12", svg: snowyCabin },
    rooftop:   { name: "Rooftop stars",    base: "#070b24", svg: rooftop },
    lake:      { name: "Sunset lake",      base: "#5a2f62", svg: sunsetLake },
    train:     { name: "Night train",      base: "#1c1840", svg: nightTrain },
    street:    { name: "Rainy city street", base: "#1b2034", svg: rainyStreet },
    lighthouse:{ name: "Lighthouse",       base: "#0c1020", svg: lighthouse },
  };
})();
