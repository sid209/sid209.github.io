package com.knowin.news

import android.app.Application
import coil.Coil
import coil.ImageLoader
import com.knowin.news.data.BrieflyPrefs
import com.knowin.news.notifications.LockScreenNewsWorker
import com.knowin.news.notifications.NotificationHelper
import com.knowin.news.notifications.NotificationPollWorker

class BrieflyApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        Coil.setImageLoader(
            ImageLoader.Builder(this)
                .crossfade(true)
                .build()
        )
        NotificationHelper.ensureChannels(this)
        runCatching { NotificationPollWorker.schedule(this) }
        if (BrieflyPrefs(this).lockNewsEnabled()) {
            runCatching { LockScreenNewsWorker.schedule(this) }
        }
    }
}
