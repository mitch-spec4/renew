package com.mitchapps.shell;

import android.Manifest;
import android.app.Activity;
import android.app.KeyguardManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.ContactsContract;
import android.provider.MediaStore;
import android.speech.RecognizerIntent;
import android.view.View;
import android.view.WindowInsets;
import android.widget.LinearLayout;
import android.view.Window;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.File;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import java.io.OutputStream;
import java.util.ArrayList;

/**
 * One screen that hosts the app's web interface (assets/www/index.html) and
 * gives it phone features through the "Native" JavaScript bridge.
 */
public class MainActivity extends Activity {
    static final int REQ_FILE = 11, REQ_SPEECH = 12, REQ_CONTACT = 13, REQ_SAVE = 14, REQ_UNLOCK = 15, REQ_NOTIFY = 16;

    /** The app's pages are served from this https address inside the app, so storage works as on the web. */
    static final String HOST = "appassets.androidplatform.net";
    static final String HOME = "https://" + HOST + "/www/index.html";

    WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private Uri cameraUri;
    private String pendingSave;
    private String pendingSpeechCb, pendingContactCb, pendingSaveCb, pendingUnlockCb, pendingNotifyCb;
    private String pendingFocus;
    private boolean pageReady;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Window w = getWindow();
        int brand = brandColor();
        w.setStatusBarColor(brand);
        w.setNavigationBarColor(isNight() ? Color.rgb(14, 14, 22) : Color.WHITE);
        if (!isNight() && Build.VERSION.SDK_INT >= 26) {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }

