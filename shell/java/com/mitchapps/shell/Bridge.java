package com.mitchapps.shell;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;

/** Everything the web interface can ask the phone to do. Exposed to JavaScript as window.Native. */
public class Bridge {
    private final MainActivity a;

    Bridge(MainActivity a) { this.a = a; }

    private void ui(Runnable r) { a.runOnUiThread(r); }

    @JavascriptInterface
    public String info() {
        JSONObject o = new JSONObject();
        try {
            PackageInfo p = a.getPackageManager().getPackageInfo(a.getPackageName(), 0);
            o.put("platform", "android");
            o.put("version", p.versionName);
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("secure", a.deviceSecure());
            o.put("notify", Reminders.allowed(a));
            o.put("night", a.isNight());
        } catch (Exception ignored) { }
        return o.toString();
    }

    @JavascriptInterface
    public void share(final String text) {
        ui(new Runnable() { public void run() {
            Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
            a.startActivity(Intent.createChooser(i, "Share"));
        }});
    }

    /** Shares a file (for example a picture) that the page made, given as base64. */
    @JavascriptInterface
    public void shareFile(final String name, final String mime, final String base64, final String text) {
        ui(new Runnable() { public void run() {
            try {
                File dir = new File(a.getCacheDir(), "shared");
                dir.mkdirs();
                String safe = name.replaceAll("[^A-Za-z0-9._-]", "_");
                FileOutputStream os = new FileOutputStream(new File(dir, safe));
                os.write(Base64.decode(base64, Base64.DEFAULT));
                os.close();
                Uri u = FilesProvider.uriFor(a, safe);
                Intent i = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, u);
                if (text != null && text.length() > 0) i.putExtra(Intent.EXTRA_TEXT, text);
                i.setClipData(ClipData.newRawUri(safe, u));
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                a.startActivity(Intent.createChooser(i, "Share"));
            } catch (Exception e) {
                Toast.makeText(a, "Could not share that", Toast.LENGTH_SHORT).show();
            }
        }});
    }

    @JavascriptInterface
    public void copy(final String text) {
        ui(new Runnable() { public void run() {
            ClipboardManager cm = (ClipboardManager) a.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("text", text));
        }});
    }

    @JavascriptInterface
    public void open(final String url) {
        ui(new Runnable() { public void run() { a.openExternal(url); }});
    }

    @JavascriptInterface
    public void toast(final String msg) {
        ui(new Runnable() { public void run() { Toast.makeText(a, msg, Toast.LENGTH_SHORT).show(); }});
    }

    @SuppressWarnings("deprecation")
    @JavascriptInterface
    public void vibrate(int ms) {
        Vibrator v = (Vibrator) a.getSystemService(Context.VIBRATOR_SERVICE);
        if (v == null || !v.hasVibrator()) return;
        int d = Math.max(5, Math.min(ms, 600));
        if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(d, VibrationEffect.DEFAULT_AMPLITUDE));
        else v.vibrate(d);
    }

    @JavascriptInterface
    public void speech(final String cb, final String prompt) {
        ui(new Runnable() { public void run() { a.startSpeech(cb, prompt); }});
    }

    @JavascriptInterface
    public void pickContact(final String cb) {
        ui(new Runnable() { public void run() { a.pickContact(cb); }});
    }

    @JavascriptInterface
    public void saveFile(final String cb, final String name, final String mime, final String content) {
        ui(new Runnable() { public void run() { a.saveFile(cb, name, mime, content); }});
    }

    @JavascriptInterface
    public void unlock(final String cb, final String title) {
        ui(new Runnable() { public void run() { a.unlock(cb, title); }});
    }

    @JavascriptInterface
    public void askNotifications(final String cb) {
        ui(new Runnable() { public void run() { a.askNotifications(cb); }});
    }

    /** Replaces every scheduled reminder with this JSON list: [{id, when, title, body}]. */
    @JavascriptInterface
    public void setReminders(String json) {
        Reminders.save(a, json);
        Reminders.scheduleAll(a);
    }

    /** Sets what the home screen widget shows: {title, empty, lines:[{l, r, tone}]}. */
    @JavascriptInterface
    public void setWidget(String json) {
        Widget.save(a, json);
        Widget.refresh(a);
    }
}
