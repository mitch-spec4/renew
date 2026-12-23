# Renew

Every expiry date in one place, so nothing lapses. Android app, version 1.0.

## Download on your Android phone
1. On your phone, open the latest release: https://github.com/mitch-spec4/renew/releases/latest (sign in to GitHub, since this repo is private).
2. Tap **Renew.apk** to download it, then open it.
3. If Android asks, allow your browser or Files app to install unknown apps, then tap Install.
4. If Play Protect says it doesn't know the developer, tap Install anyway.
5. For the widget: long-press your home screen, tap Widgets, find Renew and drag it out.

The same file is also in `dist/Renew-1.0.apk`.

## What it does
- Countdown to every expiry, with what needs renewing now and what renewals cost in the next 3 months.
- Phone reminders at your warning date, a week before, the day before, on the day and 3 days after.
- Home screen widget with a live countdown to your next 4 expiries.
- Photos of each document, kept privately in the app.
- Lock with your fingerprint or phone PIN.
- Renews every: tap "I renewed it today" and it works out the new expiry. Kenyan presets such as the business permit ending 31 Dec and the KRA return due 30 June.
- Renewal history, money spent this year, a 12-month cost chart, filters by car or person, renew-online links, calendar (.ics) export, backup with photos.

## Code
```
renew/www/          the app itself (index.html, renew.js, config.js)
renew/res/          app name, colours, themes
shell/java/      the Android part (screen, phone bridge, reminders, widget, file sharing)
shell/web/       platform.js (phone features and future services) and fonts
tools/build.sh   builds a signed APK:  tools/build.sh 2 1.1   (version code, version name)
tests/           node tests/renew.test.js  (needs jsdom and fake-indexeddb)
```
The build needs the signing key in `signing/`, which is kept off GitHub on purpose. Every update must be signed with the same key, or phones will refuse to install it over the old version.

## Ready for publishing later
All outside services go through `shell/web/platform.js` and `renew/www/config.js`:
- **Sign-in:** `App.auth`. Set `auth.provider` and add the provider's SDK (Firebase Auth or Supabase Auth).
- **Cloud sync and backup:** every save passes through `App.store.set`, which feeds `App.sync`. Set `cloud.provider`, url and key.
- **Email:** `App.mail.send({to, subject, body})` opens the mail app today. Set `email.provider: 'server'` and an `endpoint` to send directly.
- **Play Store:** needs an app bundle (.aab), a privacy policy and a Play Console account.
