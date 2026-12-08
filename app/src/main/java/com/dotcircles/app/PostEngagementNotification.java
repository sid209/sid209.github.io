package com.dotcircles.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;

/** Local-only push notifications for views + likes on a post. Nothing is sent remotely. */
public final class PostEngagementNotification {
    public static final String CHANNEL_ID = "post_engagement_channel";
    public static final String KIND_VIEWS = "views";
    public static final String KIND_LIKES = "likes";

    private static final int VIEWS_ID_BASE = 7000;
    private static final int LIKES_ID_BASE = 8000;
    private static final int MAX_DYNAMIC_ID_SPAN = 900;

    private PostEngagementNotification() {}

    public static void createChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL_ID,
                "Post views + likes",
                NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("Local notifications when views or likes increase on a post");
        ch.setLockscreenVisibility(NotificationCompat.VISIBILITY_PRIVATE);
        nm.createNotificationChannel(ch);
    }

    /** @param kind views|likes; @param delta positive count increase; @param total current total, or -1. */
    public static void notifyEngagement(Context ctx, String kind, String category, String postId, String title,
                                        int delta, int total) {
        if (ctx == null || delta <= 0) return;
        Context app = ctx.getApplicationContext();
        createChannel(app);
        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        boolean likes = KIND_LIKES.equalsIgnoreCase(kind);
        String safeCategory = category == null ? "" : category;
        String safePostId = postId == null ? "" : postId;
        String safeTitle = title == null || title.trim().isEmpty() ? "Post" : title.trim();
        String nounSingular = likes ? "like" : "view";
        String nounPlural = likes ? "likes" : "views";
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

        int idBase = likes ? LIKES_ID_BASE : VIEWS_ID_BASE;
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