        web = new WebView(this);
        web.setBackgroundColor(isNight() ? Color.rgb(14, 14, 22) : Color.WHITE);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(this), "Native");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return handleUrl(r.getUrl().toString());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return handleUrl(url);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return asset(r.getUrl());
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                pageReady = true;
                if (pendingFocus != null) {
                    js("window.__native&&__native.focus(" + JSONObject.quote(pendingFocus) + ")");
                    pendingFocus = null;
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                return openChooser(cb, p);
            }
        });
        // Android 15 draws apps under the status bar, so pad the page by the bars and the keyboard ourselves
        final LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(isNight() ? Color.rgb(14, 14, 22) : Color.WHITE);
        final View statusBg = new View(this);
        statusBg.setBackgroundColor(brand);
        root.addView(statusBg, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0));
        root.addView(web, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));
        // the window has no insets controller until its content is set, so this comes first
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
            android.view.WindowInsetsController c = w.getInsetsController();
            if (c != null) c.setSystemBarsAppearance(isNight() ? 0 : android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS,
                    android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS | android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                    android.graphics.Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                    android.graphics.Insets ime = in.getInsets(WindowInsets.Type.ime());
                    LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams) statusBg.getLayoutParams();
                    lp.height = bars.top;
                    statusBg.setLayoutParams(lp);
                    v.setPadding(bars.left, 0, bars.right, Math.max(bars.bottom, ime.bottom));
                    return WindowInsets.CONSUMED;
                }
            });
        }
        readFocus(getIntent());
        web.loadUrl(HOME);
    }

    int brandColor() {
        int id = getResources().getIdentifier("brand", "color", getPackageName());
        return id == 0 ? Color.BLACK : getResources().getColor(id, getTheme());
    }

    boolean isNight() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    private void readFocus(Intent i) {
        if (i == null) return;
        String f = i.getStringExtra("focus");
        if (f == null) return;
        if (pageReady) js("window.__native&&__native.focus(" + JSONObject.quote(f) + ")");
        else pendingFocus = f;
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        readFocus(i);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (pageReady) js("window.__native&&__native.resume()");
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (pageReady) js("window.__native&&__native.pause()");
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (!pageReady) { super.onBackPressed(); return; }
        web.evaluateJavascript("(window.__native&&__native.back())?'1':'0'", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String v) {
                if (v == null || !v.contains("1")) finish();
            }
        });
    }

    /** Runs JavaScript in the page on the UI thread. */
    void js(final String code) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (web != null) web.evaluateJavascript(code, null);
            }
        });
    }

    /** Sends a result back to a JavaScript promise waiting on callback id cb. The payload is JSON: a JSONObject or JSON text. */
    void reply(String cb, Object payload) {
        if (cb == null) return;
        String json = payload == null ? "null" : payload.toString();
        js("window.__native&&__native.done(" + JSONObject.quote(cb) + "," + json + ")");
    }

    boolean handleUrl(String url) {
        if (url.startsWith("https://" + HOST + "/")) return false;
        openExternal(url);
        return true;
    }

    WebResourceResponse asset(Uri u) {
        if (!HOST.equals(u.getHost())) return null;
        String path = u.getPath();
        if (path == null || path.contains("..")) return null;
        if (path.startsWith("/")) path = path.substring(1);
        try {
            InputStream in = getAssets().open(path);
            String mime = mimeOf(path);
            WebResourceResponse res = new WebResourceResponse(mime, mime.startsWith("text") || mime.endsWith("javascript") ? "utf-8" : null, in);
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-cache");
            res.setResponseHeaders(h);
            return res;
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
        }
    }

    static String mimeOf(String p) {
        p = p.toLowerCase();
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    void openExternal(String url) {
        try {
            Intent i;
            if (url.startsWith("intent:")) i = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
            else i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            Toast.makeText(this, "No app on this phone can open that link", Toast.LENGTH_SHORT).show();
        }
    }

    // ---- file picker (photos of documents, backup restore) ----
    private boolean openChooser(ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams p) {
        if (fileCallback != null) fileCallback.onReceiveValue(null);
        fileCallback = cb;
        Intent pick;
        try {
            pick = p.createIntent();
        } catch (Exception e) {
            pick = new Intent(Intent.ACTION_GET_CONTENT).setType("*/*");
        }
        pick.addCategory(Intent.CATEGORY_OPENABLE);
        if (p.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE)
            pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        boolean images = false;
        for (String t : p.getAcceptTypes()) if (t != null && t.startsWith("image")) images = true;
        // phones label backup files differently, so a strict type can grey them out
        if (!images) pick.setType("*/*").removeExtra(Intent.EXTRA_MIME_TYPES);
        Intent chooser = Intent.createChooser(pick, images ? "Add a photo" : "Choose a file");
        cameraUri = null;
        if (images) {
            try {
                File dir = new File(getCacheDir(), "shared");
                dir.mkdirs();
                String name = "photo-" + System.currentTimeMillis() + ".jpg";
                new File(dir, name).createNewFile();
                cameraUri = FilesProvider.uriFor(this, name);
                Intent cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
                cam.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
                cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                cam.setClipData(ClipData.newRawUri("photo", cameraUri));
                if (p.isCaptureEnabled()) chooser = cam;
                else chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{cam});
            } catch (Exception ignored) {
                cameraUri = null;
            }
        }
        try {
            startActivityForResult(chooser, REQ_FILE);
        } catch (ActivityNotFoundException e) {
            fileCallback = null;
            return false;
        }
        return true;
    }

    // ---- things the bridge asks for ----
    void startSpeech(String cb, String prompt) {
        pendingSpeechCb = cb;
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_PROMPT, prompt);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        try {
            startActivityForResult(i, REQ_SPEECH);
        } catch (ActivityNotFoundException e) {
            pendingSpeechCb = null;
            reply(cb, "{\"error\":\"unavailable\"}");
        }
    }

    void pickContact(String cb) {
        pendingContactCb = cb;
        Intent i = new Intent(Intent.ACTION_PICK, ContactsContract.CommonDataKinds.Phone.CONTENT_URI);
        try {
            startActivityForResult(i, REQ_CONTACT);
        } catch (ActivityNotFoundException e) {
            pendingContactCb = null;
            reply(cb, "{\"error\":\"unavailable\"}");
        }
    }

    void saveFile(String cb, String name, String mime, String content) {
        pendingSaveCb = cb;
        pendingSave = content;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(mime);
        i.putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(i, REQ_SAVE);
        } catch (ActivityNotFoundException e) {
            pendingSaveCb = null;
            reply(cb, "{\"ok\":false}");
        }
    }

    @SuppressWarnings("deprecation")
    void unlock(String cb, String title) {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        if (km == null || !km.isDeviceSecure()) { reply(cb, "{\"ok\":true,\"noLock\":true}"); return; }
        Intent i = km.createConfirmDeviceCredentialIntent(title, "Use your fingerprint, face or phone PIN");
        if (i == null) { reply(cb, "{\"ok\":true,\"noLock\":true}"); return; }
        pendingUnlockCb = cb;
        startActivityForResult(i, REQ_UNLOCK);
    }

    boolean deviceSecure() {
        KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && km.isDeviceSecure();
    }

    void askNotifications(String cb) {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            pendingNotifyCb = cb;
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY);
        } else {
            reply(cb, Reminders.allowed(this) ? "true" : "false");
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        if (code == REQ_NOTIFY) {
            boolean ok = res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED;
            String cb = pendingNotifyCb;
            pendingNotifyCb = null;
            reply(cb, ok ? "true" : "false");
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code == REQ_FILE) {
            Uri[] out = null;
            if (result == RESULT_OK) {
                ArrayList<Uri> list = new ArrayList<>();
                if (data != null && data.getClipData() != null) {
                    for (int k = 0; k < data.getClipData().getItemCount(); k++) list.add(data.getClipData().getItemAt(k).getUri());
                } else if (data != null && data.getData() != null) {
                    list.add(data.getData());
                } else if (cameraUri != null) {
                    list.add(cameraUri);
                }
                // the camera answers with the clip data we set, so keep only real files
                if (list.size() == 1 && cameraUri != null && list.get(0).equals(cameraUri) && FilesProvider.size(this, cameraUri) == 0) list.clear();
                if (!list.isEmpty()) out = list.toArray(new Uri[0]);
            }
            if (fileCallback != null) fileCallback.onReceiveValue(out);
            fileCallback = null;
        } else if (code == REQ_SPEECH) {
            String cb = pendingSpeechCb;
            pendingSpeechCb = null;
            String text = null;
            if (result == RESULT_OK && data != null) {
                ArrayList<String> r = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                if (r != null && !r.isEmpty()) text = r.get(0);
            }
            try {
                JSONObject o = new JSONObject();
                if (text != null) o.put("text", text); else o.put("error", "cancelled");
                reply(cb, o);
            } catch (Exception e) { reply(cb, null); }
        } else if (code == REQ_CONTACT) {
            String cb = pendingContactCb;
            pendingContactCb = null;
            JSONObject o = new JSONObject();
            try {
                if (result == RESULT_OK && data != null && data.getData() != null) {
                    Cursor c = getContentResolver().query(data.getData(), new String[]{
                            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                            ContactsContract.CommonDataKinds.Phone.NUMBER}, null, null, null);
                    if (c != null) {
                        if (c.moveToFirst()) {
                            o.put("name", c.getString(0));
                            o.put("phone", c.getString(1));
                        }
                        c.close();
                    }
                }
                if (!o.has("name")) o.put("error", "cancelled");
            } catch (Exception e) {
                try { o.put("error", "failed"); } catch (Exception ignored) { }
            }
            reply(cb, o);
        } else if (code == REQ_SAVE) {
            String cb = pendingSaveCb;
            pendingSaveCb = null;
            boolean ok = false;
            if (result == RESULT_OK && data != null && data.getData() != null && pendingSave != null) {
                try {
                    OutputStream os = getContentResolver().openOutputStream(data.getData(), "wt");
                    if (os != null) {
                        os.write(pendingSave.getBytes("UTF-8"));
                        os.close();
                        ok = true;
                    }
                } catch (Exception ignored) { }
            }
            pendingSave = null;
            reply(cb, ok ? "{\"ok\":true}" : "{\"ok\":false}");
        } else if (code == REQ_UNLOCK) {
            String cb = pendingUnlockCb;
            pendingUnlockCb = null;
            reply(cb, result == RESULT_OK ? "{\"ok\":true}" : "{\"ok\":false}");
        }
    }
}
