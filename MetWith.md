# MetWith — Meeting Records 🎙️

A voice-activated app to record the people you meet: their **name**, the **date & time**,
**where you met them**, and their **contact details**. Everything is captured by talking —
no typing required — and stored privately on your own phone.

It's a **Progressive Web App (PWA)**: a website that installs onto your phone like a normal
app, runs offline, and keeps all data on the device.

---

## How to use it on your phone

You need to open it from a web address served over **HTTPS** (microphone access requires a
secure connection). The easiest free option is **GitHub Pages**:

1. In this repo on GitHub, go to **Settings → Pages**.
2. Under *Build and deployment*, set **Source: Deploy from a branch**, pick the
   `claude/mobile-meeting-records-app-btdOI` branch (or `main` after merging) and folder
   `/ (root)`, then **Save**.
3. After a minute, GitHub gives you a URL like `https://zimbandrew.github.io/zimbandrew/`.
4. Open that URL **on your phone** in Chrome (Android) or Safari (iOS).
5. Tap the browser menu → **Add to Home Screen**. Now it behaves like an installed app.

> The first time you use voice, the browser will ask permission to use the microphone —
> tap **Allow**.

### Try it locally first (optional)

From this folder, with Python installed (you're learning Python — perfect):

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` on the same computer. *(Note: some browsers only allow the
microphone on `localhost` or HTTPS — on a phone you'll want the GitHub Pages HTTPS link.)*

---

## Using the app

- **Big 🎙️ button (bottom centre):** Guided voice entry. The app asks you, one at a time:
  *who you met, where, their contact details, and any notes* — you just answer out loud.
  It fills in the form, sets the date & time to now, and you tap **Save**.
- **🎤 next to any field:** Dictate just that one field (great for fixing a single answer).
  Tap it again to stop.
- **⏱️ next to date/time:** Reset to the current moment.
- **Search 🎤 (top):** Find an old contact by speaking part of their name, place, or notes.
- **⬇️ Export:** Save a backup file (JSON) of all your records.
- **⬆️ Import:** Restore from a backup — handy when moving to a new phone.

Tap any record in the list to **edit**, **delete**, or **📇 Add to Contacts** it.

### Adding someone to your phone's Contacts

Open a saved record and tap **📇 Add to Contacts**. Your phone creates a contact card from
the name and details and offers to save it to your address book (on iPhone: tap **Create New
Contact** or **Add to Existing Contact**). The date, place and notes are kept in the contact's
*notes* field so you remember where you met. *(This is one-way — MetWith → your Contacts. A web
app can't silently change your address book, so you confirm each one; that's an Apple rule.)*

---

## Your privacy

All records are stored only in your phone's browser storage (`localStorage`). Nothing is sent
anywhere — there is no server and no account. Because of that, **use Export now and then to
back up**, and don't clear the browser's site data unless you've exported first.

---

## What's in here

| File | Purpose |
|------|---------|
| `index.html` | The app's screen layout |
| `css/styles.css` | Styling (dark, mobile-friendly) |
| `js/app.js` | All the logic: voice recognition, storage, search, export/import |
| `manifest.webmanifest` | Makes it installable as an app |
| `sw.js` | Service worker — lets it work offline |
| `icons/icon.svg` | App icon |

---

## Voice support

The app always tries the **best voice method your device supports**, automatically:

- **If your device can do true "tap-and-talk"** (Android, desktop Chrome, and **newer iPhones /
  iPads**): tap the big **🎙️** button and the app interviews you out loud — who you met, where,
  their contact details, notes — and you just answer. Or tap the **🎤** beside any single box to
  dictate just that one. Allow the microphone the first time it asks.
- **If your device can't** (older iPhone/iPad Safari): the app automatically switches to your
  **keyboard's own microphone** — tap a box, press the **🎤** key next to the space bar, and
  talk. A one-time tip explains this, and the app remembers your device's choice.
  *(If the keyboard has no 🎤 key, turn it on in **Settings → General → Keyboard → Enable
  Dictation**.)*

You never have to choose — the app works it out. And you can always just **type** instead.
