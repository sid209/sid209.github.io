package com.dotcircles.app;

import android.app.Activity;
import android.content.SharedPreferences;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdListener;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.OnUserEarnedRewardListener;
import com.google.android.gms.ads.interstitial.InterstitialAd;
import com.google.android.gms.ads.interstitial.InterstitialAdLoadCallback;
import com.google.android.gms.ads.rewarded.RewardItem;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAd;
import com.google.android.gms.ads.rewardedinterstitial.RewardedInterstitialAdLoadCallback;
import com.google.android.ump.ConsentInformation;
import com.google.android.ump.ConsentRequestParameters;
import com.google.android.ump.UserMessagingPlatform;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Native-only AdMob full-screen ads.
 *
 * <p>Ads are never loaded from, or injected into, the remotely hosted WebView
 * page. The JavaScript bridge receives only a placement name and an opaque
 * callback ID; it never receives forum content, identity, karma, payout, or
 * other user activity.</p>
 */
public class AdsController {
    /** Notified when the banner's height changes so the page can reserve space. */
    public interface BannerListener {
        void onBannerHeightChanged(int px);
    }

    private static final String PREFS = "admob_prefs";
    private static final String KEY_LAST_SHOWN_MS = "last_fullscreen_shown_ms";
    private static final String KEY_SHOWN_DATE = "fullscreen_shown_date";
    private static final String KEY_SHOWN_COUNT_TODAY = "fullscreen_shown_count_today";

    // Conservative starter caps: one shared 60-second cooldown across both
    // full-screen formats and a hard daily ceiling of 30 shown ads.
    private static final long FULLSCREEN_COOLDOWN_MS = 60_000L;
    private static final int MAX_FULLSCREEN_PER_DAY = 30;
    private static final long AD_TTL_MS = 55L * 60L * 1000L;

    private final Activity activity;
    private final WebView webView;
    private final SharedPreferences prefs;

    private ConsentInformation consentInformation;
    private boolean consentRequested = false;
    private boolean sdkInitializing = false;
    private boolean sdkInitialized = false;

    private boolean resumed = false;
    private boolean destroyed = false;
    private boolean contentBlocked = false;
    private boolean showingFullscreen = false;

    private ViewGroup bannerContainer;
    private AdView bannerView;
    private BannerListener bannerListener;
    private boolean bannerLoading = false;

    private InterstitialAd interstitialAd;
    private boolean interstitialLoading = false;
    private long interstitialLoadedAtMs = 0L;

    private RewardedInterstitialAd rewardedInterstitialAd;
    private boolean rewardedLoading = false;
    private long rewardedLoadedAtMs = 0L;

    private String pendingInterstitialCallbackId;
    private String pendingInterstitialPlacement;

    private String pendingRewardCallbackId;
    private String pendingRewardPlacement;
    private boolean pendingRewardEarned = false;
    private int pendingRewardAmount = 0;
    private String pendingRewardType = "";

    public AdsController(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        this.prefs = activity.getSharedPreferences(PREFS, Activity.MODE_PRIVATE);
    }

    public void initialize() {
        runOnUiThread(() -> {
            if (destroyed || consentRequested || activity.isFinishing()) return;
            consentRequested = true;
            try {
                consentInformation = UserMessagingPlatform.getConsentInformation(activity);
                ConsentRequestParameters params = new ConsentRequestParameters.Builder().build();
                consentInformation.requestConsentInfoUpdate(
                        activity,
                        params,
                        () -> {
                            maybeInitializeSdk();
                            try {
                                UserMessagingPlatform.loadAndShowConsentFormIfRequired(
                                        activity,
                                        formError -> maybeInitializeSdk());
                            } catch (Exception ignored) {
                                maybeInitializeSdk();
                            }
                        },
                        error -> maybeInitializeSdk());
            } catch (Exception ignored) {
                // Ads simply stay unavailable if consent/SDK setup cannot run.
            }
        });
    }

    public void onResume() {
        resumed = true;
        preloadAds();
    }

    public void onPause() {
        resumed = false;
    }

