package com.knowin.news.data

import android.content.Context
import android.content.SharedPreferences
import com.google.gson.Gson
import com.google.gson.reflect.TypeToken

/** Tiny local prefs: saved/read article ids and the dark-mode choice. */
class BrieflyPrefs(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("briefly", Context.MODE_PRIVATE)

    private val gson = Gson()

    fun savedIds(): Set<String> = prefs.getStringSet(KEY_SAVED, emptySet()) ?: emptySet()
    fun readIds(): Set<String> = prefs.getStringSet(KEY_READ, emptySet()) ?: emptySet()
    fun hiddenIds(): Set<String> = prefs.getStringSet(KEY_HIDDEN, emptySet()) ?: emptySet()

    fun saveSets(saved: Set<String>, read: Set<String>, hidden: Set<String> = hiddenIds()) {
        prefs.edit()
            .putStringSet(KEY_SAVED, saved)
            .putStringSet(KEY_READ, read)
            .putStringSet(KEY_HIDDEN, hidden)
            .apply()
    }

    /** Full copies of saved stories, so they still open after the feed rotates. */
    fun savedArticles(): Map<String, Article> {
        val raw = prefs.getString(KEY_SAVED_ARTICLES, null) ?: return emptyMap()
        return runCatching {
            gson.fromJson<Map<String, Article>>(raw, object : TypeToken<Map<String, Article>>() {}.type)
        }.getOrDefault(emptyMap())
    }

    fun saveSavedArticles(articles: Map<String, Article>) {
        prefs.edit().putString(KEY_SAVED_ARTICLES, gson.toJson(articles)).apply()
    }

    /** null = follow system */
    fun darkTheme(): Boolean? =
        if (prefs.contains(KEY_DARK)) prefs.getBoolean(KEY_DARK, false) else null

    fun setDarkTheme(dark: Boolean) {
        prefs.edit().putBoolean(KEY_DARK, dark).apply()
    }

    fun lang(): String = prefs.getString(KEY_LANG, "en") ?: "en"

    fun setLang(lang: String) {
        prefs.edit().putString(KEY_LANG, lang).apply()
    }

    /** Category ids the reader picked as interests (empty = classic feed). */
    fun interests(): Set<String> = prefs.getStringSet(KEY_INTERESTS, emptySet()) ?: emptySet()

    fun setInterests(ids: Set<String>) {
        prefs.edit().putStringSet(KEY_INTERESTS, ids).apply()
    }

    fun localRegion(): Pair<String, String>? {
        val state = prefs.getString(KEY_LOCAL_STATE, null) ?: return null
        return state to (prefs.getString(KEY_LOCAL_CITY, "") ?: "")
    }

    fun setLocalRegion(state: String, city: String) {
        prefs.edit().putString(KEY_LOCAL_STATE, state).putString(KEY_LOCAL_CITY, city).apply()
    }

    /** Stable per-install id so creator views/engagements are credited once per reader. */
    fun viewerId(): String {
        prefs.getString(KEY_VIEWER, null)?.let { return it }
        val id = java.util.UUID.randomUUID().toString()
        prefs.edit().putString(KEY_VIEWER, id).apply()
        return id
    }

    // ---- notifications (worker dedupe) ----------------------------------------

    fun shownNotifIds(): Set<String> =
        prefs.getStringSet(KEY_SHOWN_NOTIFS, emptySet()) ?: emptySet()

    fun saveShownNotifIds(ids: Set<String>) {
        prefs.edit().putStringSet(KEY_SHOWN_NOTIFS, ids.toList().takeLast(200).toSet()).apply()
    }

    fun notifBaselineDone(): Boolean = prefs.getBoolean(KEY_NOTIF_BASELINE, false)

    fun setNotifBaselineDone(done: Boolean) {
        prefs.edit().putBoolean(KEY_NOTIF_BASELINE, done).apply()
    }

    // ---- lock screen news -----------------------------------------------------

    fun lockNewsEnabled(): Boolean = prefs.getBoolean(KEY_LOCK_NEWS, false)

    fun setLockNewsEnabled(on: Boolean) {
        prefs.edit().putBoolean(KEY_LOCK_NEWS, on).apply()
    }

    private companion object {
        const val KEY_SAVED = "saved_ids"
        const val KEY_SAVED_ARTICLES = "saved_articles"
        const val KEY_READ = "read_ids"
        const val KEY_HIDDEN = "hidden_ids"
        const val KEY_DARK = "dark_theme"
        const val KEY_LANG = "news_lang"
        const val KEY_INTERESTS = "interest_ids"
        const val KEY_VIEWER = "viewer_id"
        const val KEY_LOCAL_STATE = "local_state"
        const val KEY_LOCAL_CITY = "local_city"
        const val KEY_SHOWN_NOTIFS = "shown_notif_ids"
        const val KEY_NOTIF_BASELINE = "notif_baseline_done"
        const val KEY_LOCK_NEWS = "lock_news_enabled"
    }
}
