// Tells focuspace that the helper is installed (and which version), so it can show the real YouTube inside.
(() => {
  let ver = "1"; try { ver = chrome.runtime.getManifest().version; } catch {}
  const mark = () => { const el = document.documentElement; if (el) { el.dataset.focuspaceExt = "1"; el.dataset.focuspaceExtVersion = ver; } return !!el; };
  if (!mark()) new MutationObserver((_, obs) => { if (mark()) obs.disconnect(); }).observe(document, { childList: true });
})();