    public void onDestroy() {
        destroyed = true;
        resumed = false;
        showingFullscreen = false;
        interstitialAd = null;
        rewardedInterstitialAd = null;
        pendingInterstitialCallbackId = null;
        pendingInterstitialPlacement = null;
        clearPendingReward();
    }

    public void setContentBlocked(boolean blocked) {
        contentBlocked = blocked;
        runOnUiThread(() -> {
            if (blocked) hideBanner();
            else maybeLoadBanner();
        });
    }

    /* ---------------- bottom anchored adaptive banner ---------------- */

    /**
     * Attaches the banner container (normally the layout's bottom FrameLayout).
     * The banner is only requested after UMP consent, and never on maintenance
     * or blank pages.
     */
    public void attachBanner(ViewGroup container, BannerListener listener) {
        this.bannerContainer = container;
        this.bannerListener = listener;
        runOnUiThread(() -> {
            if (container != null) container.setVisibility(View.GONE);
            notifyBannerHeight(0);
            maybeLoadBanner();
        });
    }

    private void maybeLoadBanner() {
        if (destroyed || bannerView != null || bannerLoading || bannerContainer == null) return;
        if (contentBlocked || !canRequestAds() || !sdkInitialized) return;
        if (activity.isFinishing()) return;

        bannerLoading = true;
        try {
            AdSize size = AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(
                    activity, getScreenWidthDp());
            AdView view = new AdView(activity);
            view.setAdSize(size);
            view.setAdUnitId(activity.getString(R.string.admob_banner_ad_unit_id));
            view.setAdListener(new AdListener() {
                @Override
                public void onAdLoaded() {
                    bannerLoading = false;
                    bannerView = view;
                    ViewGroup.LayoutParams lp = view.getLayoutParams();
                    int w = lp == null ? ViewGroup.LayoutParams.MATCH_PARENT : lp.width;
                    bannerContainer.removeAllViews();
                    bannerContainer.addView(view, new ViewGroup.LayoutParams(w, ViewGroup.LayoutParams.WRAP_CONTENT));
                    bannerContainer.setVisibility(View.VISIBLE);
                    notifyBannerHeight(measureContainer());
                }

                @Override
                public void onAdFailedToLoad(LoadAdError error) {
                    bannerLoading = false;
                    bannerView = null;
                    hideBanner();
                }
            });
            view.loadAd(new AdRequest.Builder().build());
        } catch (Throwable t) {
            bannerLoading = false;
        }
    }

    private int getScreenWidthDp() {
        try {
            return activity.getResources().getConfiguration().screenWidthDp;
        } catch (Throwable t) {
            return 360;
        }
    }

