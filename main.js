// focuspace desktop app
// Opens your focuspace website in its own window, and lets it show the REAL youtube.com inside
// (websites can't do that in a normal browser, but desktop apps can).

const { app, BrowserWindow, session, shell, Menu } = require("electron");
const path = require("path");

// The website the app opens. Change this if your address changes.
const SITE_URL = "https://focus-space-o2kk.onrender.com/";
const SITE_HOST = new URL(SITE_URL).host;

// Look like normal Chrome, so Google / YouTube sign-in accepts the app.
const chromeVersion = process.versions.chrome;
const platformUA = process.platform === "darwin"
  ? "Macintosh; Intel Mac OS X 10_15_7"
  : "Windows NT 10.0; Win64; x64";
const CHROME_UA = `Mozilla/5.0 (${platformUA}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`;
app.userAgentFallback = CHROME_UA;

// Music and videos may start without an extra click
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

// Only one copy of the app at a time
if (!app.requestSingleInstanceLock()) app.quit();

// Sites that may open as small sign-in windows (Google / Firebase sign-in)
const AUTH_HOSTS = [/(^|\.)accounts\.google\.com$/, /(^|\.)firebaseapp\.com$/, /(^|\.)google\.com$/];
// Sites the YouTube panel is allowed to show
const YT_HOSTS = [/(^|\.)youtube\.com$/, /(^|\.)youtu\.be$/, /(^|\.)google\.com$/, /(^|\.)gstatic\.com$/, /(^|\.)googleusercontent\.com$/, /(^|\.)ggpht\.com$/, /(^|\.)ytimg\.com$/];
const hostOf = (u) => { try { return new URL(u).host; } catch { return ""; } };
const matches = (u, list) => list.some((re) => re.test(hostOf(u)));

let win;

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 900,
    minHeight: 600,
    title: "focuspace",
    backgroundColor: "#0b0b0f",
    icon: path.join(__dirname, "build", "icon.png"),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true, // the real YouTube panel
      spellcheck: true,
    },
  });
  Menu.setApplicationMenu(null);

  win.once("ready-to-show", () => win.show());
  win.loadURL(SITE_URL);

  // No internet / site asleep → friendly page with a retry button
  win.webContents.on("did-fail-load", (_e, code, _desc, url, isMainFrame) => {
    if (isMainFrame && code !== -3) win.loadFile(path.join(__dirname, "offline.html"), { query: { url: SITE_URL } });
  });

  // Links: sign-in pop-ups stay in the app, everything else opens in your normal browser
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (matches(url, AUTH_HOSTS)) {
      return { action: "allow", overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true, backgroundColor: "#ffffff", parent: win } };
    }
    if (matches(url, [/(^|\.)youtube\.com$/, /(^|\.)youtu\.be$/])) {
      // a YouTube link → show it in the built-in YouTube panel instead of a new window
      win.webContents.send("open-youtube", url);
      return { action: "deny" };
    }
    shell.openExternal(url);
    return { action: "deny" };
  });

  // Keep the main window on focuspace
  win.webContents.on("will-navigate", (e, url) => {
    if (hostOf(url) !== SITE_HOST && !url.startsWith("file:")) { e.preventDefault(); shell.openExternal(url); }
  });

  // Lock down the YouTube panel: its own signed-in storage, YouTube/Google pages only, no Node access
  win.webContents.on("will-attach-webview", (e, webPreferences, params) => {
    delete webPreferences.preload;
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    params.partition = "persist:youtube";
    if (!matches(params.src, YT_HOSTS)) e.preventDefault();
  });
  win.webContents.on("did-attach-webview", (_e, wc) => {
    wc.setWindowOpenHandler(({ url }) => {
      if (matches(url, AUTH_HOSTS)) return { action: "allow", overrideBrowserWindowOptions: { width: 520, height: 680, autoHideMenuBar: true } };
      if (matches(url, YT_HOSTS)) { wc.loadURL(url); return { action: "deny" }; }
      shell.openExternal(url);
      return { action: "deny" };
    });
  });
}

app.whenReady().then(() => {
  session.fromPartition("persist:youtube").setUserAgent(CHROME_UA);
  session.defaultSession.setUserAgent(CHROME_UA);
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
