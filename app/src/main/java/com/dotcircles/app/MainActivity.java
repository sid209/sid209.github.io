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
import android.widget.FrameLayout;
import android.widget.ProgressBar;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialException;

import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Hybrid local app. User activity stays on device; read-only GitHub server content may update. */
public class MainActivity extends AppCompatActivity {

    private static final String LOCAL_HOST = "appassets.androidplatform.net";
    private static final String LOCAL_ORIGIN = "https://" + LOCAL_HOST;
    private static final String FORUM_ROOT = "www/forum";
    private static final String LOCAL_ENTRY_URL = LOCAL_ORIGIN + "/forum/category/home.html";
    /* Dot Circles hosted read-only on sid209/sid209.github.io under dot-circles/.
       GitHub Pages custom domain discovered from repo CNAME. No user data is added. */
    private static final String GITHUB_WEBAPP_URL = "https://dreamersanddoersdevs.com/dot-circles/category/home.html";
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
    private boolean triedRemoteRetry = false;
    private String pendingDeepLinkUrl = null;
    private FrameLayout adBannerContainer;
    private int bannerHeightPx = 0;

    private String deviceId;
    private String username;
    private PostDatabase postDatabase;
    private AdsController adsController;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Edge-to-edge window, but the system status/navigation bars stay
        // visible; root padding below reserves their space (see insets listener).
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (getSupportActionBar() != null) getSupportActionBar().hide();
        setContentView(R.layout.activity_main);
        applySystemBarInsets(findViewById(R.id.rootLayout));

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
        webView.addJavascriptInterface(new AndroidShare(), "AndroidShare");
        webView.addJavascriptInterface(new AndroidAuth(), "AndroidAuth");
        adsController = new AdsController(this, webView);
        // The banner is the last strip of the window and the page area shrinks
        // to make room, so the site's tab bar ends up directly above the ad.
        adBannerContainer = findViewById(R.id.adBannerContainer);
        adsController.attachBanner(adBannerContainer, px -> {
            bannerHeightPx = Math.max(0, px);
            pushBannerHeightToPage(bannerHeightPx);
        });
        webView.addJavascriptInterface(new AndroidAdsBridge(), "AndroidAds");
        adsController.initialize();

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
        } else if (!handleDeepLink(getIntent())) {
            // No deep link: open the normal entry page.
            webView.loadUrl(ENTRY_URL);
        }

        showSystemUI();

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
                // The Dot Circles API is the app's own backend: allow it through.
                if (isDotCirclesApiRequest(uri)) return null;
                // Allow read-only GET fetching of GitHub-hosted server content. Nothing
                // about the user's local activity is added; external navigation stays blocked.
                if (isReadOnlyGitHubContent(uri, request)) {
                    WebResourceResponse patchedRemote = patchedRemoteCirclesHtml(uri, request);
                    return patchedRemote; // null lets WebView perform the normal read-only GitHub GET
                }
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
            // Transient server errors are retried before falling back.
            if (shouldRetryRemote()) { retryRemoteLoad(view); return; }
            recoverFromMainFrameFailure(view);
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            super.onPageStarted(view, url, favicon);
            progressBar.setVisibility(View.VISIBLE);
            showSystemUI();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            progressBar.setVisibility(View.GONE);
            showSystemUI();
            injectDownloadShim();
            injectNativeSafeAreaFix();
            injectPullToRefresh();
            pushBannerHeightToPage(bannerHeightPx);
            gameLifecycleReady = true;
            String u = url == null ? "" : url;
            maintenanceShowing = u.contains("maintenance.html");
            if (adsController != null) {
                adsController.setContentBlocked(maintenanceShowing || u.isEmpty()
                        || u.startsWith("about:blank"));
            }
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
        if (assetPath.endsWith("/")) assetPath += "category/home.html";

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

    /**
     * Apply the local-activity fix to an older read-only remote circles.html before
     * any page scripts run. Fail open to WebView's normal remote GET; no user data
     * is added to the request. Returns null when patching is unnecessary/unavailable.
     */
    private WebResourceResponse patchedRemoteCirclesHtml(Uri uri, WebResourceRequest request) {
        if (uri == null || request == null || !request.isForMainFrame()) return null;
        String path = uri.getPath();
        if (path == null) return null;
        boolean privacyPage = path.endsWith("/privacy.html");
        if (!privacyPage && !path.endsWith("/circles.html")) return null;

        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(uri.toString()).openConnection();
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(8000);
            connection.setReadTimeout(8000);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "text/html");
            if (connection.getResponseCode() != HttpURLConnection.HTTP_OK) return null;

            byte[] bytes;
            try (InputStream in = connection.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int read;
                while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
                bytes = out.toByteArray();
            }

            String html = new String(bytes, StandardCharsets.UTF_8);
            String patched;
            if (privacyPage) {
                patched = html.replace("karma &times; 0.022", "karma &times; 0.001");
            } else {
                patched = patchRemoteIsTestPost(html)
                        .replace("<span class=\"activity-posts-title\">Local posts</span>",
                                "<span class=\"activity-posts-title\">Your posts</span>")
                        .replace("const REVENUE_PER_KARMA = 22 / 1000;",
                                "const REVENUE_PER_KARMA = 10 / 10000;")
                        .replace("      const roll = dayRoll(date);",
                                "      return 3;\n      const roll = dayRoll(date);");
            }
            if (patched.equals(html)) return null;
            return new WebResourceResponse("text/html", "UTF-8",
                    new ByteArrayInputStream(patched.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ignored) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    /** Insert _localUser protection before test/system title filtering. */
    private String patchRemoteIsTestPost(String html) {
        if (html == null || html.isEmpty()) return html == null ? "" : html;
        if (html.contains("if (t._localUser === true) return false;")) return html;
        String needle = "if (t.title === 'Karma Booster reward') return true;";
        if (!html.contains(needle)) return html;
        String replacement = needle
                + "\n      // Posts created by the user on this device are real content; title-based"
                + "\n      // test filtering only applies to shipped/server/system content."
                + "\n      if (t._localUser === true) return false;";
        return html.replace(needle, replacement);
    }

    /** True for the Dot Circles API host (the app's own backend). */
    private boolean isDotCirclesApiRequest(Uri uri) {
        if (uri == null) return false;
        String host = uri.getHost();
        if (host == null) return false;
        String h = host.toLowerCase(java.util.Locale.ROOT);
        String configured = "";
        try {
            Uri base = Uri.parse(apiBaseUrl());
            String baseHost = base.getHost();
            if (baseHost != null) configured = baseHost.toLowerCase(java.util.Locale.ROOT);
        } catch (Throwable ignored) {}
        if (!configured.isEmpty() && h.equals(configured)) return true;
        return h.startsWith("dotcircles-api.") && h.endsWith(".workers.dev");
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
        // Keep the deep-link target when falling back so a shared link still works.
        String pending = pendingDeepLinkUrl;
        if (remoteGitHubWebAppConfigured() && !triedLocalFallback) {
            triedLocalFallback = true;
            view.loadUrl(LOCAL_ENTRY_URL + (pending != null ? querySuffix(pending) : ""));
        } else {
            showMaintenance();
        }
    }

    /** One retry of the remote app before giving up on a transient failure. */
    private boolean shouldRetryRemote() {
        return remoteGitHubWebAppConfigured() && !triedRemoteRetry && !triedLocalFallback;
    }

    private void retryRemoteLoad(WebView view) {
        triedRemoteRetry = true;
        view.postDelayed(() -> {
            if (webView != null) webView.loadUrl(ENTRY_URL + (pendingDeepLinkUrl != null ? querySuffix(pendingDeepLinkUrl) : ""));
        }, 1200);
    }

    /** "?post=..." / "?creator=..." part of a deep-link URL built by handleDeepLink. */
    private String querySuffix(String deepLinkUrl) {
        int q = deepLinkUrl == null ? -1 : deepLinkUrl.indexOf('?');
        return q >= 0 ? deepLinkUrl.substring(q) : "";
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

    /**
     * The host window pads its root for the visible system bars, so the page's
     * env(safe-area-inset-*) values would otherwise double-count that space
     * (leaving a content strip below the fixed tab bar). Neutralize them in
     * the native shell; newer packaged pages carry the same rules in CSS.
     */
    /**
     * Tells the page how much vertical space the bottom banner occupies so the
     * fixed tab bar, compose button and modals sit above it.
     */
    /**
     * Tells the page whether the banner is present. The banner already sits
     * below the WebView, so the page only needs to know a real ad exists (for
     * spacing tweaks) — it must NOT offset its own bottom bar by --ad-h twice.
     */
    private void pushBannerHeightToPage(int px) {
        if (webView == null) return;
        final String js =
                "(function(){try{"
                + "document.documentElement.style.setProperty('--ad-h','0px');"
                + "document.body.classList.toggle('has-bottom-ad', " + (px > 0) + ");"
                + "}catch(e){}})();";
        runOnUiThread(() -> {
            try { webView.evaluateJavascript(js, null); } catch (Throwable ignored) {}
        });
    }

    private void injectNativeSafeAreaFix() {
        if (webView == null) return;
        String css =
                "html.native-app .app-tabbar{bottom:0!important;padding-bottom:6px!important}"
                + "html.native-app .compose-fab{bottom:calc(78px + var(--ad-h))!important}"
                + "html.native-app .content-area{padding-bottom:96px!important}"
                + "html.native-app #post-view .content-area{padding-bottom:96px!important}"
                + "html.native-app .modal-overlay{bottom:var(--ad-h)!important}"
                + "html.native-app .game-player{bottom:var(--ad-h)!important;padding-top:0!important}"
                + "html.native-app .topbar{height:56px!important;padding-top:0!important}"
                + "html.native-app .mobile-search{top:56px!important}"
                + "html.native-app #post-view .back-bar{top:56px!important}";
        String shim =
                "(function(){try{"
                + "document.documentElement.classList.add('native-app');"
                + "if(!document.getElementById('native-safe-area-fix')){"
                + "var s=document.createElement('style');s.id='native-safe-area-fix';"
                + "s.textContent='" + css + "';"
                + "(document.head||document.documentElement).appendChild(s);}"
                + "}catch(e){}})();";
        webView.evaluateJavascript(shim, null);
    }


    /**
     * Pull-to-refresh: drag down from the very top of a page to reload it.
     * A small orange indicator follows the finger (damped), spins after release
     * past the threshold, then the page does a full reload. Arms only when the
     * page is at scrollY 0, ignores horizontal swipes, games and open modals.
     */
    private void injectPullToRefresh() {
        if (webView == null) return;
        String css =
                "#dc-ptr{position:fixed;left:50%;top:0;z-index:9999;width:38px;height:38px;margin-left:-19px;"
                + "border-radius:50%;background:var(--surface,#fff);border:1px solid var(--border,#e7e7e7);"
                + "box-shadow:0 4px 14px rgba(16,16,20,.18);display:grid;place-items:center;pointer-events:none;"
                + "opacity:0;transform:translateY(-46px);transition:opacity .18s ease}"
                + "#dc-ptr.on{opacity:1}"
                + "#dc-ptr .ring{width:20px;height:20px;border-radius:50%;border:2.5px solid var(--border,#e7e7e7);"
                + "border-top-color:var(--accent,#f54e00);box-sizing:border-box}"
                + "#dc-ptr.spin .ring{animation:dc-ptr-spin .7s linear infinite}"
                + "#dc-ptr .arrow{position:absolute;width:0;height:0;border-left:4px solid transparent;"
                + "border-right:4px solid transparent;border-top:6px solid var(--accent,#f54e00);"
                + "margin-top:5px;transform-origin:center;transition:transform .12s ease}"
                + "#dc-ptr.ready .arrow{transform:rotate(180deg)}"
                + "#dc-ptr.spin .arrow{display:none}"
                + "@keyframes dc-ptr-spin{to{transform:rotate(360deg)}}";
        String js =
                "(function(){try{"
                + "if(window.__dcPullRefresh)return;window.__dcPullRefresh=true;"
                + "if(window.top!==window.self)return;"
                + "if(!document.getElementById('dc-ptr-style')){"
                + "var st=document.createElement('style');st.id='dc-ptr-style';st.textContent='" + css.replace("'", "\\'") + "';"
                + "(document.head||document.documentElement).appendChild(st);}"
                + "var el=null,arrow=null,th=0;"
                + "function build(){if(el)return;el=document.createElement('div');el.id='dc-ptr';el.setAttribute('aria-hidden','true');"
                + "el.innerHTML='<div class=\"ring\"></div><div class=\"arrow\"></div>';"
                + "document.body.appendChild(el);arrow=el.querySelector('.arrow');}"
                + "var THRESH=72,MAX=118,startX=0,startY=0,drag=false,armed=false,lastD=0;"
                + "function topY(){var bar=document.querySelector('header.topbar,header.app-header');"
                + "var h=bar?bar.getBoundingClientRect().height:56;return Math.max(8,Math.round(h/2)-19);}"
                + "function blocked(){"
                + "try{if(document.body.classList.contains('game-open')||document.body.classList.contains('games-open'))return true;"
                + "if(document.fullscreenElement)return true;"
                + "var m=document.querySelector('.modal-overlay.active');if(m)return true;"
                + "if(document.getElementById('maintenance-page'))return true;}catch(e){}"
                + "return false;}"
                + "function atTop(){var s=window.scrollY||document.documentElement.scrollTop||document.body.scrollTop||0;return s<=0;}"
                + "function hide(){if(!el)return;el.classList.remove('on','spin','ready');el.style.transition='opacity .18s ease';"
                + "el.style.transform='translateY(-46px)';}"
                + "function damp(d){return d<=0?0:Math.min(MAX,Math.pow(d,0.82)*1.25);}"
                + "document.addEventListener('touchstart',function(e){"
                + "if(e.touches.length!==1||blocked()||!atTop()){armed=false;return;}"
                + "startX=e.touches[0].clientX;startY=e.touches[0].clientY;drag=true;armed=false;lastD=0;},"
                + "{passive:true});"
                + "document.addEventListener('touchmove',function(e){"
                + "if(!drag||e.touches.length!==1)return;"
                + "var dx=e.touches[0].clientX-startX,dy=e.touches[0].clientY-startY;"
                + "lastD=dy>0?damp(dy):0;"
                + "if(!armed){if(dy<=4)return;if(Math.abs(dx)>Math.abs(dy)*1.3){drag=false;return;}"
                + "if(!atTop()){drag=false;return;}armed=true;build();}"
                + "if(!armed)return;"
                + "if(dy<=0){el.classList.remove('on','ready');el.style.transform='translateY(-46px)';return;}"
                + "if(e.cancelable)e.preventDefault();"
                + "var d=damp(dy),y=topY()+d;"
                + "el.classList.add('on');"
                + "el.style.transition='none';"
                + "el.style.transform='translateY('+Math.round(y)+'px)';"
                + "el.classList.toggle('ready',d>=THRESH*0.92);"
                + "}, {passive:false});"
                + "function release(e){"
                + "if(!drag)return;drag=false;if(!armed){armed=false;return;}"
                + "if(el&&lastD>=THRESH*0.92){"
                + "el.classList.add('on','spin');el.classList.remove('ready');"
                + "el.style.transition='transform .18s ease';el.style.transform='translateY('+(topY()+THRESH)+'px)';"
                + "setTimeout(function(){try{location.reload();}catch(e){}},120);return;}"
                + "if(el){el.style.transition='transform .18s ease,opacity .18s ease';el.style.transform='translateY(-46px)';"
                + "setTimeout(hide,200);}"
                + "}"
                + "document.addEventListener('touchend',release,{passive:true});"
                + "document.addEventListener('touchcancel',function(){drag=false;armed=false;hide();},{passive:true});"
                + "}catch(e){}})();";
        webView.evaluateJavascript(js, null);
    }

    /* ---------------- Game + ads bridges ---------------- */

    public class GameBridge {
        @JavascriptInterface public void onBackgrounded() { runOnUiThread(() -> dispatchGameLifecycle("pause")); }
        @JavascriptInterface public void onForegrounded() { runOnUiThread(() -> dispatchGameLifecycle("resume")); }
        @JavascriptInterface public void showToast(String msg) { nativeShowToast(msg, false); }
    }

    /** Native full-screen ads only. Placement + callback ID go in; no page content or user data. */
    public class AndroidAdsBridge {
        @JavascriptInterface
        public boolean isInterstitialReady() {
            return adsController != null && adsController.isInterstitialReady();
        }

        @JavascriptInterface
        public boolean isRewardedInterstitialReady(String placement) {
            return adsController != null && adsController.isRewardedInterstitialReady(placement);
        }

        @JavascriptInterface
        public void showInterstitial(String placement, String callbackId) {
            if (adsController != null) adsController.showInterstitial(placement, callbackId);
        }

        @JavascriptInterface
        public void showRewardedInterstitial(String placement, String callbackId) {
            if (adsController != null) adsController.showRewardedInterstitial(placement, callbackId);
        }

        @JavascriptInterface
        public boolean isPrivacyOptionsRequired() {
            return adsController != null && adsController.isPrivacyOptionsRequired();
        }

        @JavascriptInterface
        public void showPrivacyOptionsForm() {
            if (adsController != null) adsController.showPrivacyOptionsForm();
        }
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

        @JavascriptInterface
        public void notifyReplies(String category, String postId, String title, int delta, int total) {
            notifyEngagement(PostEngagementNotification.KIND_REPLIES, category, postId, title, delta, total);
        }

        @JavascriptInterface
        public void notifyFollow(String handle, String kind) {
            PostEngagementNotification.notifyFollow(MainActivity.this, handle, kind);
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
                summary.put("notificationTypeCount", 8);
                summary.put("callSiteCount", 6);        // PostEngagement views/likes/replies + follow + RevenueNotification.notifySimple + revenue scheduled + earning-increase
                summary.put("channelCount", 3);
                summary.put("viewSlotHours", new org.json.JSONArray(java.util.Arrays.asList(0, 18, 21)));
                summary.put("viewSlotCheckCount", 3);
                summary.put("notificationsEnabled", areNotificationsEnabled());
                summary.put("kinds", new org.json.JSONArray(java.util.Arrays.asList(
                        "post_views",
                        "post_likes",
                        "post_replies",
                        "new_follower",
                        "follow_confirm",
                        "revenue_daily",             // scheduled daily slots x5 + revenue summary id
                        "revenue_earning_increase",
                        "revenue_notify_simple")));
                summary.put("channels", new org.json.JSONArray(java.util.Arrays.asList(
                        PostEngagementNotification.CHANNEL_ID,
                        PostEngagementNotification.FOLLOW_CHANNEL_ID,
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

    /**
     * Native share sheet. Hands plain text + an optional link to the system chooser,
     * so any installed social app (WhatsApp, X, Telegram, Instagram, ...) can post it.
     * Nothing is sent by the app itself and no local activity is included.
     */
    public class AndroidShare {
        @JavascriptInterface
        public void share(final String title, final String text) {
            final String safeTitle = title == null ? "" : title.trim();
            final String safeText = text == null ? "" : text;
            if (safeText.isEmpty() && safeTitle.isEmpty()) return;
            runOnUiThread(() -> {
                try {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("text/plain");
                    if (!safeTitle.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT, safeTitle);
                    send.putExtra(Intent.EXTRA_TEXT, safeText);
                    Intent chooser = Intent.createChooser(send, safeTitle.isEmpty() ? "Share" : safeTitle);
                    startActivity(chooser);
                } catch (Throwable t) {
                    nativeShowToast("No app available to share", true);
                }
            });
        }

        @JavascriptInterface
        public void shareText(String text) {
            share("", text);
        }
    }

    /* ---------------- Google sign-in (Credential Manager) ---------------- */

    /** Returns the configured Google web client id ("" when not set up). */
    public String googleWebClientId() {
        try {
            return getString(R.string.google_web_client_id).trim();
        } catch (Throwable t) {
            return "";
        }
    }

    public String apiBaseUrl() {
        try {
            return getString(R.string.dotcircles_api_base).trim();
        } catch (Throwable t) {
            return "";
        }
    }

    /** Sends a JSON payload back to the page's window.AndroidAuthResult(...). */
    private void deliverAuthResult(org.json.JSONObject payload) {
        final String js = "window.AndroidAuthResult && window.AndroidAuthResult(" + payload.toString() + ");";
        runOnUiThread(() -> {
            try {
                if (webView != null) webView.evaluateJavascript(js, null);
            } catch (Throwable ignored) {}
        });
    }

    /**
     * Native Google sign-in. The page calls signIn(); we return an ID token that
     * the backend verifies. This is the only Google flow that works inside an
     * Android WebView (Google blocks OAuth in embedded browsers).
     */
    public class AndroidAuth {
        @JavascriptInterface
        public String getGoogleClientId() { return googleWebClientId(); }

        @JavascriptInterface
        public String getApiBaseUrl() { return apiBaseUrl(); }

        @JavascriptInterface
        public boolean isConfigured() { return !googleWebClientId().isEmpty(); }

        @JavascriptInterface
        public void signIn() {
            final String clientId = googleWebClientId();
            if (clientId.isEmpty()) {
                org.json.JSONObject err = new org.json.JSONObject();
                try {
                    err.put("error", "google_not_configured");
                    err.put("message", "Add your Google Web client ID to strings.xml (google_web_client_id).");
                } catch (Throwable ignored) {}
                deliverAuthResult(err);
                return;
            }
            runOnUiThread(() -> {
                try {
                    CredentialManager manager = CredentialManager.create(MainActivity.this);
                    GetGoogleIdOption googleIdOption = new GetGoogleIdOption.Builder()
                            .setFilterByAuthorizedAccounts(false)
                            .setServerClientId(clientId)
                            .setAutoSelectEnabled(false)
                            .build();
                    GetCredentialRequest request = new GetCredentialRequest.Builder()
                            .addCredentialOption(googleIdOption)
                            .build();
                    manager.getCredentialAsync(
                            MainActivity.this,
                            request,
                            null,
                            ContextCompat.getMainExecutor(MainActivity.this),
                            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                                @Override
                                public void onResult(GetCredentialResponse response) {
                                    try {
                                        Credential credential = response.getCredential();
                                        GoogleIdTokenCredential googleCredential =
                                                GoogleIdTokenCredential.createFrom(credential.getData());
                                        String idToken = googleCredential.getIdToken();
                                        org.json.JSONObject ok = new org.json.JSONObject();
                                        if (idToken == null || idToken.isEmpty()) {
                                            ok.put("error", "no_id_token");
                                        } else {
                                            ok.put("idToken", idToken);
                                        }
                                        deliverAuthResult(ok);
                                    } catch (Throwable t) {
                                        org.json.JSONObject err = new org.json.JSONObject();
                                        try {
                                            err.put("error", "sign_in_failed");
                                            err.put("message", t.getMessage() == null ? "" : t.getMessage());
                                        } catch (Throwable ignored) {}
                                        deliverAuthResult(err);
                                    }
                                }

                                @Override
                                public void onError(GetCredentialException e) {
                                    org.json.JSONObject err = new org.json.JSONObject();
                                    try {
                                        err.put("error", "sign_in_cancelled");
                                        err.put("message", e.getMessage() == null ? "" : e.getMessage());
                                    } catch (Throwable ignored) {}
                                    deliverAuthResult(err);
                                }
                            });
                } catch (Throwable t) {
                    org.json.JSONObject err = new org.json.JSONObject();
                    try {
                        err.put("error", "sign_in_unavailable");
                        err.put("message", t.getMessage() == null ? "" : t.getMessage());
                    } catch (Throwable ignored) {}
                    deliverAuthResult(err);
                }
            });
        }

        @JavascriptInterface
        public void signOut() {
            // Nothing to clear natively: the page drops its session token. Google
            // may still remember the account on the device, which is expected.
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
        if (adsController != null) adsController.onResume();
        showSystemUI();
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
        boolean fullscreenAdActive = adsController != null && adsController.isFullscreenActive();
        if (adsController != null) adsController.onPause();
        dispatchGameLifecycle("pause");
        suspendWebAudio();
        // WebView.pauseTimers() pauses timers in every WebView in this process,
        // including the AdMob full-screen ad WebView stacked above this activity.
        // Leave timers running while an ad is presenting/pending so its video
        // countdown and reward callbacks can progress.
        if (!fullscreenAdActive) {
            webView.onPause();
            webView.pauseTimers();
        }
        wasBackgrounded = true;
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (adsController != null) adsController.onDestroy();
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
            showSystemUI();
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
    /**
     * Handle dotcircles://post/&lt;category&gt;/&lt;id&gt; and dotcircles://creator/&lt;handle&gt;
     * without exposing a web domain.
     *
     * @return true when a deep-link URL was loaded.
     */
    private boolean handleDeepLink(Intent intent) {
        try {
            if (intent == null) return false;
            Uri data = intent.getData();
            if (data == null || !"dotcircles".equalsIgnoreCase(data.getScheme())) return false;

            String category = null;
            String id = null;
            java.util.List<String> segs = data.getPathSegments();
            String host = data.getHost();

            // dotcircles://creator/<handle> -> hosted creator profile view.
            String creatorHandle = null;
            if ("creator".equalsIgnoreCase(host)) {
                if (segs != null && !segs.isEmpty()) creatorHandle = segs.get(0);
                if (creatorHandle == null) creatorHandle = data.getQueryParameter("handle");
            } else if (segs != null && segs.size() >= 2 && "creator".equalsIgnoreCase(segs.get(0))) {
                creatorHandle = segs.get(1);
            }
            if (creatorHandle != null && !creatorHandle.trim().isEmpty()) {
                String sep = ENTRY_URL.contains("?") ? "&" : "?";
                String url = ENTRY_URL + sep + "creator=" + Uri.encode(creatorHandle.trim());
                pendingDeepLinkUrl = url;
                webView.loadUrl(url);
                return true;
            }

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
            if (category == null || id == null || category.isEmpty() || id.isEmpty()) return false;

            String separator = ENTRY_URL.contains("?") ? "&" : "?";
            String url = ENTRY_URL + separator + "post="
                    + Uri.encode(category) + "," + Uri.encode(id);
            pendingDeepLinkUrl = url;
            webView.loadUrl(url);
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    private void showMaintenance() {
        maintenanceShowing = true;
        if (adsController != null) adsController.setContentBlocked(true);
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

    private void applySystemBarInsets(View root) {
        if (root == null) return;
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            view.setPadding(
                    systemBars.left,
                    systemBars.top,
                    systemBars.right,
                    Math.max(systemBars.bottom, ime.bottom));
            return insets;
        });
        ViewCompat.requestApplyInsets(root);
    }

    private void showSystemUI() {
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_BARS_BY_SWIPE);
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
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
