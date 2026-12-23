# Renew

Every expiry date in one place, so nothing lapses. Android app, version 1.3.

## Download on your Android phone
Needs Android 7 or newer.
1. On your phone, open [dist/Renew-1.3.apk](dist/Renew-1.3.apk) in your browser.
2. Tap the download button (Download raw file) to save Renew-1.3.apk, then open it.
3. If Android asks, allow your browser or Files app to install unknown apps, then tap Install.
4. If Play Protect says it doesn't know the developer, tap Install anyway.
5. When you save your first item, tap Allow so Renew can remind you.
6. For the widget: long-press your home screen, tap Widgets, find Renew and drag it out.

**Already have 1.0?** Versions from 1.1 are signed with a new key, so Android will not install it over 1.0. In 1.0, open Settings and tap "Back up everything to a file" (1.0 says "Backup not saved" even when it worked, so check the file is there). Then uninstall 1.0, install 1.3, and use "Restore from a backup file".

## New in 1.3
- Shows a banner when a newer version is ready to download, and has "Check for updates" in Settings.

## New in 1.2
- Homepage with sign-up and sign-in. Items stay on the phone; accounts do not sync them yet.

## New in 1.1
- Opens on phones in dark mode (1.0 crashed at launch on Android 11 and newer).
- Fingerprint or PIN lock can be turned on and unlocked.
- Asks for permission to send reminders when you save your first item (Android 13 and newer).
- Business permit and KRA items move on a year when renewed, and are counted once in the cost forecast.
- Backups report correctly whether they were saved, and any backup file can be picked when restoring.

## What it does
- Countdown to every expiry, with what needs renewing now and what renewals cost in the next 3 months.
- Phone reminders at your warning date, a week before, the day before, on the day and 3 days after.
- Home screen widget with a live countdown to your next 4 expiries.
- Photos of each document, kept privately in the app.
- Lock with your fingerprint or phone PIN.
- Renews every: tap "I renewed it today" and it works out the new expiry. Kenyan presets such as the business permit ending 31 Dec and the KRA return due 30 June.
- Renewal history, money spent this year, a 12-month cost chart, filters by car or person, renew-online links, calendar (.ics) export, backup with photos.

## Run it in Expo Go
The `expo/` folder runs the same app inside Expo Go (SDK 58) on Android and iPhone:
```
cd expo && npm install && npm start      then scan the code with Expo Go
```
Expo Go cannot show the home screen widget, and it keeps its own items, separate from the installed app. After changing `renew/www` or `shell/web`, run `node tools/build_expo.js`.

## Code
```
renew/www/          the app itself (index.html, renew.js, config.js)
renew/res/          app name, colours, themes
shell/java/      the Android part (screen, phone bridge, reminders, widget, file sharing)
shell/web/       platform.js (phone features and future services) and fonts
tools/build.sh   builds a signed APK:  tools/build.sh 5 1.4   (version code, version name)
expo/            the Expo version: App.js (screen), phone.js (phone features), web.js (made by tools/build_expo.js)
tests/           node tests/renew.test.js  (needs jsdom and fake-indexeddb)
```
To release an update: raise `version` in `renew/www/config.js`, build the APK, then change `dist/latest.json` to the new version and APK link. Phones see it once both files are on `main`.

The build needs the signing key in `signing/`, which is kept off GitHub on purpose. Every update must be signed with the same key, or phones will refuse to install it over the old version.

## Ready for publishing later
All outside services go through `shell/web/platform.js` and `renew/www/config.js`:
- **Sign-up and sign-in:** `App.auth` uses Supabase Auth. Set `auth.provider: 'supabase'`, `url` and `key` (the publishable key) in `config.js`. Until then the homepage shows only "Get started". Accounts do not sync items yet.
- **Cloud sync and backup:** every save passes through `App.store.set`, which feeds `App.sync`. Set `cloud.provider`, url and key.
- **Email:** `App.mail.send({to, subject, body})` opens the mail app today. Set `email.provider: 'server'` and an `endpoint` to send directly.
- **Play Store:** needs an app bundle (.aab), a privacy policy and a Play Console account.