    private int measureContainer() {
        if (bannerContainer == null) return 0;
        if (bannerContainer.getVisibility() != View.VISIBLE) return 0;
        int width = bannerContainer.getWidth() > 0
                ? bannerContainer.getWidth()
                : activity.getResources().getDisplayMetrics().widthPixels;
        bannerContainer.measure(
                View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
        return bannerContainer.getMeasuredHeight();
    }

    private void hideBanner() {
        if (bannerContainer != null) {
            bannerContainer.removeAllViews();
            bannerContainer.setVisibility(View.GONE);
        }
        bannerView = null;
        notifyBannerHeight(0);
    }

    private void notifyBannerHeight(int px) {
        final int height = Math.max(0, px);
        runOnUiThread(() -> {
            if (bannerListener != null) bannerListener.onBannerHeightChanged(height);
        });
    }

    public boolean isInterstitialReady() {
        return canShowInterstitialNow("game_launch", null);
    }

    public boolean isRewardedInterstitialReady(String placement) {
        return canShowRewardedNow(placement, null);
    }

    public boolean isFullscreenActive() {
        return showingFullscreen
                || pendingInterstitialCallbackId != null
                || pendingRewardCallbackId != null;
    }

    public boolean isPrivacyOptionsRequired() {
        try {
            return consentInformation != null
                    && consentInformation.getPrivacyOptionsRequirementStatus()
                    == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED;
        } catch (Exception ignored) {
            return false;
        }
    }

    public void showPrivacyOptionsForm() {
        runOnUiThread(() -> {
            if (destroyed || activity.isFinishing() || consentInformation == null) return;
            try {
                UserMessagingPlatform.showPrivacyOptionsForm(
                        activity,
                        formError -> {
                            maybeInitializeSdk();
                            preloadAds();
                        });
            } catch (Exception ignored) {
            }
        });
    }

    public void showInterstitial(String placement, String callbackId) {
        runOnUiThread(() -> {
            String safePlacement = sanitizePlacement(placement);
            if (!isValidCallbackId(callbackId) || safePlacement == null) return;
            if (!canShowInterstitialNow(safePlacement, callbackId)) {
                notifyInterstitialUnavailable(safePlacement, callbackId);
                return;
            }

            InterstitialAd ad = interstitialAd;
            pendingInterstitialCallbackId = callbackId;
            pendingInterstitialPlacement = safePlacement;
            try {
                ad.show(activity);
            } catch (Exception ignored) {
                interstitialAd = null;
                clearPendingInterstitial();
                notifyJs(callbackId, "failed", 0, "", safePlacement);
                preloadAds();
            }
        });
    }

    public void showRewardedInterstitial(String placement, String callbackId) {
        runOnUiThread(() -> {
            String safePlacement = sanitizePlacement(placement);
            if (!isValidCallbackId(callbackId) || safePlacement == null) return;
            if (!canShowRewardedNow(safePlacement, callbackId)) {
                notifyJs(callbackId, "unavailable", 0, "", safePlacement);
                return;
            }

            RewardedInterstitialAd ad = rewardedInterstitialAd;
            pendingRewardCallbackId = callbackId;
            pendingRewardPlacement = safePlacement;
            pendingRewardEarned = false;
            pendingRewardAmount = 0;
            pendingRewardType = "";
            try {
                ad.show(activity, new OnUserEarnedRewardListener() {
                    @Override
                    public void onUserEarnedReward(RewardItem rewardItem) {
                        pendingRewardEarned = true;
                        if (rewardItem != null) {
                            pendingRewardAmount = rewardItem.getAmount();
                            pendingRewardType = rewardItem.getType() == null ? "" : rewardItem.getType();
                        }
                    }
                });
            } catch (Exception ignored) {
                rewardedInterstitialAd = null;
                clearPendingReward();
                notifyJs(callbackId, "failed", 0, "", safePlacement);
                preloadAds();
            }
        });
    }

    private void maybeInitializeSdk() {
        if (destroyed || sdkInitialized || sdkInitializing || activity.isFinishing()) return;
        if (!canRequestAds()) return;
        sdkInitializing = true;
        new Thread(() -> MobileAds.initialize(activity, status -> runOnUiThread(() -> {
            sdkInitializing = false;
            sdkInitialized = true;
            preloadAds();
        }))).start();
    }

    private void preloadAds() {
        runOnUiThread(() -> {
            if (destroyed || !sdkInitialized || !canRequestAds()) return;
            loadInterstitialIfNeeded();
            loadRewardedInterstitialIfNeeded();
        });
    }

    private void loadInterstitialIfNeeded() {
        if (interstitialLoading) return;
        if (interstitialAd != null && isFresh(interstitialLoadedAtMs)) return;
        interstitialLoading = true;
        InterstitialAd.load(
                activity,
                interstitialAdUnitId(),
                new AdRequest.Builder().build(),
                new InterstitialAdLoadCallback() {
                    @Override
                    public void onAdLoaded(InterstitialAd ad) {
                        interstitialLoading = false;
                        interstitialAd = ad;
                        interstitialLoadedAtMs = System.currentTimeMillis();
                        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                            @Override
                            public void onAdShowedFullScreenContent() {
                                showingFullscreen = true;
                                recordFullscreenShown();
                            }

                            @Override
                            public void onAdDismissedFullScreenContent() {
                                interstitialAd = null;
                                showingFullscreen = false;
                                String callbackId = pendingInterstitialCallbackId;
                                String placement = pendingInterstitialPlacement;
                                clearPendingInterstitial();
                                notifyJs(callbackId, "dismissed", 0, "", placement);
                                preloadAds();
                            }

                            @Override
                            public void onAdFailedToShowFullScreenContent(AdError adError) {
                                interstitialAd = null;
                                showingFullscreen = false;
                                String callbackId = pendingInterstitialCallbackId;
                                String placement = pendingInterstitialPlacement;
                                clearPendingInterstitial();
                                notifyJs(callbackId, "failed", 0, "", placement);
                                preloadAds();
                            }
                        });
                    }

                    @Override
                    public void onAdFailedToLoad(LoadAdError loadAdError) {
                        interstitialLoading = false;
                        interstitialAd = null;
                    }
                });
    }

    private void loadRewardedInterstitialIfNeeded() {
        if (rewardedLoading) return;
        if (rewardedInterstitialAd != null && isFresh(rewardedLoadedAtMs)) return;
        rewardedLoading = true;
        RewardedInterstitialAd.load(
                activity,
                rewardedInterstitialAdUnitId(),
                new AdRequest.Builder().build(),
                new RewardedInterstitialAdLoadCallback() {
                    @Override
                    public void onAdLoaded(RewardedInterstitialAd ad) {
                        rewardedLoading = false;
                        rewardedInterstitialAd = ad;
                        rewardedLoadedAtMs = System.currentTimeMillis();
                        ad.setFullScreenContentCallback(new FullScreenContentCallback() {
                            @Override
                            public void onAdShowedFullScreenContent() {
                                showingFullscreen = true;
                                recordFullscreenShown();
                            }

                            @Override
                            public void onAdDismissedFullScreenContent() {
                                rewardedInterstitialAd = null;
                                showingFullscreen = false;
                                String callbackId = pendingRewardCallbackId;
                                String placement = pendingRewardPlacement;
                                String status = pendingRewardEarned ? "reward" : "dismissed";
                                int amount = pendingRewardAmount;
                                String type = pendingRewardType;
                                clearPendingReward();
                                notifyJs(callbackId, status, amount, type, placement);
                                preloadAds();
                            }

                            @Override
                            public void onAdFailedToShowFullScreenContent(AdError adError) {
                                rewardedInterstitialAd = null;
                                showingFullscreen = false;
                                String callbackId = pendingRewardCallbackId;
                                String placement = pendingRewardPlacement;
                                clearPendingReward();
                                notifyJs(callbackId, "failed", 0, "", placement);
                                preloadAds();
                            }
                        });
                    }

                    @Override
                    public void onAdFailedToLoad(LoadAdError loadAdError) {
                        rewardedLoading = false;
                        rewardedInterstitialAd = null;
                    }
                });
    }

    private boolean canShowInterstitialNow(String placement, String callbackId) {
        if (destroyed || contentBlocked || !resumed || showingFullscreen) return false;
        if (pendingInterstitialCallbackId != null || pendingRewardCallbackId != null) return false;
        if (!sdkInitialized || !canRequestAds()) return false;
        if (!inCooldownOrDailyCap()) return false;
        if (interstitialAd == null) {
            // Preload for a later natural break; this call proceeds without an ad.
            loadInterstitialIfNeeded();
            return false;
        }
        if (!isFresh(interstitialLoadedAtMs)) {
            interstitialAd = null;
            loadInterstitialIfNeeded();
            return false;
        }
        return "game_launch".equals(placement) || "forum_reading_break".equals(placement);
    }

    private boolean canShowRewardedNow(String placement, String callbackId) {
        if (destroyed || contentBlocked || !resumed || showingFullscreen) return false;
        if (pendingInterstitialCallbackId != null || pendingRewardCallbackId != null) return false;
        if (!sdkInitialized || !canRequestAds()) return false;
        if (!inCooldownOrDailyCap()) return false;
        if (rewardedInterstitialAd == null) {
            loadRewardedInterstitialIfNeeded();
            return false;
        }
        if (!isFresh(rewardedLoadedAtMs)) {
            rewardedInterstitialAd = null;
            loadRewardedInterstitialIfNeeded();
            return false;
        }
        return "extra_daily_post".equals(placement) || "planet_extra_time".equals(placement);
    }

    private boolean inCooldownOrDailyCap() {
        long now = System.currentTimeMillis();
        long lastShown = prefs.getLong(KEY_LAST_SHOWN_MS, 0L);
        if (lastShown > 0L && now - lastShown < FULLSCREEN_COOLDOWN_MS) return false;

        String today = todayKey();
        String savedDate = prefs.getString(KEY_SHOWN_DATE, "");
        int count = today.equals(savedDate)
                ? prefs.getInt(KEY_SHOWN_COUNT_TODAY, 0)
                : 0;
        return count < MAX_FULLSCREEN_PER_DAY;
    }

    private void recordFullscreenShown() {
        long now = System.currentTimeMillis();
        String today = todayKey();
        String savedDate = prefs.getString(KEY_SHOWN_DATE, "");
        int count = today.equals(savedDate)
                ? prefs.getInt(KEY_SHOWN_COUNT_TODAY, 0)
                : 0;
        prefs.edit()
                .putLong(KEY_LAST_SHOWN_MS, now)
                .putString(KEY_SHOWN_DATE, today)
                .putInt(KEY_SHOWN_COUNT_TODAY, count + 1)
                .apply();
    }

    private String todayKey() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    private boolean isFresh(long loadedAtMs) {
        return loadedAtMs > 0L && System.currentTimeMillis() - loadedAtMs < AD_TTL_MS;
    }

    private boolean canRequestAds() {
        try {
            return consentInformation != null && consentInformation.canRequestAds();
        } catch (Exception ignored) {
            return false;
        }
    }

    private String interstitialAdUnitId() {
        return activity.getString(R.string.admob_interstitial_ad_unit_id);
    }

    private String rewardedInterstitialAdUnitId() {
        return activity.getString(R.string.admob_rewarded_interstitial_ad_unit_id);
    }

    private void notifyInterstitialUnavailable(String placement, String callbackId) {
        notifyJs(callbackId, "unavailable", 0, "", placement);
    }

    private void clearPendingInterstitial() {
        pendingInterstitialCallbackId = null;
        pendingInterstitialPlacement = null;
    }

    private void clearPendingReward() {
        pendingRewardCallbackId = null;
        pendingRewardPlacement = null;
        pendingRewardEarned = false;
        pendingRewardAmount = 0;
        pendingRewardType = "";
    }

    private void notifyJs(String callbackId, String status, int amount, String type, String placement) {
        if (!isValidCallbackId(callbackId) || webView == null) return;
        String script = "window.AndroidAdsResult && window.AndroidAdsResult("
                + jsonQuote(status == null ? "failed" : status) + ","
                + jsonQuote(callbackId) + ","
                + amount + ","
                + jsonQuote(type == null ? "" : type) + ","
                + jsonQuote(placement == null ? "" : placement) + ");";
        runOnUiThread(() -> {
            if (destroyed || webView == null) return;
            try {
                webView.evaluateJavascript(script, null);
            } catch (Exception ignored) {
            }
        });
    }

    private void runOnUiThread(Runnable runnable) {
        if (activity != null) activity.runOnUiThread(runnable);
    }

    private static String sanitizePlacement(String placement) {
        if ("game_launch".equals(placement)
                || "forum_reading_break".equals(placement)
                || "extra_daily_post".equals(placement)
                || "planet_extra_time".equals(placement)) {
            return placement;
        }
        return null;
    }

    private static boolean isValidCallbackId(String callbackId) {
        return callbackId != null && callbackId.matches("[A-Za-z0-9_-]{1,80}");
    }

    private static String jsonQuote(String value) {
        StringBuilder out = new StringBuilder(value.length() + 2);
        out.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"':
                    out.append("\\\"");
                    break;
                case '\\':
                    out.append("\\\\");
                    break;
                case '\b':
                    out.append("\\b");
                    break;
                case '\f':
                    out.append("\\f");
                    break;
                case '\n':
                    out.append("\\n");
                    break;
                case '\r':
                    out.append("\\r");
                    break;
                case '\t':
                    out.append("\\t");
                    break;
                default:
                    if (c < 0x20) out.append(String.format(Locale.US, "\\u%04x", (int) c));
                    else out.append(c);
            }
        }
        out.append('"');
        return out.toString();
    }
}
