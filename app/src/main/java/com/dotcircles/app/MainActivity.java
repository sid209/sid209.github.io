package com.dotcircles.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.preference.PreferenceManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ProgressBar;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Hybrid local app. User activity stays on device; read-only GitHub server content may update. */
public class MainActivity extends AppCompatActivity {

    private static final String LOCAL_HOST = "appassets.androidplatform.net";
    private static final String LOCAL_ORIGIN = "https://" + LOCAL_HOST;
    private static final String FORUM_ROOT = "www/forum";
    private static final String LOCAL_ENTRY_URL = LOCAL_ORIGIN + "/forum/circles.html";
    /* Dot Circles hosted read-only on sid209/sid209.github.io under dot-circles/.
       GitHub Pages custom domain discovered from repo CNAME. No user data is added. */
    private static final String GITHUB_WEBAPP_URL = "https://dreamersanddoersdevs.com/dot-circles/circles.html";
    private static final String ENTRY_URL = GITHUB_WEBAPP_URL.trim().isEmpty()
            ? LOCAL_ENTRY_URL : GITHUB_WEBAPP_URL.trim();
    private static final String MAINTENANCE_URL = "file:///android_res/raw/maintenance.html";
    private static final int FILE_CHOOSER_REQUEST = 1001;

    private WebView webView;
    private ProgressBar progressBar;
    private ValueCallback<Uri[]> filePathCallback;

    private boolean wasBackgrounded = false;
    private boolean gameLifecycleReady = false;
    private boolean maintenanceShowing = false;
    private boolean triedLocalFallback = false;

    private String deviceId;
    private String username;
    private PostDatabase postDatabase;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        if (getSupportActionBar() != null) getSupportActionBar().hide();
        setContentView(R.layout.activity_main);

        webView = findViewById(R.id.webView);
        progressBar = findViewById(R.id.progressBar);
        webView.setVisibility(View.INVISIBLE);
        webView.clearCache(true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setSupportZoom(false);
        settings.setTextZoom(100);
        settings.setAllowFileAccess(true);             // app-local fallback + generated local files; only read-only GitHub external content is allowed
        settings.setAllowContentAccess(true);          // local file chooser + generated local files
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMediaPlaybackRequiresUserGesture(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);

        webView.addJavascriptInterface(new NativeDownloadBridge(), "AndroidDownload");
        webView.addJavascriptInterface(new GameBridge(), "AndroidGame");
        webView.addJavascriptInterface(new AndroidPostQueue(), "AndroidPostQueue");
        webView.addJavascriptInterface(new AndroidRevenueNotify(), "AndroidRevenueNotify");
        webView.addJavascriptInterface(new AndroidNotifications(), "AndroidNotifications");

        PostEngagementNotification.createChannel(this);
        postDatabase = new PostDatabase(this);
        deviceId = generateDeviceId();
        String autoUsername = deviceId + ".circles";
        username = postDatabase.getUsernameByDeviceId(deviceId);
        if (username == null) {
            postDatabase.saveUser(autoUsername, deviceId);
            username = autoUsername;
        } else {
            postDatabase.touchUser(username);
        }

        webView.setWebViewClient(new LocalOnlyWebViewClient());
        webView.setWebChromeClient(new LocalWebChromeClient());

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (maintenanceShowing) return;
                if (webView.canGoBack()) webView.goBack();
                else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(ENTRY_URL);
        }

        hideSystemUI();
        handleDeepLink(getIntent());

