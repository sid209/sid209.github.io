package com.knowin.news.notifications

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.knowin.news.MainActivity
import com.knowin.news.R
import com.knowin.news.data.AppNotification

object NotificationHelper {
    const val CHANNEL_NEWS = "briefly_news"
    const val CHANNEL_EARNINGS = "briefly_earnings"

    fun ensureChannels(context: Context) {
        val manager = NotificationManagerCompat.from(context)
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_NEWS, "Breaking news", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "New story digests from knowin"
            }
        )
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_EARNINGS, "Wallet & earnings", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Opinion approvals, rewards and payouts"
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
}
