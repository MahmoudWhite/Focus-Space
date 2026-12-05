// Lets the focuspace website know it's running inside the desktop app.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("focuspaceDesktop", {
  isDesktop: true,
  platform: process.platform,
  // the website listens for this to open its built-in YouTube panel
  onOpenYouTube: (cb) => ipcRenderer.on("open-youtube", (_e, url) => cb(url)),
});