        RevenueNotification.scheduleDaily(this);
        requestNotificationPermission();
    }

    /* ---------------- Local web content + read-only GitHub server content ---------------- */

    private final class LocalOnlyWebViewClient extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null) return true;
            String scheme = uri.getScheme();
            if (scheme == null) return true;

            if (isLocalUri(uri)) return false;
            // Permit read-only GitHub-hosted website/server content; block arbitrary external navigation.
            if (isGitHubContentUri(uri)) return false;
            if ("about".equalsIgnoreCase(scheme)
                    || "javascript".equalsIgnoreCase(scheme)
                    || "data".equalsIgnoreCase(scheme)
                    || "blob".equalsIgnoreCase(scheme)) return false;

            // Consume external links/navigation. Nothing external is opened or fetched.
            return true;
        }

        @Override
        public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri == null) return null;
            String scheme = uri.getScheme();
            if (scheme == null) return null;
            if (!"http".equalsIgnoreCase(scheme) && !"https".equalsIgnoreCase(scheme)) return null;

            if (!isLocalUri(uri)) {
                // Allow read-only GET fetching of GitHub-hosted server content. Nothing
                // about the user's local activity is added; external navigation stays blocked.
                if (isReadOnlyGitHubContent(uri, request)) return null;
                return blockedResponse();
            }
            return serveLocalAsset(uri);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (webView == null || request == null || !request.isForMainFrame()) return;
            recoverFromMainFrameFailure(view);
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            super.onReceivedHttpError(view, request, response);
            if (webView == null || request == null || !request.isForMainFrame()) return;
            recoverFromMainFrameFailure(view);
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            progressBar.setVisibility(View.VISIBLE);
            hideSystemUI();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            progressBar.setVisibility(View.GONE);
            hideSystemUI();
            injectDownloadShim();
            gameLifecycleReady = true;
            String u = url == null ? "" : url;
            maintenanceShowing = u.contains("maintenance.html");
            view.setVisibility(View.VISIBLE);
        }
    }

    private boolean isLocalUri(Uri uri) {
        if (!LOCAL_HOST.equalsIgnoreCase(uri.getHost())) return false;
        String scheme = uri.getScheme();
        return "https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme);
    }

    private WebResourceResponse serveLocalAsset(Uri uri) {
        String path = uri.getPath();
        if (path == null || !path.startsWith("/forum/") || path.contains("..")) return blockedResponse();

        String assetPath = FORUM_ROOT + path.substring("/forum".length());
        if (assetPath.endsWith("/")) assetPath += "circles.html";

        try {
            InputStream input = getAssets().open(assetPath);
            return new WebResourceResponse(mimeTypeFor(assetPath), encodingFor(assetPath), input);
        } catch (Exception ignored) {
            try {
                String decodedPath = Uri.decode(path);
                String decodedAssetPath = FORUM_ROOT + decodedPath.substring("/forum".length());
                InputStream input = getAssets().open(decodedAssetPath);
                return new WebResourceResponse(mimeTypeFor(decodedAssetPath), encodingFor(assetPath), input);
            } catch (Exception e) {
                WebResourceResponse response = blockedResponse();
                response.setStatusCodeAndReasonPhrase(404, "Not Found");
                return response;
            }
        }
    }

    /** Read-only GitHub-hosted GET requests only; no user data, no POST, no arbitrary internet. */
    private boolean isReadOnlyGitHubContent(Uri uri, WebResourceRequest request) {
        if (request == null) return false;
        String method = request.getMethod();
        if (method != null && !"GET".equalsIgnoreCase(method)) return false;
        return isGitHubContentUri(uri);
    }

    private boolean isGitHubContentUri(Uri uri) {
        if (uri == null) return false;
        if (!"https".equalsIgnoreCase(uri.getScheme())) return false;
        String host = uri.getHost();
        if (host == null) return false;
        String h = host.toLowerCase(java.util.Locale.ROOT);
        return h.equals("raw.githubusercontent.com")
                || h.endsWith(".github.io")
                || h.equals("github.com")
                || h.equals("dreamersanddoersdevs.com"); // sid209.github.io GitHub Pages custom domain
    }

    private boolean remoteGitHubWebAppConfigured() {
        return !ENTRY_URL.startsWith(LOCAL_ORIGIN);
    }

    private void recoverFromMainFrameFailure(WebView view) {
        if (remoteGitHubWebAppConfigured() && !triedLocalFallback) {
            triedLocalFallback = true;
            view.loadUrl(LOCAL_ENTRY_URL); // packaged app-local website + localStorage remain available offline
        } else {
            showMaintenance();
        }
    }

    private WebResourceResponse blockedResponse() {
        WebResourceResponse response = new WebResourceResponse(
                "text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
        response.setStatusCodeAndReasonPhrase(403, "Blocked");
        return response;
    }

    private String mimeTypeFor(String name) {
        String n = name.toLowerCase(java.util.Locale.ROOT);
        if (n.endsWith(".html") || n.endsWith(".htm")) return "text/html";
        if (n.endsWith(".css")) return "text/css";
        if (n.endsWith(".js")) return "text/javascript";
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".gif")) return "image/gif";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".mp3")) return "audio/mpeg";
        if (n.endsWith(".wav")) return "audio/wav";
        if (n.endsWith(".ogg")) return "audio/ogg";
        if (n.endsWith(".woff")) return "font/woff";
        if (n.endsWith(".woff2")) return "font/woff2";
        if (n.endsWith(".ttf")) return "font/ttf";
        if (n.endsWith(".otf")) return "font/otf";
        return "application/octet-stream";
    }

    private String encodingFor(String name) {
        String n = name.toLowerCase(java.util.Locale.ROOT);
        if (n.endsWith(".html") || n.endsWith(".htm") || n.endsWith(".css")
                || n.endsWith(".js") || n.endsWith(".json") || n.endsWith(".svg")
                || n.endsWith(".txt")) return "UTF-8";
        return null;
    }

    /* ---------------- Local browser chrome ---------------- */

    private final class LocalWebChromeClient extends WebChromeClient {
        @Override
        public boolean onJsConfirm(WebView view, String url, String message, final android.webkit.JsResult result) {
            try {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("Confirm")
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok, (d, w) -> result.confirm())
                        .setNegativeButton(android.R.string.cancel, (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
            } catch (Exception e) {
                result.cancel();
            }
            return true;
        }

        @Override
        public void onProgressChanged(WebView view, int newProgress) {
            progressBar.setProgress(newProgress);
            if (newProgress == 100) progressBar.setVisibility(View.GONE);
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (filePathCallback != null) filePathCallback.onReceiveValue(null);
            filePathCallback = callback;
            Intent intent = params.createIntent();
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
                startActivityForResult(intent, FILE_CHOOSER_REQUEST);
            } catch (ActivityNotFoundException e) {
                filePathCallback = null;
                nativeShowToast("No local file picker available", true);
                return false;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != FILE_CHOOSER_REQUEST) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        if (filePathCallback == null) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }

        Uri[] results = null;
        if (resultCode == Activity.RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                ClipData clipData = data.getClipData();
                int count = clipData.getItemCount();
                results = new Uri[count];
                for (int i = 0; i < count; i++) results[i] = clipData.getItemAt(i).getUri();
            } else if (data.getData() != null) {
                results = new Uri[]{data.getData()};
            }
        }
        filePathCallback.onReceiveValue(results);
        filePathCallback = null;
    }

    /* ---------------- Native local downloads ---------------- */

    public class NativeDownloadBridge {
        @JavascriptInterface
        public void saveBase64(String dataUrl, String filename, String mimeType) {
            if (dataUrl == null || filename == null) return;
            try {
                String pure = dataUrl;
                int comma = dataUrl.indexOf(',');
                if (comma >= 0) pure = dataUrl.substring(comma + 1);
                byte[] bytes = Base64.decode(pure, Base64.DEFAULT);
                if (mimeType == null || mimeType.isEmpty()) mimeType = "application/octet-stream";

                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mimeType);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                }

                Uri collection = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                        ? MediaStore.Downloads.EXTERNAL_CONTENT_URI
                        : MediaStore.Files.getContentUri("external");
                Uri item = getContentResolver().insert(collection, values);
                if (item == null) {
                    nativeShowToast("Could not create local file", true);
                    return;
                }
                try (OutputStream os = getContentResolver().openOutputStream(item)) {
                    if (os != null) {
                        os.write(bytes);
                        os.flush();
                    }
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    values.clear();
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    getContentResolver().update(item, values, null, null);
                }
                nativeShowToast("Saved to Downloads: " + filename, false);
            } catch (Exception e) {
                nativeShowToast("Download failed: " + e.getMessage(), true);
            }
        }
    }

    private void injectDownloadShim() {
        String shim =
                "(function(){" +
                " if(window.__androidDownloadShimInstalled)return;" +
                " window.__androidDownloadShimInstalled=true;" +
                " function blobToBase64(blob,cb){var r=new FileReader();r.onloadend=function(){cb(r.result);};r.readAsDataURL(blob);}" +
                " window.__androidDownload=function(blob,filename,mimeType){try{" +
                "  blobToBase64(blob,function(dataUrl){window.AndroidDownload.saveBase64(dataUrl,filename,mimeType||blob.type||'application/octet-stream');});" +
                " }catch(e){console.error('androidDownload error',e);}};" +
                " document.addEventListener('click',function(ev){" +
                "  var a=ev.target&&ev.target.closest?ev.target.closest('a[download]'):null;if(!a)return;" +
                "  var href=a.getAttribute('href')||'';if(href.indexOf('blob:')!==0)return;" +
                "  ev.preventDefault();ev.stopPropagation();" +
                "  fetch(href).then(function(r){return r.blob();}).then(function(b){window.__androidDownload(b,a.getAttribute('download')||'file',b.type);}).catch(function(e){console.error(e);});" +
                " },true);" +
                "})();";
        webView.evaluateJavascript(shim, null);
    }

    /* ---------------- Game + revenue bridges ---------------- */

    public class GameBridge {
        @JavascriptInterface public void onBackgrounded() { runOnUiThread(() -> dispatchGameLifecycle("pause")); }
        @JavascriptInterface public void onForegrounded() { runOnUiThread(() -> dispatchGameLifecycle("resume")); }
        @JavascriptInterface public void showToast(String msg) { nativeShowToast(msg, false); }
    }

    /** Local push notifications for post views/likes + inventory. No server pushes; no user data leaves. */
    public class AndroidNotifications {
        @JavascriptInterface
        public void notifyEngagement(String kind, String category, String postId, String title, int delta, int total) {
            PostEngagementNotification.notifyEngagement(
                    MainActivity.this, kind, category, postId, title, Math.max(0, delta), total);
        }

        @JavascriptInterface
        public void notifyViews(String category, String postId, String title, int delta, int total) {
            notifyEngagement(PostEngagementNotification.KIND_VIEWS, category, postId, title, delta, total);
        }

        @JavascriptInterface
        public void notifyLikes(String category, String postId, String title, int delta, int total) {
            notifyEngagement(PostEngagementNotification.KIND_LIKES, category, postId, title, delta, total);
        }

        @JavascriptInterface public int getActiveNotificationCount() { return PostEngagementNotification.activeNotificationCount(MainActivity.this); }
        @JavascriptInterface public int getScheduledNotificationCount() { return RevenueNotification.MIN_DAILY_NOTIFICATIONS; }
        @JavascriptInterface public int getNotificationCount() { return getActiveNotificationCount(); }
        @JavascriptInterface public boolean areNotificationsEnabled() { return PostEngagementNotification.notificationsEnabled(MainActivity.this); }

        @JavascriptInterface
        public String getNotificationSummary() {
            int active = getActiveNotificationCount();
            int scheduledDailyRevenue = RevenueNotification.MIN_DAILY_NOTIFICATIONS;
            org.json.JSONObject summary = new org.json.JSONObject();
            try {
                summary.put("active", active);
                summary.put("activeNotifications", active);
                summary.put("scheduledDailyRevenue", scheduledDailyRevenue);
                summary.put("scheduledNotificationCount", scheduledDailyRevenue);
                summary.put("notificationTypeCount", 5);
                summary.put("callSiteCount", 4);        // PostEngagement + RevenueNotification.notifySimple + revenue scheduled + earning-increase
                summary.put("channelCount", 2);
                summary.put("notificationsEnabled", areNotificationsEnabled());
                summary.put("kinds", new org.json.JSONArray(java.util.Arrays.asList(
                        "post_views",
                        "post_likes",
                        "revenue_daily",             // scheduled daily slots x5 + revenue summary id
                        "revenue_earning_increase",
                        "revenue_notify_simple")));
                summary.put("channels", new org.json.JSONArray(java.util.Arrays.asList(
                        PostEngagementNotification.CHANNEL_ID,
                        RevenueNotification.CHANNEL_ID)));
            } catch (Exception ignored) {}
            return summary.toString();
        }
    }

    public class AndroidRevenueNotify {
        @JavascriptInterface
        public void reportRevenueToday(String amount) {
            double value = 0.0;
            try { value = amount == null ? 0.0 : Double.parseDouble(amount.replace("$", "").replace(",", "").trim()); }
            catch (Exception ignored) { value = 0.0; }
            RevenueNotification.setRevenueToday(MainActivity.this, value);
        }

        @JavascriptInterface
        public void reportRevenueTodayNumber(double amount) {
            RevenueNotification.setRevenueToday(MainActivity.this, amount);
        }
    }


    /** Local identity only. Posts and activity remain in frontend local storage. */
    public class AndroidPostQueue {
        @JavascriptInterface public String getAutoUsername() {
            return username == null ? (deviceId == null ? null : deviceId + ".circles") : username;
        }
        @JavascriptInterface public String getUsername() { return username; }
        @JavascriptInterface public String getDeviceId() { return deviceId; }
        @JavascriptInterface public boolean isUsernameTaken(String name) {
            return postDatabase != null && name != null && postDatabase.isUsernameTaken(name);
        }

        @JavascriptInterface
        public void saveUsername(String user, String devId) {
            final String d = devId == null || devId.isEmpty() ? deviceId : devId;
            if (d == null || d.isEmpty()) return;
            String u;
            if (user != null && user.matches("dev_[A-Za-z0-9-]+\\.circles")) u = user;
            else u = d + ".circles";
            final String savedUsername = u;
            runOnUiThread(() -> {
                if (postDatabase == null) return;
                boolean isNew = postDatabase.saveUser(savedUsername, d);
                username = savedUsername;
                deviceId = d;
                nativeShowToast(isNew ? "Local account created" : "Local account restored", false);
            });
        }
    }

    /* ---------------- Game lifecycle ---------------- */

    private void dispatchGameLifecycle(String phase) {
        if (webView == null || webView.getUrl() == null) return;
        if (!gameLifecycleReady && !"destroy".equals(phase)) return;
        String cap = capitalize(phase);
        String js =
                "(function(){" +
                " try {" +
                "  var ev;" +
                "  if('" + phase + "'==='pause'||'" + phase + "'==='blur'){" +
                "   Object.defineProperty(document,'hidden',{value:true,configurable:true});" +
                "   Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});" +
                "   ev=new Event('visibilitychange');document.dispatchEvent(ev);" +
                "   window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false}));" +
                "  }else{" +
                "   Object.defineProperty(document,'hidden',{value:false,configurable:true});" +
                "   Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true});" +
                "   ev=new Event('visibilitychange');document.dispatchEvent(ev);" +
                "   window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));" +
                "  }" +
                "  if(window.AndroidGame&&typeof window.AndroidGame['on" + cap + "']==='function')window.AndroidGame['on" + cap + "']();" +
                "  window.dispatchEvent(new CustomEvent('androidLifecycle',{detail:{phase:'" + phase + "'}}));" +
                " }catch(e){console.error('lifecycle error',e);}" +
                "})();";
        webView.evaluateJavascript(js, null);
    }

    private String capitalize(String s) {
        if (s == null || s.isEmpty()) return s;
        return Character.toUpperCase(s.charAt(0)) + s.substring(1);
    }

    private void suspendWebAudio() {
        if (webView == null) return;
        webView.evaluateJavascript(
                "(function(){try{if(window.__audioCtxs){window.__audioCtxs.forEach(function(c){try{c.suspend();}catch(e){}});}}catch(e){}})();",
                null);
    }

    private void resumeWebAudio() {
        if (webView == null) return;
        webView.evaluateJavascript(
                "(function(){try{if(window.__audioCtxs){window.__audioCtxs.forEach(function(c){try{if(c.state==='suspended')c.resume();}catch(e){}});}}catch(e){}})();",
                null);
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemUI();
        if (wasBackgrounded) {
            dispatchGameLifecycle("resume");
            wasBackgrounded = false;
        }
        webView.onResume();
        webView.resumeTimers();
        resumeWebAudio();
    }

    @Override
    protected void onPause() {
        super.onPause();
        dispatchGameLifecycle("pause");
        suspendWebAudio();
        webView.onPause();
        webView.pauseTimers();
        wasBackgrounded = true;
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        dispatchGameLifecycle("destroy");
        webView.stopLoading();
        webView.loadUrl("about:blank");
        webView.destroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUI();
            if (wasBackgrounded) {
                dispatchGameLifecycle("resume");
                wasBackgrounded = false;
            }
        } else {
            dispatchGameLifecycle("blur");
        }
    }

    /* ---------------- Native local navigation + messages ---------------- */

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleDeepLink(intent);
    }

    /** Handle dotcircles://post/<category>/<id> without exposing a web domain. */
    private void handleDeepLink(Intent intent) {
        try {
            if (intent == null) return;
            Uri data = intent.getData();
            if (data == null || !"dotcircles".equalsIgnoreCase(data.getScheme())) return;

            String category = null;
            String id = null;
            java.util.List<String> segs = data.getPathSegments();
            String host = data.getHost();
            if ("post".equalsIgnoreCase(host)) {
                if (segs != null && segs.size() >= 2) {
                    category = segs.get(0);
                    id = segs.get(1);
                }
                if (category == null) category = data.getQueryParameter("category");
                if (id == null) id = data.getQueryParameter("id");
            } else if (segs != null && segs.size() >= 3 && "post".equalsIgnoreCase(segs.get(0))) {
                category = segs.get(1);
                id = segs.get(2);
            }
            if (category == null || id == null || category.isEmpty() || id.isEmpty()) return;

            String separator = ENTRY_URL.contains("?") ? "&" : "?";
            String url = ENTRY_URL + separator + "post="
                    + Uri.encode(category) + "," + Uri.encode(id);
            webView.loadUrl(url);
        } catch (Exception ignored) {}
    }

    private void showMaintenance() {
        maintenanceShowing = true;
        if (webView != null) webView.loadUrl(MAINTENANCE_URL);
    }

    private void nativeShowToast(String msg, boolean isError) {
        final String safeMsg = jsonQuote(msg == null ? "" : msg);
        runOnUiThread(() -> {
            try {
                if (webView != null) {
                    webView.evaluateJavascript(
                            "(function(m,e){if(window.showToast){window.showToast(m,e);}"
                                    + "else{(window.__nativePending=window.__nativePending||[]).push([m,e]);}})("
                                    + safeMsg + "," + isError + ");", null);
                }
            } catch (Exception ignored) {}
        });
    }

    private String jsonQuote(String value) {
        StringBuilder out = new StringBuilder(value.length() + 2);
        out.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"': out.append("\\\""); break;
                case '\\': out.append("\\\\"); break;
                case '\b': out.append("\\b"); break;
                case '\f': out.append("\\f"); break;
                case '\n': out.append("\\n"); break;
                case '\r': out.append("\\r"); break;
                case '\t': out.append("\\t"); break;
                default:
                    if (c < 0x20) out.append(String.format("\\u%04x", (int) c));
                    else out.append(c);
            }
        }
        out.append('"');
        return out.toString();
    }

    private void hideSystemUI() {
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.hide(WindowInsetsCompat.Type.systemBars());
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN);
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    private String generateDeviceId() {
        SharedPreferences prefs = PreferenceManager.getDefaultSharedPreferences(this);
        String saved = prefs.getString("device_id", null);
        if (saved != null && !saved.isEmpty()) return saved;
        String generated = "dev_" + java.util.UUID.randomUUID();
        prefs.edit().putString("device_id", generated).apply();
        return generated;
    }

    /** Request POST_NOTIFICATIONS on Android 13+ for local notifications. */
    private void requestNotificationPermission() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                        != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, 1001);
                }
            }
        } catch (Exception ignored) {}
    }
}
