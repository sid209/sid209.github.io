package com.dotcircles.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import java.util.ArrayList;
import java.util.List;

/** Local-only push notifications; views are held until the daily view slots (00:00, 18:00, 21:00), likes and replies are immediate. Nothing is sent remotely. */
public final class PostEngagementNotification {
    public static final String CHANNEL_ID = "post_engagement_channel";
    public static final String FOLLOW_CHANNEL_ID = "follow_channel";
    public static final String KIND_VIEWS = "views";
    public static final String KIND_LIKES = "likes";
    public static final String KIND_REPLIES = "replies";
    public static final String KIND_NEW_FOLLOWER = "new_follower";
    public static final String KIND_FOLLOW_CONFIRM = "follow_confirm";

    private static final int VIEWS_ID_BASE = 7000;
    private static final int LIKES_ID_BASE = 8000;
    private static final int REPLIES_ID_BASE = 9000;
    private static final int FOLLOW_ID_BASE = 10000;
    private static final int MAX_DYNAMIC_ID_SPAN = 900;
    // View notifications are emitted only at these daily slot times (local).
    private static final int[] VIEW_SLOT_HOURS = {0, 18, 21}; // 00:00, 18:00, 21:00
    // Follow notifications are flushed at these daily slot times (local),
    // at most twice a day, as a single combined notification per flush.
    private static final int[] FOLLOW_SLOT_HOURS = {0, 12}; // 00:00, 12:00
    private static final android.os.Handler HANDLER = new android.os.Handler(android.os.Looper.getMainLooper());
    private static final java.util.Map<String, ViewBatch> VIEW_BATCHES = new java.util.HashMap<>();
    private static volatile boolean viewFlushCheckPending = false;
    private static final List<FollowEvent> FOLLOW_QUEUE = new ArrayList<>();
    private static volatile boolean followFlushCheckPending = false;
    private static Context APP_CONTEXT;

    private PostEngagementNotification() {}

    public static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "Post views, likes + replies",
                NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("Local notifications when views, likes or replies increase on a post");
        ch.setLockscreenVisibility(NotificationCompat.VISIBILITY_PRIVATE);
        nm.createNotificationChannel(ch);

