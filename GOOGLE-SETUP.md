# Connect Google: YouTube + Google Calendar (one-time, about 10 minutes)

One free Google "Client ID" lets Focus Space:
- **YouTube** (Music → YouTube tab): play your own playlists and liked videos, and search YouTube
- **Google Calendar** (Calendar → Sync): show your upcoming events

Everything runs in your browser. Access is **read-only**, so Focus Space can't change anything in your YouTube or Calendar.

> **Already set up Rooms (Firebase)?** Your Firebase project is also a Google Cloud project. In step 1, just select it instead of creating a new one.

## 1. Open Google Cloud
Go to https://console.cloud.google.com and sign in. At the top, choose your project (or **New project** → any name → Create).

## 2. Turn on the two services
Go to **APIs & Services → Library**, then:
- search **YouTube Data API v3** → **Enable**
- search **Google Calendar API** → **Enable**

## 3. Set up the sign-in screen
Go to **APIs & Services → OAuth consent screen** (it may be called **Google Auth Platform**):
1. Click **Get started** (or **Configure**). App name: `Focus Space`, and your email.
2. Audience: **External**. Finish and save.
3. Under **Audience → Test users**, click **Add users** and add your Gmail, plus any friends who'll use it.

## 4. Create the Client ID
Go to **APIs & Services → Credentials → + Create credentials → OAuth client ID**:
- Application type: **Web application**
- **Authorized JavaScript origins → Add URI**: your site's address, with no path and no slash at the end, for example
  `https://focus-space.onrender.com` or `https://your-name.github.io`
- **Create**, then copy the **Client ID** (it ends in `.apps.googleusercontent.com`).

## 5. Paste it into Focus Space
Open your site → **Music → YouTube** (or **Calendar → Sync**) → paste the Client ID → **Sign in**.
It's saved for both features.

## Good to know
- While your app is in **Testing**, only the test users from step 3 can sign in. That's perfect for you and your friends.
- Sign-ins last about an hour. After that, press **Reconnect**. Your music keeps playing.
- Search is limited by YouTube to about 100 searches a day per site. Playing playlists and liked videos barely uses any of that.
- Some videos can't be played outside youtube.com because their owner turned that off. The player skips them automatically.

## Apple Calendar / Outlook
- **Apple Calendar (Mac):** File → Export → Export… → save the `.ics` file, then use **Import .ics file** in Calendar → Sync.
- **Outlook:** export or download your calendar as `.ics`, then import it the same way.
