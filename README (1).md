# FocuSpace

A calm, aesthetic focus dashboard you can host for free on GitHub Pages. No accounts, no subscriptions, no build step. It's plain HTML, CSS and JavaScript.

## Features

### New in this version
- **Subtasks and links**: add subtasks to any task, and attach a link (or just paste one into the task text)
- **Music history**: everything you play is saved in Music → History. Replay it, pin favourites or delete items
- **Mini player**: music keeps playing in a small player at the bottom left. In Ambient mode it moves to the centre, with the focus timer at the top right
- **Timer styles**: Default, Flip clock, Progress bar, Gauge, Dot matrix or Pie (Settings → Appearance)
- **Fonts**: 16 fonts for the clock and timer
- **Session counter**: dots show how many focus sessions are left before your long break
- **Settings for each mode**: Focus, Short break and Long break each have their own length, end sound and auto-start (Settings → Timer modes, or the timer button next to "What are you working on?")
- **End sounds**: airplane chime, train station, marimba, temple bell, singing bowl, gong, harp, birdsong and more
- **Coloured tags**: pick a tag above the timer. Its colour shows on the timer, the mini timer pill and your stats
- **Calendar**: add events, import `.ics` files (Apple Calendar or Outlook), connect Google Calendar (see `GOOGLE-SETUP.md`), get reminders, see "Up next" on Home, and start a focus session from any event

- **Animated backgrounds**: real moving scenes (Lofi Girl rooms, a yule log, fire and rain, rain and thunder), plus falling leaves and cherry petals effects
- **Paste to play**: copy any YouTube, Spotify or Apple Music link and press Ctrl+V anywhere on the page
- **Desktop app** (Windows and Mac): focuspace in its own window with the **real YouTube inside**. See `DESKTOP-APP.md`
- **Open YouTube**: opens the real youtube.com in a window next to focuspace
- **Lofi Girl live streams** (Music → Lofi): pick a stream, and choose whether it becomes your background, your music, or both
- **New mini player**: a slim control bar with previous, play/pause, next, the current song, an up-next queue and volume. Tap the middle to show the video
- **YouTube window in Ambient mode**: a browser-style window with the video, Up next, Lofi live, your playlists, liked videos and search
- **YouTube inside FocuSpace**: sign in (Music → YouTube) to play your own playlists and liked videos, and search YouTube. Setup is in `GOOGLE-SETUP.md`
- **Rooms** (focus with friends): live chat, a shared timer, a list of who's focusing and on what, shared music each person can turn on or off, private rooms with an invite link or code, and public rooms. Uses Google sign-in; needs a one-time free Firebase setup (see `ROOMS-SETUP.md`)

### Everything else

- **Three modes** (switch in the bottom-right corner, or press `1` `2` `3`):
  - **Ambient**: just the scenery, with a scene switcher (`←` `→`)
  - **Home**: a greeting, your focus for the day and a big clock
  - **Focus**: the Pomodoro timer
- **Mini timer pill** at the top whenever a timer is running and you're in another mode
- **Notes** (`N`) that save automatically

- **Clock and greeting** with your name (12/24-hour)
- **Main focus of the day** that resets every day
- **Pomodoro timer** with focus, short-break and long-break modes, a progress bar, a chime, browser notifications and optional auto-start
- **Tasks** that you can add, check off, edit (click the text), delete and drag to reorder
- **Ambient sounds**: rain, thunderstorm, ocean waves, wind, fireplace, stream, plus brown, pink and white noise. They're generated live with the Web Audio API, so there are no audio files, and you can mix several with separate volume controls
- **Music**: paste a YouTube, YouTube Music, Spotify or Apple Music link (song, album or playlist). YouTube playlists must be public or unlisted, because Mixes and private playlists can't be embedded
- **Backgrounds**: 9 gradient themes, a custom image URL or an uploaded image, with a dimming slider
- **Stats**: focus time today, sessions, all-time hours, a daily streak and a 7-day chart
- **Quick add**: +1, +5 or +10 minutes to the timer at any time
- **"What are you working on?"** plus **tags** (Study, Work and more, editable in Settings), with time per tag and a recent-sessions log in Stats
- **More sounds**: birds, night crickets, water drops, bubbles, coffee shop, city, train, airplane cabin, keyboard typing and pencil writing
- **Video background**: paste any YouTube link to use it as a muted, looping background
- **Welcome screen** that asks for your name, so the greeting is personal
- **Photo backgrounds**: 55+ free photos in categories (Cozy and fireplaces, Christmas, Café, Study, Nature, Night) from [Unsplash](https://unsplash.com/license) built in, plus your own photos in the `images/` folder (see `images/README.md`)
- **Live backgrounds**: photos with moving rain, snow, fire embers, fireflies, twinkling and shooting stars, or drifting fog, plus a slow camera-motion effect
- **Rain control**: one slider goes from drizzle to downpour and changes both the rain sound and the falling rain on screen
- **Zen mode** (`Z`): hides everything except a big timer
- **Notion embed**: add `?embed=1` to your site link and paste it into a Notion `/embed` block to show only the timer
- **Daily quote**
- **Keyboard shortcuts**: `Space` start/pause · `R` reset · `T` tasks · `S` sounds · `B` backgrounds · `F` fullscreen · `N` notes · `Esc` close

Everything is saved in your browser's `localStorage`.

## Credits

- Photos: [Unsplash](https://unsplash.com/license)

## Run locally

Open `index.html` in your browser. That's it.

## Publish on GitHub Pages

1. Create a new repository on GitHub, for example `focus-space`.
2. Upload `index.html`, `style.css`, `app.js`, `README.md` and the `images` folder: click **Add file → Upload files**, drag them in and commit.
3. Go to **Settings → Pages**.
4. Under **Build and deployment**, set **Source** to *Deploy from a branch*, choose the `main` branch and the `/ (root)` folder, then click **Save**.
5. After a minute your site will be live at `https://<your-username>.github.io/focus-space/`.

## Customize

- **Themes**: edit the `themes` object in `app.js`
- **Quotes**: edit the `quotes` array in `app.js`
- **Music presets**: edit the `presets` array in `app.js`
- **Colors**: change the CSS variables at the top of `style.css` (for example `--accent`)