        NotificationChannel followCh = new NotificationChannel(
                FOLLOW_CHANNEL_ID,
                "Follows",
                NotificationManager.IMPORTANCE_DEFAULT);
        followCh.setDescription("Local notifications when you follow an account or gain a follower");
        followCh.setLockscreenVisibility(NotificationCompat.VISIBILITY_PRIVATE);
        nm.createNotificationChannel(followCh);
    }

    /** Local follow alerts; kind is new_follower or follow_confirm.
     *  Events are queued and flushed at the daily follow slots (00:00, 12:00),
     *  as one combined notification per flush. */
    public static void notifyFollow(Context ctx, String handle, String kind) {
        if (ctx == null) return;
        if (ctx.getApplicationContext() != null) APP_CONTEXT = ctx.getApplicationContext();
        if (handle == null || handle.trim().isEmpty()) handle = "a member";
        queueFollow(handle.trim().replaceFirst("^@+", ""), kind);
    }

    /** Queue a follow event; it is flushed at the next follow slot. */
    private static void queueFollow(String handle, String kind) {
        synchronized (FOLLOW_QUEUE) {
            FOLLOW_QUEUE.add(new FollowEvent(handle, kind));
        }
        scheduleFollowFlushCheck();
    }

    /** Schedule (once) a check at the next daily follow slot. */
    private static void scheduleFollowFlushCheck() {
        if (followFlushCheckPending) return;
        followFlushCheckPending = true;
        long delay = nextFollowSlotDelay(System.currentTimeMillis());
        HANDLER.postDelayed(() -> {
            followFlushCheckPending = false;
            flushAllFollowEvents();
        }, delay);
    }

    /** Milliseconds until the next 00:00/12:00 (local). */
    private static long nextFollowSlotDelay(long now) {
        java.time.LocalDateTime t = java.time.LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(now),
                java.time.ZoneId.systemDefault());
        long dayStart = java.time.LocalDate.from(t).atStartOfDay(java.time.ZoneId.systemDefault())
                .toInstant().toEpochMilli();
        for (int h : FOLLOW_SLOT_HOURS) {
            long target = dayStart + h * 3600000L;
            if (target > now) return target - now;
        }
        return dayStart + 24L * 3600000L - now; // tomorrow 00:00
    }

    /** Emit the queued follow events as a single combined notification; only if any. */
    private static void flushAllFollowEvents() {
        List<FollowEvent> events;
        synchronized (FOLLOW_QUEUE) {
            events = new ArrayList<>(FOLLOW_QUEUE);
            FOLLOW_QUEUE.clear();
        }
        if (events.isEmpty() || APP_CONTEXT == null) return;
        int newFollowers = 0;
        int followConfirms = 0;
        java.util.TreeSet<String> newFollowerHandles = new java.util.TreeSet<>();
        java.util.TreeSet<String> confirmHandles = new java.util.TreeSet<>();
        for (FollowEvent e : events) {
            if (KIND_NEW_FOLLOWER.equalsIgnoreCase(e.kind)) {
                newFollowers++;
                newFollowerHandles.add(e.handle);
            } else if (KIND_FOLLOW_CONFIRM.equalsIgnoreCase(e.kind)) {
                followConfirms++;
                confirmHandles.add(e.handle);
            }
        }
        String title = "Dot Circles — " + newFollowers + (newFollowers == 1 ? " new follower" : " new followers")
                + ", " + followConfirms + (followConfirms == 1 ? " follow confirm" : " follow confirms");
        StringBuilder text = new StringBuilder();
        if (newFollowers > 0) {
            text.append(newFollowers).append(newFollowers == 1 ? " new follower" : " new followers").append(": ");
            boolean first = true;
            for (String h : newFollowerHandles) {
                if (!first) text.append(", ");
                text.append("@").append(h);
                first = false;
            }
            text.append(". ");
        }
        if (followConfirms > 0) {
            text.append(followConfirms).append(followConfirms == 1 ? " follow confirm" : " follow confirms").append(": ");
            boolean first = true;
            for (String h : confirmHandles) {
                if (!first) text.append(", ");
                text.append("@").append(h);
                first = false;
            }
            text.append(". ");
        }
        text.append("Tap to open Dot Circles.");

        postFollowNotification(APP_CONTEXT, title, text.toString());
    }

    private static void postFollowNotification(Context app, String title, String text) {
        createChannel(app);
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("dotcircles://post"));
        open.setPackage(app.getPackageName());
        int id = FOLLOW_ID_BASE + (int) (System.currentTimeMillis() % MAX_DYNAMIC_ID_SPAN);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        PendingIntent contentIntent = PendingIntent.getActivity(app, id, open, flags);

        NotificationCompat.Builder b = new NotificationCompat.Builder(app, FOLLOW_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setCategory(NotificationCompat.CATEGORY_SOCIAL)
                .setAutoCancel(true)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setContentIntent(contentIntent);
        try { nm.notify(id, b.build()); } catch (Throwable ignored) {}
    }

    /** @param kind views|likes|replies; @param delta positive count increase; @param total current total, or -1. */
    public static void notifyEngagement(Context ctx, String kind, String category, String postId, String title,
                                        int delta, int total) {
        if (ctx == null || delta <= 0) return;
        Context app = ctx.getApplicationContext();
        if (app == null) app = ctx;
        String safeCategory = category == null ? "" : category;
        String safePostId = postId == null ? "" : postId;
        String safeTitle = title == null || title.trim().isEmpty() ? "Post" : title.trim();

        if (KIND_VIEWS.equalsIgnoreCase(kind)) {
            Context appContext = app;
            HANDLER.post(() -> queueViewsOnMain(
                    appContext, safeCategory, safePostId, safeTitle, delta, total));
            return;
        }
        postNotification(app, kind, safeCategory, safePostId, safeTitle, delta, total);
    }

    /** Views are grouped per post and held until the next daily view slot (00:00, 18:00, 21:00); only nonzero batches notify. */
    private static void queueViewsOnMain(Context app, String category, String postId, String title,
                                         int delta, int total) {
        String key = category + "|" + postId;
        ViewBatch batch = VIEW_BATCHES.get(key);
        if (batch == null) {
            batch = new ViewBatch(app, category, postId);
            VIEW_BATCHES.put(key, batch);
        }
        batch.pendingDelta += delta;
        batch.total = total;
        batch.title = title;
        scheduleViewFlushCheck();
    }

    /** Schedule (once) a check at the next daily view slot. */
    private static void scheduleViewFlushCheck() {
        if (viewFlushCheckPending) return;
        viewFlushCheckPending = true;
        long delay = nextViewSlotDelay(System.currentTimeMillis());
        HANDLER.postDelayed(() -> {
            viewFlushCheckPending = false;
            flushAllViewBatches();
        }, delay);
    }

    /** Milliseconds until the next 00:00/18:00/21:00 (local). */
    private static long nextViewSlotDelay(long now) {
        java.time.LocalDateTime t = java.time.LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(now),
                java.time.ZoneId.systemDefault());
        long dayStart = java.time.LocalDate.from(t).atStartOfDay(java.time.ZoneId.systemDefault())
                .toInstant().toEpochMilli();
        for (int h : VIEW_SLOT_HOURS) {
            long target = dayStart + h * 3600000L;
            if (target > now) return target - now;
        }
        return dayStart + 24L * 3600000L - now; // tomorrow 00:00
    }

    /** Emit every pending view batch at a view slot; only nonzero batches notify. */
    private static void flushAllViewBatches() {
        for (java.util.Map.Entry<String, ViewBatch> e : VIEW_BATCHES.entrySet()) {
            ViewBatch batch = e.getValue();
            if (batch != null && batch.pendingDelta > 0) {
                postNotification(batch.ctx, KIND_VIEWS, batch.category, batch.postId, batch.title,
                        batch.pendingDelta, batch.total);
            }
        }
        VIEW_BATCHES.clear();
    }

    private static void postNotification(Context app, String kind, String safeCategory, String safePostId,
                                         String safeTitle, int delta, int total) {
        if (app == null || delta <= 0) return;
        createChannel(app);
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        boolean likes = KIND_LIKES.equalsIgnoreCase(kind);
        boolean replies = KIND_REPLIES.equalsIgnoreCase(kind);
        String nounSingular = likes ? "like" : (replies ? "reply" : "view");
        String nounPlural = likes ? "likes" : (replies ? "replies" : "views");
        String noun = delta == 1 ? nounSingular : nounPlural;

        String contentTitle = "Dot Circles — +" + delta + " " + noun;
        StringBuilder contentText = new StringBuilder(safeTitle).append(" · +").append(delta).append(" ").append(noun);
        if (total >= 0) contentText.append(" · total ").append(total);

        Intent open = new Intent(Intent.ACTION_VIEW);
        String link = safeCategory.isEmpty() || safePostId.isEmpty()
                ? "dotcircles://post"
                : "dotcircles://post/" + Uri.encode(safeCategory) + "/" + Uri.encode(safePostId);
        open.setData(Uri.parse(link));
        open.setPackage(app.getPackageName());

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;

        int idBase = likes ? LIKES_ID_BASE : (replies ? REPLIES_ID_BASE : VIEWS_ID_BASE);
        int id = idBase + (int) (System.currentTimeMillis() % MAX_DYNAMIC_ID_SPAN);
        PendingIntent contentIntent = PendingIntent.getActivity(app, id, open, flags);

        NotificationCompat.Builder b = new NotificationCompat.Builder(app, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(contentTitle)
                .setContentText(contentText.toString())
                .setStyle(new NotificationCompat.BigTextStyle().bigText(contentText.toString()))
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setCategory(NotificationCompat.CATEGORY_SOCIAL)
                .setAutoCancel(true)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setContentIntent(contentIntent);

        try { nm.notify(id, b.build()); } catch (Throwable ignored) {}
    }

    private static final class FollowEvent {
        final String handle;
        final String kind;

        FollowEvent(String handle, String kind) {
            this.handle = handle;
            this.kind = kind;
        }
    }

    private static final class ViewBatch {
        final Context ctx;
        final String category;
        final String postId;
        int pendingDelta;
        int total;
        String title = "Post";

        ViewBatch(Context ctx, String category, String postId) {
            this.ctx = ctx;
            this.category = category;
            this.postId = postId;
        }
    }

    public static int activeNotificationCount(Context ctx) {
        if (ctx == null) return 0;
        NotificationManager nm = (NotificationManager) ctx.getApplicationContext().getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return 0;
        try { return nm.getActiveNotifications().length; } catch (Throwable ignored) { return 0; }
    }

    public static boolean notificationsEnabled(Context ctx) {
        if (ctx == null) return false;
        NotificationManager nm = (NotificationManager) ctx.getApplicationContext().getSystemService(Context.NOTIFICATION_SERVICE);
        return nm != null && nm.areNotificationsEnabled();
    }
}
