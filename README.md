# Focus Space

A calm, aesthetic focus dashboard you can host for free on GitHub Pages. No accounts, no subscriptions, no build step. It's plain HTML, CSS and JavaScript.

## Features

- **Clock and greeting** with your name (12/24-hour)
- **Main focus of the day** that resets every day
- **Pomodoro timer** with focus, short-break and long-break modes, a progress bar, a chime, browser notifications and optional auto-start
- **Tasks** that you can add, check off, edit (click the text), delete and drag to reorder
- **Ambient sounds**: rain, thunderstorm, ocean waves, wind, fireplace, stream, plus brown, pink and white noise. They're generated live with the Web Audio API, so there are no audio files, and you can mix several with separate volume controls
- **Music**: paste any YouTube or Spotify link to embed it
- **Backgrounds**: 9 gradient themes, a custom image URL or an uploaded image, with a dimming slider
- **Stats**: focus time today, sessions, all-time hours, a daily streak and a 7-day chart
- **Daily quote**
- **Keyboard shortcuts**: `Space` start/pause · `R` reset · `T` tasks · `S` sounds · `B` backgrounds · `F` fullscreen · `Esc` close

Everything is saved in your browser's `localStorage`.

## Run locally

Open `index.html` in your browser. That's it.

## Publish on GitHub Pages

1. Create a new repository on GitHub, for example `focus-space`.
2. Upload `index.html`, `style.css`, `app.js` and `README.md`: click **Add file → Upload files**, drag them in and commit.
3. Go to **Settings → Pages**.
4. Under **Build and deployment**, set **Source** to *Deploy from a branch*, choose the `main` branch and the `/ (root)` folder, then click **Save**.
5. After a minute your site will be live at `https://<your-username>.github.io/focus-space/`.

## Customize

- **Themes**: edit the `themes` object in `app.js`
- **Quotes**: edit the `quotes` array in `app.js`
- **Music presets**: edit the `presets` array in `app.js`
- **Colors**: change the CSS variables at the top of `style.css` (for example `--accent`)
