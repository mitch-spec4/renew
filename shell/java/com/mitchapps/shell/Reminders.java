package com.mitchapps.shell;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Phone notifications that fire even when the app is closed. The page sends the full list with
 * Native.setReminders; this class keeps it, sets an alarm for each, shows the notification when the
 * alarm goes off, and sets them all again after the phone restarts.
 */
public class Reminders extends BroadcastReceiver {
    static final String PREFS = "native", KEY = "reminders", KEY_SET = "scheduledIds", CHANNEL = "reminders";

    static boolean allowed(Context c) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        return nm != null && nm.areNotificationsEnabled();
    }

    static void save(Context c, String json) {
        c.getSharedPreferences(PREFS, 0).edit().putString(KEY, json == null ? "[]" : json).apply();
    }

    private static PendingIntent alarmIntent(Context c, String id, String title, String body, int flags) {
        Intent i = new Intent(c, Reminders.class);
        i.setAction(c.getPackageName() + ".REMIND");
        i.setData(Uri.parse("remind://" + c.getPackageName() + "/" + Uri.encode(id)));
        if (title != null) i.putExtra("title", title);
        if (body != null) i.putExtra("body", body);
        i.putExtra("id", id);
        return PendingIntent.getBroadcast(c, 0, i, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    static void scheduleAll(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, 0);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        // cancel what was set before
        try {
            JSONArray old = new JSONArray(p.getString(KEY_SET, "[]"));
            for (int k = 0; k < old.length(); k++) {
                PendingIntent pi = alarmIntent(c, old.getString(k), null, null, PendingIntent.FLAG_NO_CREATE);
                if (pi != null) { am.cancel(pi); pi.cancel(); }
            }
        } catch (Exception ignored) { }
        JSONArray set = new JSONArray();
        try {
            JSONArray list = new JSONArray(p.getString(KEY, "[]"));
            long now = System.currentTimeMillis();
            int count = 0;
            for (int k = 0; k < list.length() && count < 200; k++) {
                JSONObject r = list.getJSONObject(k);
                long when = r.optLong("when", 0);
                if (when <= now) continue;
                String id = r.optString("id", "r" + k);
                PendingIntent pi = alarmIntent(c, id, r.optString("title", ""), r.optString("body", ""), PendingIntent.FLAG_UPDATE_CURRENT);
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
                set.put(id);
                count++;
            }
        } catch (Exception ignored) { }
        p.edit().putString(KEY_SET, set.toString()).apply();
    }

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Reminders you set in the app");
        nm.createNotificationChannel(ch);
    }

    @SuppressWarnings("deprecation")
    static void show(Context c, String id, String title, String body) {
        ensureChannel(c);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(c, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra("focus", id);
        open.setData(Uri.parse("open://" + c.getPackageName() + "/" + Uri.encode(id)));
        PendingIntent pi = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        int icon = c.getResources().getIdentifier("ic_notify", "drawable", c.getPackageName());
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c);
        b.setSmallIcon(icon != 0 ? icon : android.R.drawable.ic_popup_reminder)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(pi);
        int colorId = c.getResources().getIdentifier("brand", "color", c.getPackageName());
        if (colorId != 0) b.setColor(c.getResources().getColor(colorId, null));
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        nm.notify(id.hashCode(), b.build());
    }

    @Override
    public void onReceive(Context c, Intent i) {
        String act = i.getAction() == null ? "" : i.getAction();
        if (act.endsWith(".REMIND")) {
            show(c, i.getStringExtra("id"), i.getStringExtra("title"), i.getStringExtra("body"));
            Widget.refresh(c);
        } else {
            // phone restarted, app updated, or the time changed
            scheduleAll(c);
            Widget.refresh(c);
        }
    }
}
