package kaneki.cli;
import android.app.Activity;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.content.Intent;
import android.net.Uri;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.util.List;
import java.util.Map;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;
import org.json.JSONObject;
public class MainActivity extends Activity {
    private WebView web;
    private android.webkit.ValueCallback<Uri[]> fileCb;
    private Uri camUri;
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == 4343) { String t = ""; try { java.util.ArrayList<String> m = data.getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS); if (m != null && m.size() > 0) t = m.get(0); } catch (Exception ignored) {} runJs("window.__kVoice&&window.__kVoice(" + JSONObject.quote(t) + ")"); return; }
        if (req != 4242 || fileCb == null) return;
        Uri[] r = null;
        if (res == RESULT_OK && data != null) {
            if (data.getData() != null) r = new Uri[]{ data.getData() };
            if (data.getClipData() != null && data.getClipData().getItemCount() > 0) {
                int n = data.getClipData().getItemCount(); r = new Uri[n];
                for (int k = 0; k < n; k++) r[k] = data.getClipData().getItemAt(k).getUri();
            }
        }
        if (r == null && res == RESULT_OK && camUri != null) r = new Uri[]{ camUri };
        camUri = null;
        fileCb.onReceiveValue(r); fileCb = null;
    }
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setBackgroundColor(0xFFF4EFE8);
        getWindow().getDecorView().setBackgroundColor(0xFFF4EFE8);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setDatabaseEnabled(true);
        s.setJavaScriptCanOpenWindowsAutomatically(true);
        web.addJavascriptInterface(new NativeHttp(), "KanekiNative");
        web.setWebChromeClient(new WebChromeClient() {
            public boolean onShowFileChooser(WebView v, android.webkit.ValueCallback<Uri[]> cb, FileChooserParams fp) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                String[] acc = fp.getAcceptTypes();
                boolean img = acc != null && acc.length > 0 && acc[0] != null && acc[0].startsWith("image");
                camUri = null;
                if (img && fp.isCaptureEnabled()) {
                    try {
                        android.content.ContentValues cv = new android.content.ContentValues();
                        cv.put(android.provider.MediaStore.Images.Media.DISPLAY_NAME, "zagent_" + System.currentTimeMillis() + ".jpg");
                        cv.put(android.provider.MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                        camUri = getContentResolver().insert(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cv);
                        Intent c = new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE);
                        c.putExtra(android.provider.MediaStore.EXTRA_OUTPUT, camUri);
                        startActivityForResult(c, 4242);
                        return true;
                    } catch (Exception e) { camUri = null; }
                }
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(img ? "image/*" : "*/*");
                if (fp.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                try { startActivityForResult(Intent.createChooser(i, "Choose file"), 4242); }
                catch (Exception e) { fileCb = null; cb.onReceiveValue(null); return false; }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url == null) return true;
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) {}
                    return true;
                }
                if (url.startsWith("file:") || url.startsWith("data:") || url.startsWith("about:") || url.startsWith("javascript:")) return true;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception ignored) {}
                return true;
            }
            public void onReceivedError(WebView v, int code, String desc, String failingUrl) { safeReload(); }
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                try { if (web != null) { ((android.view.ViewGroup) web.getParent()).removeView(web); web.destroy(); } } catch (Exception ignored) {}
                web = null; recreate(); return true;
            }
        });
        String html = readAsset("kaneki.html");
        if (html != null && html.length() > 1000) {
            web.loadDataWithBaseURL("file:///android_asset/", html, "text/html", "UTF-8", null);
        } else {
            web.loadDataWithBaseURL(null, "<html><body><h1>Z - Agent</h1><p>Asset missing: kaneki.html not packaged. Rebuild with assets folder included. Tapped button test:</p><button onclick=\"alert('click works')\">TEST CLICK</button></body></html>", "text/html", "UTF-8", null);
        }
    }
    private void runJs(final String js) {
        runOnUiThread(new Runnable() { public void run() { try { if (web != null) web.evaluateJavascript(js, null); } catch (Throwable ignored) {} } });
    }
    private void safeReload() {
        runOnUiThread(new Runnable() { public void run() { try {
            String h = readAsset("kaneki.html");
            if (h != null && web != null) { web.clearHistory(); web.loadDataWithBaseURL("file:///android_asset/", h, "text/html", "UTF-8", null); }
        } catch (Throwable ignored) {} } });
    }
    private String readAsset(String name) {
        try {
            InputStream in = getAssets().open(name);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) != -1) { out.write(buf, 0, n); }
            in.close();
            return new String(out.toByteArray(), "UTF-8");
        } catch (Exception e) {
            return null;
        }
    }
    static boolean visible = false;
    private int themeColor = 0xFFD9363E;
    private boolean prefBg() { return getSharedPreferences("z", 0).getBoolean("bg", false); }
    private boolean prefBubble() { return getSharedPreferences("z", 0).getBoolean("bubble", false); }
    private void bgStart() {
        try { Intent i = new Intent(this, BgService.class); i.putExtra("bubble", prefBubble()); i.putExtra("color", themeColor);
            if (android.os.Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i);
        } catch (Throwable ignored) {}
    }
    private void bgStop() { try { stopService(new Intent(this, BgService.class)); } catch (Throwable ignored) {} }
    private void appSettings(String action) {
        try { Intent i = new Intent(action); i.putExtra("android.provider.extra.APP_PACKAGE", getPackageName()); i.putExtra("app_package", getPackageName()); i.putExtra("app_uid", getApplicationInfo().uid); startActivity(i); }
        catch (Throwable e) { try { startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); } catch (Throwable ignored) {} }
    }
    @Override protected void onStart() { super.onStart(); visible = true; bgStop(); runJs("window.__kVis&&window.__kVis(1)"); }
    @Override protected void onStop() { super.onStop(); visible = false; runJs("window.__kVis&&window.__kVis(0)"); if (prefBg()) bgStart(); }
    @Override protected void onPause() { super.onPause(); if (web != null && prefBg()) { web.onResume(); web.resumeTimers(); } }
    @Override public void onRequestPermissionsResult(int rc, String[] p, int[] r) { super.onRequestPermissionsResult(rc, p, r); runJs("window.__kPermDone&&window.__kPermDone()"); }
    private long lastBack = 0;
    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("((window.__kSheetClose&&window.__kSheetClose())||(window.__kBack&&window.__kBack()))?'1':'0'", new android.webkit.ValueCallback<String>() {
            public void onReceiveValue(String v) {
                if (v == null || !v.contains("1")) {
                    if (System.currentTimeMillis() - lastBack < 2000) { finish(); }
                    else { lastBack = System.currentTimeMillis(); android.widget.Toast.makeText(MainActivity.this, "Press back again to exit", android.widget.Toast.LENGTH_SHORT).show(); }
                }
            }
        });
    }

    // Native HTTP bridge: lets the page call AI APIs without CORS blocks
    public class NativeHttp {
        @JavascriptInterface
        public void reload() { safeReload(); }
        @JavascriptInterface public void toast(final String m) { runOnUiThread(new Runnable(){ public void run(){ android.widget.Toast.makeText(MainActivity.this, m, android.widget.Toast.LENGTH_SHORT).show(); } }); }
        @JavascriptInterface public boolean isVisible() { return visible; }
        @JavascriptInterface public void notif(String title, String text) { try { BgService.notifyDone(MainActivity.this, title, text); } catch (Throwable ignored) {} }
        @JavascriptInterface public boolean notifEnabled() {
            try { if (android.os.Build.VERSION.SDK_INT >= 24) return ((android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE)).areNotificationsEnabled(); } catch (Throwable ignored) {}
            return true;
        }
        @JavascriptInterface public void askNotif() { runOnUiThread(new Runnable(){ public void run(){ try {
            BgService.channels(MainActivity.this);
            if (android.os.Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 77);
            else appSettings("android.settings.APP_NOTIFICATION_SETTINGS");
        } catch (Throwable ignored) {} } }); }
        @JavascriptInterface public void openNotifSettings() { runOnUiThread(new Runnable(){ public void run(){ appSettings("android.settings.APP_NOTIFICATION_SETTINGS"); } }); }
        @JavascriptInterface public boolean canOverlay() { return android.os.Build.VERSION.SDK_INT < 23 || android.provider.Settings.canDrawOverlays(MainActivity.this); }
        @JavascriptInterface public void askOverlay() { runOnUiThread(new Runnable(){ public void run(){ try {
            startActivity(new Intent("android.settings.action.MANAGE_OVERLAY_PERMISSION", Uri.parse("package:" + getPackageName())));
        } catch (Throwable e) { appSettings(null); } } }); }
        @JavascriptInterface public void setBg(boolean bg, boolean bubble, String color) {
            try { themeColor = android.graphics.Color.parseColor(color); } catch (Throwable ignored) {}
            getSharedPreferences("z", 0).edit().putBoolean("bg", bg).putBoolean("bubble", bubble).apply();
        }
        @JavascriptInterface public void vibrate(int ms) { try { ((android.os.Vibrator) getSystemService(VIBRATOR_SERVICE)).vibrate(ms); } catch (Throwable ignored) {} }
        @JavascriptInterface public void voice() { runOnUiThread(new Runnable(){ public void run(){ try {
            Intent i = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT, "Speak to Z - Agent");
            startActivityForResult(i, 4343);
        } catch (Throwable e) { runJs("window.__kVoice&&window.__kVoice(null)"); } } }); }
        @JavascriptInterface public String saveB64(String name, String b64) {
            try {
                byte[] data = android.util.Base64.decode(b64, android.util.Base64.DEFAULT);
                File dir = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS);
                File f = new File(dir, name);
                try { dir.mkdirs(); FileOutputStream o = new FileOutputStream(f); o.write(data); o.close(); return f.getAbsolutePath(); }
                catch (Throwable e) { File d2 = new File(getExternalFilesDir(null), "Downloads"); d2.mkdirs(); f = new File(d2, name); FileOutputStream o = new FileOutputStream(f); o.write(data); o.close(); return f.getAbsolutePath(); }
            } catch (Throwable e) { return ""; }
        }
        @JavascriptInterface public String saveText(String name, String text) {
            try {
                File dir = android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS);
                File f = new File(dir, name);
                try { dir.mkdirs(); FileOutputStream o = new FileOutputStream(f); o.write(text.getBytes("UTF-8")); o.close(); return f.getAbsolutePath(); }
                catch (Throwable e) { File d2 = new File(getExternalFilesDir(null), "Downloads"); d2.mkdirs(); f = new File(d2, name); FileOutputStream o = new FileOutputStream(f); o.write(text.getBytes("UTF-8")); o.close(); return f.getAbsolutePath(); }
            } catch (Throwable e) { return ""; }
        }

        @JavascriptInterface
        public void openUrl(final String u) { runOnUiThread(new Runnable(){ public void run(){ try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); } catch (Exception ignored) {} } }); }
        @JavascriptInterface
        public void request(final String cb, final String method, final String url, final String headersJson, final String body) {
            new Thread(new Runnable() { public void run() {
                int status = 0; String resp = ""; String err = null; JSONObject rh = new JSONObject();
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setRequestMethod(method);
                    c.setConnectTimeout(30000);
                    c.setReadTimeout(300000);
                    JSONObject h = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
                    Iterator<String> it = h.keys();
                    while (it.hasNext()) { String k = it.next(); c.setRequestProperty(k, h.getString(k)); }
                    if (body != null && !body.isEmpty() && !"GET".equals(method)) {
                        c.setDoOutput(true);
                        if (!h.has("Content-Type") && !h.has("content-type")) c.setRequestProperty("Content-Type", "application/json");
                        OutputStream os = c.getOutputStream(); os.write(body.getBytes("UTF-8")); os.close();
                    }
                    status = c.getResponseCode();
                    for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet()) { if (e.getKey() != null && e.getValue() != null && !e.getValue().isEmpty()) rh.put(e.getKey().toLowerCase(), e.getValue().get(0)); }
                    InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
                    if (in != null) {
                        ByteArrayOutputStream out = new ByteArrayOutputStream();
                        byte[] buf = new byte[8192]; int n;
                        while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
                        in.close(); resp = new String(out.toByteArray(), "UTF-8");
                    }
                } catch (Throwable e) { err = String.valueOf(e.getMessage() != null ? e.getMessage() : e.toString()); }
                finally { if (c != null) c.disconnect(); }
                final String js = "window['" + cb + "']&&window['" + cb + "'](" + status + "," + JSONObject.quote(resp) + "," + (err == null ? "null" : JSONObject.quote(err)) + "," + JSONObject.quote(rh.toString()) + ")";
                runJs(js);
            }}).start();
        }

        private File workspace() { File w = new File(getFilesDir(), "workspace"); w.mkdirs(); return w; }
        private void reply(String cb, JSONObject o) {
            final String js = "window['" + cb + "']&&window['" + cb + "'](" + o.toString() + ")";
            runJs(js);
        }
        // Run a real shell command (sh -c) in the app workspace
        @JavascriptInterface
        public void shell(final String cb, final String cmd, final String cwd) {
            new Thread(new Runnable() { public void run() {
                JSONObject o = new JSONObject();
                try {
                    File dir = (cwd != null && !cwd.isEmpty()) ? new File(cwd) : workspace();
                    if (!dir.isDirectory()) dir = workspace();
                    ProcessBuilder pb = new ProcessBuilder("sh", "-c", cmd);
                    pb.directory(dir); pb.redirectErrorStream(true);
                    pb.environment().put("HOME", workspace().getAbsolutePath());
                    pb.environment().put("DOWNLOADS", downloadsDir().getAbsolutePath());
                    final Process pr = pb.start();
                    final ByteArrayOutputStream out = new ByteArrayOutputStream();
                    Thread rd = new Thread(new Runnable() { public void run() { try { InputStream in = pr.getInputStream(); byte[] b = new byte[8192]; int n; while ((n = in.read(b)) != -1) { if (out.size() < 2000000) out.write(b, 0, n); } } catch (Exception ignored) {} } });
                    rd.start();
                    boolean done = false; long end = System.currentTimeMillis() + 300000;
                    while (System.currentTimeMillis() < end) { try { pr.exitValue(); done = true; break; } catch (IllegalThreadStateException x) { Thread.sleep(100); } }
                    if (!done) pr.destroy();
                    rd.join(2000);
                    o.put("code", done ? pr.exitValue() : 124);
                    o.put("out", new String(out.toByteArray(), "UTF-8") + (done ? "" : "\n[timed out after 300s]"));
                } catch (Throwable e) { try { o.put("code", 127); o.put("out", String.valueOf(e)); } catch (Exception ignored) {} }
                reply(cb, o);
            }}).start();
        }
        private File downloadsDir() { File d = getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS); if (d == null) d = new File(workspace(), "downloads"); d.mkdirs(); return d; }
        // Download a URL into the app's Downloads folder
        @JavascriptInterface
        public void download(final String cb, final String url, final String name) {
            new Thread(new Runnable() { public void run() {
                JSONObject o = new JSONObject();
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setInstanceFollowRedirects(true); c.setConnectTimeout(30000); c.setReadTimeout(600000);
                    int st = c.getResponseCode();
                    if (st >= 400) throw new Exception("HTTP " + st);
                    String fn = (name != null && !name.isEmpty()) ? name : new File(new URL(url).getPath()).getName();
                    if (fn == null || fn.isEmpty()) fn = "download_" + System.currentTimeMillis();
                    fn = fn.replaceAll("[^A-Za-z0-9._-]", "_");
                    File f = new File(downloadsDir(), fn);
                    InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(f);
                    byte[] b = new byte[65536]; int n; long tot = 0;
                    while ((n = in.read(b)) != -1) { fo.write(b, 0, n); tot += n; }
                    fo.close(); in.close();
                    o.put("ok", true); o.put("path", f.getAbsolutePath()); o.put("size", tot);
                } catch (Throwable e) { try { o.put("ok", false); o.put("out", String.valueOf(e.getMessage() != null ? e.getMessage() : e)); } catch (Exception ignored) {} }
                finally { if (c != null) c.disconnect(); }
                reply(cb, o);
            }}).start();
        }
    }
}
