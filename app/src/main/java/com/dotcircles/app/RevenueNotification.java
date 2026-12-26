package com.dotcircles.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;

/**
 * Daily "revenue earned today" notification.
 *
 * Revenue in this app is karma-derived (karma * REVENUE_PER_KARMA) and tracked in
 * the web layer; the latest "revenue earned today" value is handed to Android via
 * the AndroidRevenueNotify bridge and stored here. A daily alarm posts a system
 * notification. Nothing is pushed to any server.
 */
public final class RevenueNotification {

    public static final String CHANNEL_ID = "revenue_channel";
    public static final String ACTION_REVENUE_NOTIFY = "com.dotcircles.app.REVENUE_NOTIFY";
    public static final String PREFS = "revenue_prefs";
    public static final String KEY_REVENUE = "revenue_today";
    public static final String KEY_DATE = "revenue_today_date";
    public static final int NOTIF_ID = 4201;

    /** Number of scheduled checks per day; notifications require nonzero revenue. */
    public static final int MIN_DAILY_NOTIFICATIONS = 5;

    /** Request code base / notif id base for scheduled daily slots. */
    private static final int SLOT_BASE = 5000;

    /** Daily slots (minutes past midnight local). Size == MIN_DAILY_NOTIFICATIONS. */
    private static final int[] DAILY_MINUTES = { 9 * 60, 12 * 60, 15 * 60, 18 * 60, 23 * 60 + 55 };

    /** Base id for earning-increase notifications. */
    private static final int INCREASE_ID_BASE = 6000;

    private static final long INTERVAL_DAY_MS = 24L * 60L * 60L * 1000L;

    private RevenueNotification() {}

