package com.knowin.news.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.knowin.news.data.ApiFactory
import com.knowin.news.data.AppNotification
import com.knowin.news.data.Article
import com.knowin.news.data.BrieflyPrefs
import com.knowin.news.data.CommunityActionResponse
import com.knowin.news.data.CommunityLikeRequest
import com.knowin.news.data.CommunityOpinion
import com.knowin.news.data.CommunityReplyRequest
import com.knowin.news.data.CommunityRules
import com.knowin.news.data.OpinionsOverview
import com.knowin.news.notifications.LockScreenNewsWorker
import com.knowin.news.data.PayoutRequest
import com.knowin.news.data.Prompt
import com.knowin.news.data.RegionEntry
import com.knowin.news.data.SubmitOpinionRequest
import com.knowin.news.data.TrackRequest
import com.knowin.news.data.friendlyError
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

val CATEGORIES = listOf("all", "india", "local", "politics", "world", "business", "technology", "entertainment", "sports", "viral")

data class EarnState(
    val overview: OpinionsOverview? = null,
    val loading: Boolean = false,
    val error: String? = null,
    val submitting: Boolean = false,
    val submitError: String? = null,
    val loadedAt: Long = 0L,
    val community: List<CommunityOpinion> = emptyList(),
    val communityRules: CommunityRules? = null,
    val communityLoadedAt: Long = 0L,
) {
    val wallet get() = overview?.wallet
    val prompts get() = overview?.prompts.orEmpty()
    val submissions get() = overview?.submissions.orEmpty()
    val payouts get() = overview?.payouts.orEmpty()
    val leaderboard get() = overview?.leaderboard.orEmpty()
    val stats get() = overview?.stats
    val rules get() = overview?.rules
}

data class LocalState(
    val regions: List<RegionEntry> = emptyList(),
    val selectedState: String? = null,
    val selectedCity: String? = null,
    val cityArticles: List<Article> = emptyList(),
    val stateArticles: List<Article> = emptyList(),
    val loading: Boolean = false,
    val status: String? = null,
)

class BrieflyViewModel(application: Application) : AndroidViewModel(application) {

    private val api = ApiFactory.api
    private val prefs = BrieflyPrefs(application)

    // Feed
    private val _articles = MutableStateFlow<List<Article>>(emptyList())
    val articles: StateFlow<List<Article>> = _articles.asStateFlow()

    private val _category = MutableStateFlow("all")
    val category: StateFlow<String> = _category.asStateFlow()

    private val _generatedAt = MutableStateFlow<String?>(null)
    val generatedAt: StateFlow<String?> = _generatedAt.asStateFlow()

    private val _feedLoading = MutableStateFlow(false)
    val feedLoading: StateFlow<Boolean> = _feedLoading.asStateFlow()

    private val _feedError = MutableStateFlow<String?>(null)
    val feedError: StateFlow<String?> = _feedError.asStateFlow()

    // Search
    private val _searchQuery = MutableStateFlow("")
    val searchQuery: StateFlow<String> = _searchQuery.asStateFlow()

    private val _searchResults = MutableStateFlow<List<Article>>(emptyList())
    val searchResults: StateFlow<List<Article>> = _searchResults.asStateFlow()

    private val _searchLoading = MutableStateFlow(false)
    val searchLoading: StateFlow<Boolean> = _searchLoading.asStateFlow()

    private val _searchError = MutableStateFlow<String?>(null)
    val searchError: StateFlow<String?> = _searchError.asStateFlow()

    // Local state
    private val _savedIds = MutableStateFlow(prefs.savedIds())
    val savedIds: StateFlow<Set<String>> = _savedIds.asStateFlow()

    private val _readIds = MutableStateFlow(prefs.readIds())
    val readIds: StateFlow<Set<String>> = _readIds.asStateFlow()

    private val _hiddenIds = MutableStateFlow(prefs.hiddenIds())
    val hiddenIds: StateFlow<Set<String>> = _hiddenIds.asStateFlow()

    /** Saved stories resolved by id, so saves survive feed refreshes and language switches. */
    private val _savedCache = MutableStateFlow(prefs.savedArticles())
    val savedCache: StateFlow<Map<String, Article>> = _savedCache.asStateFlow()

    // ---- paging ---------------------------------------------------------------
    private val feedPageSize = 50
    private var feedLoadedCount = 0

    private val _feedHasMore = MutableStateFlow(false)
    val feedHasMore: StateFlow<Boolean> = _feedHasMore.asStateFlow()

