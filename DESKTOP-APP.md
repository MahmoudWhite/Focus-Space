# focuspace desktop app (real YouTube inside)

The desktop app is focuspace in its own window, with the **real youtube.com inside it**: your account, recommendations, subscriptions and comments.
It opens your live website, so every update you push to GitHub shows up in the app automatically. You only rebuild the app if you change files in the `desktop` folder.

## 1. Put the new files on GitHub
Upload everything from `focuspace.zip` to your repo as usual, **including the `desktop` folder**.

The build instructions live in a hidden folder (`.github`), which drag-and-drop often skips. Add that file by hand instead:
1. In your repo, click **Add file → Create new file**.
2. In the name box, type exactly: `.github/workflows/build-desktop.yml`
   (typing the `/` creates the folders automatically).
3. Open `build-desktop.yml` from the zip (it's in `.github/workflows/`), copy everything, and paste it in.
4. Click **Commit changes**.

## 2. Build the installer (GitHub does it for you, about 5–10 minutes)
1. In your repo, open the **Actions** tab. If it asks, click **"I understand my workflows, go ahead and enable them"**.
2. On the left, click **Build focuspace desktop app**.
3. Click **Run workflow → Run workflow**.
4. Wait until it shows a green ✓ (refresh the page now and then).
5. Click the finished run, scroll down to **Artifacts**, and download **focuspace-windows-installer** (or the Mac one).
6. Unzip it. Inside is `focuspace Setup 1.0.0.exe`.

## 3. Install it
Double-click `focuspace Setup 1.0.0.exe`. It installs and opens, and adds a desktop shortcut.

Windows may show **"Windows protected your PC"** the first time, because the app isn't signed with a paid certificate.
Click **More info → Run anyway**. You only need to do this once.

On a **Mac**, open the `.dmg` and drag focuspace into Applications. The first time, **right-click → Open → Open**.

## 4. Use YouTube inside focuspace
- Click the new **YouTube** button in the bottom-left row (it only appears in the app), or **Music → YouTube → Open the real YouTube here**.
- Sign in to YouTube once. The app remembers you.
- **Minimise** (yellow dot or Esc) keeps the music playing, and a small pill at the bottom lets you play/pause or reopen it.
- **Green dot** makes the window bigger; **red dot** closes YouTube.
- Any YouTube link you click in focuspace opens in this window too.

## Share it with friends
Send them the `.exe` (via Google Drive, WhatsApp, etc.). Better: on GitHub, create a **Release** (right side of the repo page → **Releases → Create a new release**), attach the `.exe`, and send them the link.

## Good to know
- If your website address changes, edit `SITE_URL` at the top of `desktop/main.js` and rebuild.
- If Google ever refuses the YouTube sign-in inside the app with "This browser or app may not be secure", tell me and I'll adjust it.
