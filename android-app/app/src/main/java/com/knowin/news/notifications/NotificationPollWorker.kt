package com.knowin.news.notifications

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.knowin.news.data.ApiFactory
import com.knowin.news.data.BrieflyPrefs
import com.knowin.news.ui.FeatureFlags
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * Polls the Briefly backend for new notifications (news digests + earning
 * events) and turns each unseen one into a local system notification.
 * WorkManager's minimum periodic interval is 15 minutes.
 */
class NotificationPollWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val prefs = BrieflyPrefs(applicationContext)
        return try {
            val response = ApiFactory.api.notifications(limit = 30)
            val serverIds = response.notifications.map { it.id }
            val shown = prefs.shownNotifIds().toMutableSet()

            if (!prefs.notifBaselineDone()) {
                // First run: remember what exists without notifying, to avoid a flood.
                shown.addAll(serverIds)
                prefs.saveShownNotifIds(shown)
                prefs.setNotifBaselineDone(true)
                return Result.success()
            }

            for (notif in response.notifications) {
                if (notif.id !in shown) {
                    val isEarning = notif.type == "earning" || notif.type == "payout"
                    if (!isEarning || FeatureFlags.EARNING) {
                        NotificationHelper.show(applicationContext, notif)
                    }
                    shown.add(notif.id)
                }
            }
            prefs.saveShownNotifIds(shown)
            Result.success()
        } catch (e: IOException) {
            Result.retry()
        } catch (e: Exception) {
            Result.failure()
        }
    }

    companion object {
        private const val UNIQUE_WORK_NAME = "briefly-notification-poll"

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<NotificationPollWorker>(15, TimeUnit.MINUTES)
                .setConstraints(
                    Constraints.Builder()
                        .setRequiredNetworkType(NetworkType.CONNECTED)
                        .build()
                )
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                UNIQUE_WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request,
            )
        }
    }
}