    private val _feedLoadingMore = MutableStateFlow(false)
    val feedLoadingMore: StateFlow<Boolean> = _feedLoadingMore.asStateFlow()

    // ---- local / regional news -------------------------------------------------
    private val _local = MutableStateFlow(
        LocalState(
            selectedState = prefs.localRegion()?.first,
            selectedCity = prefs.localRegion()?.second?.takeIf { it.isNotBlank() },
        )
    )
    val local: StateFlow<LocalState> = _local.asStateFlow()

    private val _darkTheme = MutableStateFlow(prefs.darkTheme())
    val darkTheme: StateFlow<Boolean?> = _darkTheme.asStateFlow()

    private val _lang = MutableStateFlow(prefs.lang().takeIf { isSupportedLang(it) } ?: "en")
    val lang: StateFlow<String> = _lang.asStateFlow()

    // Interests picked by the reader; ranked first in the feed.
    private val _interests = MutableStateFlow(prefs.interests())
    val interests: StateFlow<Set<String>> = _interests.asStateFlow()

    // Earn
    private val _earn = MutableStateFlow(EarnState())
    val earn: StateFlow<EarnState> = _earn.asStateFlow()

    // Notifications
    private val _notifs = MutableStateFlow<List<AppNotification>>(emptyList())
    val notifs: StateFlow<List<AppNotification>> = _notifs.asStateFlow()

    // Lock screen news
    private val _lockNews = MutableStateFlow(prefs.lockNewsEnabled())
    val lockNews: StateFlow<Boolean> = _lockNews.asStateFlow()

    fun toggleLockNews(on: Boolean) {
        prefs.setLockNewsEnabled(on)
        _lockNews.value = on
        val ctx = getApplication<Application>()
        if (on) {
            LockScreenNewsWorker.schedule(ctx)
            LockScreenNewsWorker.runNow(ctx)
        } else {
            LockScreenNewsWorker.cancel(ctx)
        }
    }

    private val _notifUnread = MutableStateFlow(0)
    val notifUnread: StateFlow<Int> = _notifUnread.asStateFlow()

    init {
        loadFeed(force = false)
        loadEarn(force = false)
        loadNotifications()
    }

    // ---- derived helpers ------------------------------------------------------

    fun countsByCategory(): Map<String, Int> =
        _articles.value.groupingBy { it.category.lowercase() }.eachCount()

    fun promptForArticle(articleId: String): Prompt? =
        _earn.value.prompts.firstOrNull { it.articleId == articleId && !it.submitted && !it.isFull && !it.isExpired }

    // ---- feed -----------------------------------------------------------------

    fun setCategory(id: String) {
        _category.value = id
    }

    /** Add/remove an interest and re-rank the feed. */
    fun toggleInterest(id: String) {
        val next = _interests.value.toMutableSet()
        if (!next.add(id)) next.remove(id)
        _interests.value = next
        prefs.setInterests(next)
        loadFeed(force = false)
    }

    private fun interestsParam(): String? =
        _interests.value.joinToString(",").takeIf { it.isNotEmpty() }

    private var feedLangInFlight: String? = null

    fun loadFeed(force: Boolean) {
        val reqLang = _lang.value
        // Same-language loads dedupe; a language switch always starts a new
        // load and the stale response is discarded below.
        if (_feedLoading.value && feedLangInFlight == reqLang) return
        viewModelScope.launch {
            _feedLoading.value = true
            feedLangInFlight = reqLang
            if (reqLang == _lang.value) _feedError.value = null
            try {
                if (force) runCatching { api.refresh(reqLang) }
                val res = api.news(category = "all", limit = feedPageSize, offset = 0, lang = reqLang, interests = interestsParam())
                if (reqLang == _lang.value) {
                    _articles.value = res.articles.filter { it.id !in _hiddenIds.value }
                    feedLoadedCount = res.articles.size
                    _feedHasMore.value = feedLoadedCount < res.total && res.articles.isNotEmpty()
                    _generatedAt.value = res.generatedAt
                }
            } catch (e: Throwable) {
                if (reqLang == _lang.value) _feedError.value = friendlyError(e)
            } finally {
                if (feedLangInFlight == reqLang) {
                    _feedLoading.value = false
                    feedLangInFlight = null
                }
            }
        }
    }

