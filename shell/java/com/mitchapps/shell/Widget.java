package com.mitchapps.shell;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

/**
 * Home screen widget. The page sends {title, empty, lines:[{l, r, date, tone}]} with Native.setWidget.
 * A line with a date (YYYY-MM-DD) shows a live countdown, worked out each time the widget redraws.
 */
public class Widget extends AppWidgetProvider {
    static final String PREFS = "native", KEY = "widget";
    static final int ROWS = 4;

    static void save(Context c, String json) {
        c.getSharedPreferences(PREFS, 0).edit().putString(KEY, json).apply();
    }

    static void refresh(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, Widget.class));
        if (ids != null && ids.length > 0) draw(c, m, ids);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        draw(c, m, ids);
    }

    static long daysUntil(String ymd) {
        try {
            String[] p = ymd.split("-");
            Calendar t = Calendar.getInstance();
            Calendar d = (Calendar) t.clone();
            d.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), 12, 0, 0);
            t.set(Calendar.HOUR_OF_DAY, 12); t.set(Calendar.MINUTE, 0); t.set(Calendar.SECOND, 0);
            return Math.round((d.getTimeInMillis() - t.getTimeInMillis()) / 86400000.0);
        } catch (Exception e) {
            return Long.MIN_VALUE;
        }
    }

    static String countdown(long d) {
        if (d < 0) return (-d) + (d == -1 ? " day ago" : " days ago");
        if (d == 0) return "Today";
        if (d == 1) return "Tomorrow";
        if (d <= 60) return d + " days";
        if (d < 730) return Math.round(d / 30.4) + " months";
        return String.format("%.1f years", d / 365.0);
    }

    static int id(Context c, String name) {
        return c.getResources().getIdentifier(name, "id", c.getPackageName());
    }

    static void draw(Context c, AppWidgetManager m, int[] ids) {
        int layout = c.getResources().getIdentifier("widget", "layout", c.getPackageName());
        RemoteViews v = new RemoteViews(c.getPackageName(), layout);
        String title = c.getApplicationInfo().loadLabel(c.getPackageManager()).toString();
        String empty = "Open the app to get started";
        JSONArray lines = new JSONArray();
        try {
            JSONObject o = new JSONObject(c.getSharedPreferences(PREFS, 0).getString(KEY, "{}"));
            title = o.optString("title", title);
            empty = o.optString("empty", empty);
            lines = o.optJSONArray("lines");
            if (lines == null) lines = new JSONArray();
        } catch (Exception ignored) { }
        v.setTextViewText(id(c, "w_title"), title);
        int shown = 0;
        for (int k = 0; k < ROWS; k++) {
            int row = id(c, "w_row" + k);
            JSONObject l = lines.optJSONObject(k);
            if (l == null) { v.setViewVisibility(row, View.GONE); continue; }
            String right = l.optString("r", "");
            String tone = l.optString("tone", "");
            String date = l.optString("date", "");
            if (date.length() == 10) {
                long d = daysUntil(date);
                if (d != Long.MIN_VALUE) {
                    right = countdown(d);
                    int warn = l.optInt("warn", 30);
                    tone = d < 0 ? "late" : d <= warn ? "soon" : "ok";
                }
            }
            int color = Color.WHITE;
            if (tone.equals("late")) color = Color.rgb(255, 138, 128);
            else if (tone.equals("soon")) color = Color.rgb(255, 204, 128);
            else if (tone.equals("ok")) color = Color.rgb(165, 240, 196);
            v.setViewVisibility(row, View.VISIBLE);
            v.setTextViewText(id(c, "w_l" + k), l.optString("l", ""));
            v.setTextViewText(id(c, "w_r" + k), right);
            v.setTextColor(id(c, "w_r" + k), color);
            shown++;
        }
        v.setViewVisibility(id(c, "w_empty"), shown == 0 ? View.VISIBLE : View.GONE);
        v.setTextViewText(id(c, "w_empty"), empty);
        Intent open = new Intent(c, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(id(c, "w_root"), pi);
        m.updateAppWidget(ids, v);
    }
}