    // ------------------------------------------------------------------
    // Channel
    // ------------------------------------------------------------------
    public static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Daily revenue",
                    NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Daily summary of revenue earned today");
            ch.enableVibration(true);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
    }

    // ------------------------------------------------------------------
    // Revenue storage (per calendar day; auto-reset on new day)
    // ------------------------------------------------------------------
    public static void setRevenueToday(Context ctx, double amount) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        double prev = getRevenueToday(ctx);              // current revenue today (resets on new day)
        double safe = Math.max(0, amount);
        p.edit()
                .putString(KEY_REVENUE, String.format(java.util.Locale.US, "%.2f", safe))
                .putString(KEY_DATE, today())
                .apply();
        // Push notification on earning increase.
        if (safe > prev + 0.005) {
            showEarningIncrease(ctx, safe, safe - prev);
        }
    }

    public static double getRevenueToday(Context ctx) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (!today().equals(p.getString(KEY_DATE, ""))) return 0.0; // new day -> reset
        try {
            return Double.parseDouble(p.getString(KEY_REVENUE, "0"));
        } catch (Exception e) {
            return 0.0;
        }
    }

    private static String today() {
        return java.time.LocalDate.now().toString();
    }

    // ------------------------------------------------------------------
    // Scheduling (daily, inexact; no extra permissions needed)
    // ------------------------------------------------------------------
    public static void scheduleDaily(Context ctx) {
        createChannel(ctx);
        if (getRevenueToday(ctx) < 0.005) cancelRevenueNotifications(ctx);
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        // Schedule MIN_DAILY_NOTIFICATIONS checks per day; show() skips $0 revenue.
        for (int slot = 0; slot < MIN_DAILY_NOTIFICATIONS; slot++) {
            int minuteOfDay = DAILY_MINUTES[slot % DAILY_MINUTES.length];
            Intent i = new Intent(ctx, RevenueNotificationReceiver.class).setAction(ACTION_REVENUE_NOTIFY).putExtra("slot", slot);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, SLOT_BASE + slot, i, flags);
            am.setInexactRepeating(AlarmManager.RTC_WAKEUP, nextTrigger(minuteOfDay), INTERVAL_DAY_MS, pi);
        }
    }

    public static void cancel(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        for (int slot = 0; slot < MIN_DAILY_NOTIFICATIONS; slot++) {
            Intent i = new Intent(ctx, RevenueNotificationReceiver.class).setAction(ACTION_REVENUE_NOTIFY);
            am.cancel(PendingIntent.getBroadcast(ctx, SLOT_BASE + slot, i, flags));
        }
    }

    /** Show a simple local notification on the revenue channel; nothing uses a server. */
    public static void notifySimple(Context ctx, String title, String text) {
        createChannel(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent content = null;
        if (open != null) {
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
            content = PendingIntent.getActivity(ctx, 3, open, flags);
        }
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setAutoCancel(true)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        if (content != null) b.setContentIntent(content);
        try { nm.notify((int) (System.currentTimeMillis() % 100000) + 7000, b.build()); } catch (Throwable ignored) {}
    }

    /** Clear active + scheduled-slot revenue notifications; leave other channels alone. */
    private static void cancelRevenueNotifications(Context ctx) {
        if (ctx == null) return;
        try {
            NotificationManager nm = (NotificationManager) ctx.getApplicationContext().getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            nm.cancel(NOTIF_ID);
            for (int slot = 0; slot < MIN_DAILY_NOTIFICATIONS; slot++) nm.cancel(SLOT_BASE + slot);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                for (android.service.notification.StatusBarNotification sbn : nm.getActiveNotifications()) {
                    if (sbn != null && sbn.getNotification() != null
                            && CHANNEL_ID.equals(sbn.getNotification().getChannelId())) {
                        nm.cancel(sbn.getTag(), sbn.getId());
                    }
                }
            }
        } catch (Throwable ignored) {}
    }

    /** Next trigger at `minuteOfDay` local if still ahead today, else tomorrow. */
    private static long nextTrigger(int minuteOfDay) {
        java.time.ZonedDateTime now = java.time.ZonedDateTime.now();
        java.time.ZonedDateTime target = now.toLocalDate().atTime(minuteOfDay / 60, minuteOfDay % 60).atZone(now.getZone());
        if (!target.isAfter(now)) target = target.plusDays(1);
        return target.toInstant().toEpochMilli();
    }

    // ------------------------------------------------------------------
    // Show notification
    // ------------------------------------------------------------------
    public static void show(Context ctx) { show(ctx, -1); }

    /** @param slot >=0 for scheduled daily slots (distinct id); -1 = daily summary id. */
    public static void show(Context ctx, int slot) {
        createChannel(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        double revenue = getRevenueToday(ctx);
        int id = slot >= 0 ? (SLOT_BASE + slot) : NOTIF_ID;
        // Do not post (or leave behind) revenue notifications that would read "$0.00".
        if (revenue < 0.005) {
            cancelRevenueNotifications(ctx);
            return;
        }
        String amount = String.format(java.util.Locale.US, "$%.2f", revenue);

        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent content = null;
        if (open != null) {
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
            content = PendingIntent.getActivity(ctx, 1, open, flags);
        }

        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("Dot Circles — revenue earned today")
                .setContentText("Revenue earned today: " + amount)
                .setStyle(new NotificationCompat.BigTextStyle()
                        .bigText("Revenue earned today: " + amount + ". Tap to open Dot Circles."))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setAutoCancel(true)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        if (content != null) b.setContentIntent(content);

        try {
            boolean enabled = nm.areNotificationsEnabled();
            android.util.Log.i("RevenueNotification", "posting; enabled=" + enabled + " amount=" + amount);
            nm.notify(id, b.build());
            android.util.Log.i("RevenueNotification", "notify() called id=" + id);
        } catch (Throwable t) {
            android.util.Log.e("RevenueNotification", "notify failed", t);
        }
    }

    // ------------------------------------------------------------------
    // Earning-increase notification (fires when revenue today goes up)
    // ------------------------------------------------------------------
    public static void showEarningIncrease(Context ctx, double newTotal, double delta) {
        createChannel(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        String total = String.format(java.util.Locale.US, "$%.2f", newTotal);
        String inc = String.format(java.util.Locale.US, "$%.2f", delta);

        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        PendingIntent content = null;
        if (open != null) {
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
            content = PendingIntent.getActivity(ctx, 2, open, flags);
        }

        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle("Dot Circles — earning increased")
                .setContentText("+" + inc + " · revenue today: " + total)
                .setStyle(new NotificationCompat.BigTextStyle()
                        .bigText("Your earning increased by " + inc + ". Revenue today: " + total + ". Tap to open Dot Circles."))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setAutoCancel(true)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        if (content != null) b.setContentIntent(content);

        try {
            int id = INCREASE_ID_BASE + (int) (System.currentTimeMillis() % 100000);
            nm.notify(id, b.build());
            android.util.Log.i("RevenueNotification", "earning-increase notify id=" + id + " +" + inc + " total=" + total);
        } catch (Throwable t) {
            android.util.Log.e("RevenueNotification", "earning-increase notify failed", t);
        }
    }
}