    /** Infinite scroll: append the next page when the list reaches the end. */
    fun loadMoreFeed() {
        if (_feedLoading.value || _feedLoadingMore.value || !_feedHasMore.value) return
        val reqLang = _lang.value
        viewModelScope.launch {
            _feedLoadingMore.value = true
            try {
                val res = api.news(category = "all", limit = feedPageSize, offset = feedLoadedCount, lang = reqLang, interests = interestsParam())
                if (reqLang == _lang.value) {
                    val known = _articles.value.map { it.id }.toSet()
                    val fresh = res.articles.filter { it.id !in known && it.id !in _hiddenIds.value }
                    _articles.value = _articles.value + fresh
                    feedLoadedCount += res.articles.size
                    _feedHasMore.value = feedLoadedCount < res.total && res.articles.isNotEmpty()
                }
            } catch (_: Throwable) {
                _feedHasMore.value = false
            } finally {
                _feedLoadingMore.value = false
            }
        }
    }

    /** Swipe right in a story: save it and pay the creator an engagement. */
    fun likeArticle(article: Article) {
        val articleId = article.id
        if (articleId !in _savedIds.value) {
            _savedIds.update { it + articleId }
            _savedCache.update { it + (articleId to article) }
            trackEvent(articleId, "like")
            persistSets()
        }
    }

    /** Swipe left: hide the story from the feed for good. */
    fun dislikeArticle(articleId: String) {
        _hiddenIds.update { it + articleId }
        _savedIds.update { it - articleId }
        _savedCache.update { it - articleId }
        persistSets()
        _articles.update { list -> list.filterNot { it.id == articleId } }
    }

    /**
     * The story that comes after this one in the feed (skipping hidden
     * ones). Call this BEFORE [dislikeArticle] removes the current story.
     */
    fun nextArticleAfter(articleId: String): Article? {
        val list = _articles.value
        val idx = list.indexOfFirst { it.id == articleId }
        if (idx < 0) return null
        return list.drop(idx + 1).firstOrNull { it.id !in _hiddenIds.value }
    }

    private val viewerId: String by lazy { prefs.viewerId() }

    /** Fire-and-forget view/engagement tracking for creator-owned stories. */
    fun trackEvent(articleId: String, type: String) {
        viewModelScope.launch {
            runCatching { api.track(TrackRequest(articleId, type, viewerId)) }
        }
    }

    fun onArticleOpened(article: Article) {
        trackEvent(article.id, "view")
        if (article.id in _readIds.value) return
        _readIds.update { it + article.id }
        persistSets()
    }

    fun toggleSaved(articleId: String, article: Article? = null) {
        val wasSaved = articleId in _savedIds.value
        _savedIds.update { cur -> if (wasSaved) cur - articleId else cur + articleId }
        if (wasSaved) {
            _savedCache.update { it - articleId }
        } else {
            if (article != null) _savedCache.update { it + (articleId to article) }
            trackEvent(articleId, "save")
        }
        persistSets()
    }

    /**
     * Saved stories can drop out of the loaded feed (refresh, language switch),
     * so fetch any saved id we can't resolve locally and cache it. Ids the server
     * no longer knows (404) are pruned so the badge matches what the list can show.
     */
    fun resolveSavedArticles() {
        val inFeed = _articles.value.mapTo(HashSet()) { it.id }
        val missing = _savedIds.value - inFeed - _savedCache.value.keys
        if (missing.isEmpty()) return
        viewModelScope.launch {
            for (id in missing) {
                runCatching { api.article(id).article }.fold(
                    onSuccess = { article ->
                        if (article != null && article.id in _savedIds.value) {
                            _savedCache.update { it + (article.id to article) }
                            prefs.saveSavedArticles(_savedCache.value)
                        }
                    },
                    onFailure = { e ->
                        if (e is retrofit2.HttpException && e.code() == 404) {
                            _savedIds.update { it - id }
                            persistSets()
                        }
                    },
                )
            }
        }
    }

    fun isSaved(articleId: String): Boolean = articleId in _savedIds.value

    private fun persistSets() {
        prefs.saveSets(_savedIds.value, _readIds.value, _hiddenIds.value)
        prefs.saveSavedArticles(_savedCache.value)
    }

    fun setLanguage(lang: String) {
        val next = if (isSupportedLang(lang)) lang else "en"
        if (next == _lang.value) return
        _lang.value = next
        prefs.setLang(next)
        _searchQuery.value = ""
        _searchResults.value = emptyList()
        _searchError.value = null
        loadFeed(force = true)
        loadEarn(force = true)
    }

    fun toggleDark(currentlyDark: Boolean) {
        val next = !currentlyDark
        _darkTheme.value = next
        prefs.setDarkTheme(next)
    }

