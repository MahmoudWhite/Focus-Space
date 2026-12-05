# Connect Google Calendar (one-time, about 5 minutes)

Focus Space can show your upcoming Google Calendar events. Everything happens in your browser: your events are never sent to any server except Google's. Google requires every website to have its own free "Client ID", so you need to create one once.

1. Go to https://console.cloud.google.com/ and sign in.
2. Create a project (top bar → **New project** → any name, for example "Focus Space").
3. Open **APIs & Services → Library**, search for **Google Calendar API** and click **Enable**.
4. Open **APIs & Services → OAuth consent screen**:
   - User type: **External** → Create
   - Fill in the app name and your email, then save.
   - Under **Audience** (or **Test users**), add your own Google email as a test user.
5. Open **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - Under **Authorized JavaScript origins**, add your site's address, for example
     `https://your-name.github.io` or `https://focus-space.onrender.com` (no path, no trailing slash).
   - Click **Create** and copy the **Client ID** (it ends with `.apps.googleusercontent.com`).
6. On your site, open **Calendar → Sync**, paste the Client ID and click **Connect Google Calendar**.

Notes
- Access is **read-only**. The site can show your events but can't change them.
- While the app is in "Testing" mode, only the test users you added can connect. That's fine for personal use.
- Sign-in lasts about an hour. Press **Refresh** to sync again; your last synced events are kept in between.

## Apple Calendar / Outlook
- **Apple Calendar (Mac):** File → Export → Export… → save the `.ics` file, then use **Import .ics file** in the Sync tab.
- **Outlook:** Calendar → Share/Publish → download the `.ics`, or save the calendar as iCalendar, then import it.
- To add a Focus Space event to Apple Calendar or Outlook, use the **download** button on the event to get an `.ics` file and open it.
