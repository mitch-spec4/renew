/* What the page can ask the phone to do, using Expo modules. The Android shell has the same calls in Bridge.java. */
import { Linking, Platform, Share, ToastAndroid, Vibration } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';

const CHANNEL = 'reminders';
// iPhones keep at most 64 waiting notifications per app
const MOST = Platform.OS === 'ios' ? 60 : 150;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false })
});

export async function phoneState(version) {
  const [level, perm] = await Promise.all([
    LocalAuthentication.getEnrolledLevelAsync().catch(() => 0),
    Notifications.getPermissionsAsync().catch(() => ({ granted: false }))
  ]);
  return { platform: Platform.OS, version, secure: level !== LocalAuthentication.SecurityLevel.NONE, notify: !!perm.granted };
}

async function askNotifications() {
  // Android only shows the permission question once a channel exists
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Reminders', importance: Notifications.AndroidImportance.HIGH });
  const now = await Notifications.getPermissionsAsync();
  return now.granted || (await Notifications.requestPermissionsAsync()).granted;
}

let wanted = null, running = null;
/** Replaces every waiting reminder. Calls that arrive while one is running are folded into the last one. */
export function setReminders(json) {
  if (json === wanted) return running || Promise.resolve();
  wanted = json;
  if (!running) running = (async () => {
    let done;
    while (done !== wanted) {
      done = wanted;
      if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(CHANNEL, { name: 'Reminders', importance: Notifications.AndroidImportance.HIGH });
      await Notifications.cancelAllScheduledNotificationsAsync();
      for (const r of JSON.parse(done).filter(x => x.when > Date.now()).slice(0, MOST)) {
        if (done !== wanted) break;
        await Notifications.scheduleNotificationAsync({
          identifier: r.id,
          content: { title: r.title, body: r.body, sound: true, data: { focus: r.id } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(r.when), channelId: CHANNEL }
        });
      }
    }
  })().catch(() => { wanted = null; }).finally(() => { running = null; });
  return running;
}

async function saveFile(name, mime, content) {
  let dir;
  try { dir = await Directory.pickDirectoryAsync(); } catch (e) { return { ok: false }; }
  try { dir.createFile(name, mime).write(content); return { ok: true }; } catch (e) { return { ok: false }; }
}

async function shareFile(name, mime, base64) {
  const f = new File(Paths.cache, name.replace(/[^A-Za-z0-9._-]/g, '_'));
  f.create({ overwrite: true });
  f.write(base64, { encoding: 'base64' });
  await Sharing.shareAsync(f.uri, { mimeType: mime });
}

async function unlock(title) {
  if (await LocalAuthentication.getEnrolledLevelAsync() === LocalAuthentication.SecurityLevel.NONE) return { ok: true, noLock: true };
  return { ok: (await LocalAuthentication.authenticateAsync({ promptMessage: title })).success };
}

const say = m => { if (Platform.OS === 'android') ToastAndroid.show(m, ToastAndroid.SHORT); };
export const open = url => Linking.openURL(url).catch(() => say('No app on this phone can open that link'));

/** Runs one call from the page. Calls that expect an answer pass its id first; `reply(id, value)` sends it. */
export async function handle({ m, a }, reply) {
  const answer = async (work, failed) => { let v = failed; try { v = await work(); } catch (e) { } reply(a[0], v); };
  switch (m) {
    case 'share': return Share.share({ message: a[0] }).catch(() => { });
    case 'shareFile': return shareFile(...a).catch(() => say('Could not share that'));
    case 'copy': return Clipboard.setStringAsync(a[0]);
    case 'open': return open(a[0]);
    case 'toast': return say(a[0]);
    case 'vibrate': return Vibration.vibrate(Math.max(5, Math.min(a[0], 600)));
    case 'saveFile': return answer(() => saveFile(a[1], a[2], a[3]), { ok: false });
    case 'unlock': return answer(() => unlock(a[1]), { ok: false });
    case 'askNotifications': return answer(askNotifications, false);
    case 'setReminders': return setReminders(a[0]);
    case 'speech': case 'pickContact': return reply(a[0], { error: 'unavailable' });
    // setWidget: Expo Go cannot add home screen widgets
  }
}
