# Set up Rooms (one-time, about 10 minutes, free)

Rooms let you and your friends focus together: **live chat**, a **shared timer**, **who's focusing** and **shared music**.
They run on Firebase, Google's free app backend. The free "Spark" plan is plenty for a group of friends, and no credit card is needed.

## 1. Create a Firebase project
1. Go to https://console.firebase.google.com and sign in with Google.
2. Click **Create a project**, give it a name (for example `focus-space`) and click through. Google Analytics is optional; you can turn it off.

## 2. Turn on Google sign-in
1. In the left menu: **Build → Authentication → Get started**.
2. Under **Sign-in method**, choose **Google**, switch it **on**, pick your support email and **Save**.
3. Go to **Authentication → Settings → Authorized domains → Add domain** and add your website's domain, for example:
   - `your-name.github.io` (GitHub Pages)
   - `focus-space.onrender.com` (Render)

## 3. Create the database
1. In the left menu: **Build → Firestore Database → Create database**.
2. Choose a location close to you (for example `eur3` for Europe and the Middle East), then **Start in production mode**.
3. Open the **Rules** tab, delete everything there, paste the full contents of **`firestore.rules`** from this project and click **Publish**.

## 4. Connect your website
1. Click the ⚙️ gear next to **Project overview → Project settings**.
2. Under **Your apps**, click the **`</>`** (Web) icon, give it a name and click **Register app**.
3. Firebase shows a `firebaseConfig = { … }` block. Copy the values between the braces.
4. Open **`firebase-config.js`** in your project (you can edit it directly on GitHub with the ✏️ pencil) and paste them in, like this:

```js
window.FIREBASE_CONFIG = {
  apiKey: "AIza…",
  authDomain: "focus-space-1234.firebaseapp.com",
  projectId: "focus-space-1234",
  storageBucket: "focus-space-1234.appspot.com",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abc123",
};
```

5. Commit the change. GitHub Pages or Render will update your site in a minute.

> These config values are **meant to be public**. They only identify your project, and your data is protected by the rules you published in step 3.

## 5. Use it
- Open your site → the **Rooms** button (the people icon) → **Sign in with Google**. That's it: you're in the **Main room** with everyone else who signs in.
- Want a separate room? Press **Rooms** inside the main room.
- **Create a room**: choose **Private** (only people with the invite link or code can join) or **Public** (listed for everyone on your site).
- Click **Copy invite link** and send it to your friends. Opening the link takes them straight into the room.
- **Chat** tab: talk while you work.
- **People** tab: see who's online, whether they're focusing or on a break, their task and tag.
- **Timer & music** tab:
  - **Shared timer**: when anyone starts, pauses, skips or changes the timer in Focus view, everyone's timer follows. Turn off *My timer follows the room* to use your own timer while staying in the room.
  - **Room music**: play something in Music, then press **Share what I'm playing**. Everyone hears it unless they turn off *Play the room's music for me*. **Turn off for everyone** stops it for the whole room.

## Troubleshooting
- **"Add this website to Firebase → Authorized domains"**: do step 2.3 for the exact domain in your address bar.
- **"Permission denied"**: the rules from step 3.3 weren't published. Paste them again and click **Publish**.
- **The sign-in popup closes immediately**: allow popups for your site in the browser.
- Rooms don't work when you open `index.html` as a file. Use your live website.