    // ---- search ---------------------------------------------------------------

    fun onSearchQueryChange(query: String) {
        _searchQuery.value = query
    }

    fun runSearch(query: String) {
        val q = query.trim()
        if (q.isEmpty()) {
            _searchResults.value = emptyList()
            _searchError.value = null
            return
        }
        val reqLang = _lang.value
        viewModelScope.launch {
            _searchLoading.value = true
            _searchError.value = null
            try {
                val results = api.search(q, lang = reqLang).articles
                // Discard if the query or language changed while in flight.
                if (reqLang == _lang.value && _searchQuery.value.trim() == q) {
                    _searchResults.value = results
                }
            } catch (e: Throwable) {
                if (reqLang == _lang.value && _searchQuery.value.trim() == q) {
                    _searchError.value = friendlyError(e)
                    _searchResults.value = emptyList()
                }
            } finally {
                _searchLoading.value = false
            }
        }
    }

    // ---- local news -------------------------------------------------------------

    fun loadRegions() {
        if (_local.value.regions.isNotEmpty()) {
            if (_local.value.selectedState != null) loadLocal()
            return
        }
        viewModelScope.launch {
            runCatching { api.regions() }
                .onSuccess { res ->
                    _local.update { it.copy(regions = res.regions) }
                    val st = _local.value.selectedState
                    if (st != null && _local.value.selectedCity == null) {
                        val firstCity = res.regions.firstOrNull { it.name == st }?.cities?.firstOrNull()
                        if (firstCity != null) _local.update { it.copy(selectedCity = firstCity) }
                    }
                    if (_local.value.selectedState != null) loadLocal()
                }
                .onFailure { e -> _local.update { it.copy(status = friendlyError(e)) } }
        }
    }

    fun setLocalState(name: String) {
        val firstCity = _local.value.regions.firstOrNull { it.name == name }?.cities?.firstOrNull()
        _local.update { it.copy(selectedState = name, selectedCity = firstCity, status = null) }
        prefs.setLocalRegion(name, firstCity ?: "")
        loadLocal()
    }

    fun setLocalCity(name: String) {
        val st = _local.value.selectedState ?: return
        _local.update { it.copy(selectedCity = name, status = null) }
        prefs.setLocalRegion(st, name)
        loadLocal()
    }

    fun setLocalStatus(message: String) {
        _local.update { it.copy(status = message) }
    }

    /** Coordinates from the device location -> nearest state/city -> regional news. */
    fun useMyLocation(lat: Double, lon: Double) {
        viewModelScope.launch {
            try {
                val match = api.reverseGeo(lat, lon)
                _local.update {
                    it.copy(
                        selectedState = match.state,
                        selectedCity = match.city,
                        status = "Matched ${match.city}, ${match.state} (≈${match.distanceKm.roundToInt()} km away)",
                    )
                }
                prefs.setLocalRegion(match.state, match.city)
                loadLocal()
            } catch (e: Throwable) {
                _local.update { it.copy(status = friendlyError(e)) }
            }
        }
    }

    fun loadLocal() {
        val st = _local.value.selectedState ?: return
        if (_local.value.loading) return
        val city = _local.value.selectedCity ?: ""
        viewModelScope.launch {
            _local.update { it.copy(loading = true) }
            try {
                val res = api.regional(st, city)
                _local.update {
                    it.copy(
                        loading = false,
                        cityArticles = res.cityArticles,
                        stateArticles = res.stateArticles,
                    )
                }
            } catch (e: Throwable) {
                _local.update { it.copy(loading = false, status = friendlyError(e)) }
            }
        }
    }

    // ---- earn -----------------------------------------------------------------

    fun loadEarn(force: Boolean) {
        val state = _earn.value
        if (state.loading) return
        if (!force && state.overview != null && System.currentTimeMillis() - state.loadedAt < 20_000) return
        viewModelScope.launch {
            _earn.update { it.copy(loading = true, error = null) }
            try {
                val overview = api.opinions(lang = _lang.value)
                _earn.update {
                    it.copy(
                        overview = overview,
                        loading = false,
                        loadedAt = System.currentTimeMillis(),
                    )
                }
            } catch (e: Throwable) {
                _earn.update { it.copy(loading = false, error = friendlyError(e)) }
            }
        }
    }

    fun refreshAll() {
        loadFeed(force = true)
        loadEarn(force = true)
        loadNotifications()
    }

    // ---- community reactions on opinions ---------------------------------------

