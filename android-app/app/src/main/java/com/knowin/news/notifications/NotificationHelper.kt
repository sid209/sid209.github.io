package com.knowin.news.notifications

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.knowin.news.MainActivity
import com.knowin.news.R
import com.knowin.news.data.AppNotification
import com.knowin.news.data.Article

object NotificationHelper {
    const val CHANNEL_NEWS = "briefly_news"
    const val CHANNEL_EARNINGS = "briefly_earnings"
    const val CHANNEL_LOCK_NEWS = "knowin_lockscreen"
    const val LOCK_NEWS_ID = 4242

    fun ensureChannels(context: Context) {
        val manager = NotificationManagerCompat.from(context)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_NEWS, "Breaking news", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "New story digests from Knowin"
            }
        )
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_EARNINGS, "Wallet & earnings", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Opinion approvals, rewards and payouts"
            }
        )
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_LOCK_NEWS, "Lock screen news", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Latest headline, kept quiet on your lock screen"
                setShowBadge(false)
                setSound(null, null)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            }
        )
    }

    fun show(context: Context, notif: AppNotification) {
        ensureChannels(context)
        val isEarning = notif.type == "earning" || notif.type == "payout"
        val channelId = if (isEarning) CHANNEL_EARNINGS else CHANNEL_NEWS

        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("open_tab", if (isEarning) "earn" else "home")
            putExtra("article_id", notif.articleId ?: "")
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            notif.id.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val notification = NotificationCompat.Builder(context, channelId)
            .setSmallIcon(R.drawable.ic_stat_bell)
            .setContentTitle(notif.title)
            .setContentText(notif.body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(notif.body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        try {
            NotificationManagerCompat.from(context).notify(notif.id.hashCode(), notification)
        } catch (_: SecurityException) {
            // POST_NOTIFICATIONS not granted (Android 13+) — in-app feed still works.
        }
    }

    /** Silent headline card that sits on the lock screen; replaced on every refresh. */
    fun showLockNews(context: Context, article: Article, image: Bitmap?) {
        ensureChannels(context)
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("article_id", article.id)
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            LOCK_NEWS_ID,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val builder = NotificationCompat.Builder(context, CHANNEL_LOCK_NEWS)
            .setSmallIcon(R.drawable.ic_stat_bell)
            .setContentTitle(article.title)
            .setContentText("${article.source} · ${article.category}")
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_RECOMMENDATION)
            .setContentIntent(pendingIntent)
            .setAutoCancel(true)

        if (image != null) {
            builder.setLargeIcon(image)
            builder.setStyle(
                NotificationCompat.BigPictureStyle()
                    .bigPicture(image)
                    .setSummaryText("${article.source} · ${article.category}")
            )
        } else {
            builder.setStyle(NotificationCompat.BigTextStyle().bigText(article.short))
        }

        try {
            NotificationManagerCompat.from(context).notify(LOCK_NEWS_ID, builder.build())
        } catch (_: SecurityException) {
            // POST_NOTIFICATIONS not granted.
        }
    }
}
