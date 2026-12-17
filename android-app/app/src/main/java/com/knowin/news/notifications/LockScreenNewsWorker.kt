package com.knowin.news.notifications

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.knowin.news.data.ApiFactory
import com.knowin.news.data.BrieflyPrefs
import okhttp3.OkHttpClient
import okhttp3.Request
import java.io.IOException
import java.util.concurrent.TimeUnit

/**
 * Keeps one silent headline card on the lock screen, refreshed every 30 minutes
 * (WorkManager's minimum for periodic work is 15). The notification shows the
 * latest story image + headline in the user's chosen language; tapping opens the app.
 */
class LockScreenNewsWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val prefs = BrieflyPrefs(applicationContext)
        if (!prefs.lockNewsEnabled()) return Result.success()
        return try {
            val response = ApiFactory.api.news(limit = 5, lang = prefs.lang())
            val article = response.articles.firstOrNull { !it.image.isNullOrBlank() }
                ?: response.articles.firstOrNull()
            if (article != null) {
                NotificationHelper.showLockNews(applicationContext, article, fetchImage(article.image))
            }
            Result.success()
        } catch (e: IOException) {
            Result.retry()
        } catch (e: Exception) {
            Result.success()
        }
    }

    private fun fetchImage(url: String?): Bitmap? {
        if (url.isNullOrBlank()) return null
        return try {
            val request = Request.Builder()
                .url(url)
                .header("User-Agent", "Knowin/1.0 (Android)")
                .build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return null
                response.body?.byteStream()?.let { BitmapFactory.decodeStream(it) }
            }
        } catch (_: Exception) {
            null
        }
    }

    companion object {
        private const val UNIQUE = "knowin-lockscreen-news"
        private const val UNIQUE_NOW = "knowin-lockscreen-news-now"

        private val client = OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(10, TimeUnit.SECONDS)
            .build()

        private fun networkConstraint() = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<LockScreenNewsWorker>(30, TimeUnit.MINUTES)
                .setConstraints(networkConstraint())
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                UNIQUE,
                ExistingPeriodicWorkPolicy.UPDATE,
                request,
            )
        }

        /** Post the card right away (e.g. when the reader turns the feature on). */
        fun runNow(context: Context) {
            val request = OneTimeWorkRequestBuilder<LockScreenNewsWorker>()
                .setConstraints(networkConstraint())
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(UNIQUE_NOW, ExistingWorkPolicy.REPLACE, request)
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(UNIQUE)
            WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_NOW)
            NotificationManagerCompat.from(context).cancel(NotificationHelper.LOCK_NEWS_ID)
        }
    }
}