    fun loadCommunity(force: Boolean = false) {
        val state = _earn.value
        if (!force && state.communityLoadedAt > 0 && System.currentTimeMillis() - state.communityLoadedAt < 20_000) return
        viewModelScope.launch {
            try {
                val res = api.communityOpinions()
                _earn.update {
                    it.copy(
                        community = res.opinions,
                        communityRules = res.rules,
                        communityLoadedAt = System.currentTimeMillis(),
                    )
                }
            } catch (_: Throwable) {
                // best-effort
            }
        }
    }

    fun likeOpinion(id: String, onDone: (String?) -> Unit = {}) {
        viewModelScope.launch {
            try {
                val res = api.likeOpinion(id, CommunityLikeRequest(viewerId))
                onDone(communityMessage(res))
                loadEarn(force = true)
                loadCommunity(force = true)
            } catch (e: Throwable) {
                onDone(friendlyError(e))
            }
        }
    }

    fun replyOpinion(id: String, text: String, onDone: (String?) -> Unit = {}) {
        viewModelScope.launch {
            try {
                val res = api.replyOpinion(id, CommunityReplyRequest(viewerId, text))
                onDone(communityMessage(res))
                loadEarn(force = true)
                loadCommunity(force = true)
            } catch (e: Throwable) {
                onDone(friendlyError(e))
            }
        }
    }

    private fun communityMessage(res: CommunityActionResponse): String? =
        if (res.status == "approved") "Approved by the community 🎉" else null

    // ---- notifications ----------------------------------------------------------

    fun loadNotifications() {
        viewModelScope.launch {
            try {
                val res = api.notifications(limit = 50)
                val visible = if (FeatureFlags.EARNING) {
                    res.notifications
                } else {
                    res.notifications.filter { it.type != "earning" && it.type != "payout" }
                }
                _notifs.value = visible
                _notifUnread.value = if (FeatureFlags.EARNING) res.unreadCount else visible.count { !it.read }
            } catch (_: Throwable) {
                // best-effort
            }
        }
    }

    fun markNotifRead(id: String) {
        _notifs.update { list -> list.map { if (it.id == id) it.copy(read = true) else it } }
        _notifUnread.value = _notifs.value.count { !it.read }
        viewModelScope.launch {
            runCatching { api.markNotificationRead(id) }
                .onSuccess { _notifUnread.value = it.unreadCount }
        }
    }

    fun markAllNotifsRead() {
        _notifs.update { list -> list.map { it.copy(read = true) } }
        _notifUnread.value = 0
        viewModelScope.launch {
            runCatching { api.markAllNotificationsRead() }
        }
    }

    fun submitOpinion(promptId: String, text: String, onSuccess: () -> Unit) {
        viewModelScope.launch {
            _earn.update { it.copy(submitting = true, submitError = null) }
            try {
                val res = api.submitOpinion(SubmitOpinionRequest(promptId, text.trim(), lang = _lang.value))
                _earn.update { cur ->
                    val prev = cur.overview
                    val merged = (prev ?: OpinionsOverview()).copy(
                        prompts = res.prompts.ifEmpty { prev?.prompts.orEmpty() },
                        wallet = res.me.wallet,
                        submissions = res.me.submissions,
                        payouts = res.me.payouts,
                        stats = res.me.stats,
                        rules = res.me.rules,
                    )
                    cur.copy(overview = merged, submitting = false, loadedAt = System.currentTimeMillis())
                }
                loadNotifications()
                onSuccess()
            } catch (e: Throwable) {
                _earn.update { it.copy(submitting = false, submitError = friendlyError(e)) }
            }
        }
    }

    fun requestPayout(
        amountPoints: Int,
        method: String,
        destination: String,
        onSuccess: (String) -> Unit,
        onError: (String) -> Unit,
    ) {
        viewModelScope.launch {
            try {
                val res = api.requestPayout(PayoutRequest(amountPoints, method, destination.trim()))
                _earn.update { cur ->
                    val merged = (cur.overview ?: OpinionsOverview()).copy(
                        wallet = res.me.wallet,
                        submissions = res.me.submissions,
                        payouts = res.me.payouts,
                        stats = res.me.stats,
                        rules = res.me.rules,
                    )
                    cur.copy(overview = merged, loadedAt = System.currentTimeMillis())
                }
                loadNotifications()
                onSuccess(res.payout.destination)
            } catch (e: Throwable) {
                onError(friendlyError(e))
            }
        }
    }
}
