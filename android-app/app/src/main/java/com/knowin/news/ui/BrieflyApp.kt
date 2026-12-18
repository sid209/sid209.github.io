package com.knowin.news.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Category
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knowin.news.R
import com.knowin.news.data.Article
import com.knowin.news.data.Prompt
import com.knowin.news.ui.screens.ArticleDetailScreen
import com.knowin.news.ui.screens.CategoriesScreen
import com.knowin.news.ui.screens.EarnScreen
import com.knowin.news.ui.screens.HomeScreen
import com.knowin.news.ui.screens.LocalScreen
import com.knowin.news.ui.screens.NotificationsScreen
import com.knowin.news.ui.screens.OpinionEditorScreen
import com.knowin.news.ui.theme.BrandRed
import com.knowin.news.ui.screens.SavedScreen
import com.knowin.news.ui.screens.WithdrawScreen

enum class Tab(val label: String) {
    Home("Home"),
    Local("Local"),
    Categories("Categories"),
    Earn("Earn"),
    Saved("Saved"),
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BriefSaveApp(vm: BrieflyViewModel) {
    val articles by vm.articles.collectAsStateWithLifecycle()
    val savedIds by vm.savedIds.collectAsStateWithLifecycle()
    val earn by vm.earn.collectAsStateWithLifecycle()
    val notifUnread by vm.notifUnread.collectAsStateWithLifecycle()
    val lang by vm.lang.collectAsStateWithLifecycle()
    val interests by vm.interests.collectAsStateWithLifecycle()
    val darkPref by vm.darkTheme.collectAsStateWithLifecycle()
    val isDark = darkPref ?: isSystemInDarkTheme()

    var tab by remember { mutableStateOf(Tab.Home) }
    var detail by remember { mutableStateOf<Article?>(null) }
    var editorPrompt by remember { mutableStateOf<Prompt?>(null) }
    var showWithdraw by remember { mutableStateOf(false) }
    var showNotifs by remember { mutableStateOf(false) }

    fun openArticle(article: Article) {
        vm.onArticleOpened(article)
        detail = article
    }

    // Full-screen overlays (detail / editor / withdraw) take over the UI.
    val currentDetail = detail
    if (currentDetail != null) {
        BackHandler { detail = null }
        // Re-resolve against latest data so read/saved state stays fresh.
        val fresh = articles.firstOrNull { it.id == currentDetail.id } ?: currentDetail
        ArticleDetailScreen(
            article = fresh,
            isSaved = fresh.id in savedIds,
            earnPrompt = if (FeatureFlags.EARNING) vm.promptForArticle(fresh.id) else null,
            categoryLabel = categoryMeta(fresh.category, lang).name.uppercase(),
            onBack = { detail = null },
            onToggleSave = { vm.toggleSaved(fresh.id, fresh) },
            onEngage = { type -> vm.trackEvent(fresh.id, type) },
            onLike = {
                // Swipe right: like it, then bring the next story.
                val next = vm.nextArticleAfter(fresh.id)
                vm.likeArticle(fresh)
                if (next != null) openArticle(next) else detail = null
            },
            onDislike = {
                // Swipe left: hide it, then bring the next story.
                val next = vm.nextArticleAfter(fresh.id)
                vm.dislikeArticle(fresh.id)
                if (next != null) openArticle(next) else detail = null
            },
            onEarn = { prompt ->
                detail = null
                editorPrompt = prompt
            },
        )
        return
    }

    val currentEditor = editorPrompt
    if (currentEditor != null) {
        // Refresh prompt data (spots/submitted) if possible.
        val freshPrompt = earn.prompts.firstOrNull { it.id == currentEditor.id } ?: currentEditor
        OpinionEditorScreen(
            prompt = freshPrompt,
            vm = vm,
            onBack = { editorPrompt = null },
        )
        return
    }

    if (showWithdraw) {
        WithdrawScreen(vm = vm, onBack = { showWithdraw = false })
        return
    }

    if (showNotifs) {
        NotificationsScreen(
            vm = vm,
            onBack = { showNotifs = false },
            onOpenArticle = { article ->
                showNotifs = false
                openArticle(article)
            },
            onOpenEarn = {
                showNotifs = false
                tab = Tab.Earn
            },
        )
        return
    }

    LaunchedEffect(tab) {
        if (tab == Tab.Earn) vm.loadEarn(force = false)
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            Modifier.size(34.dp).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.primary),
                            contentAlignment = Alignment.Center,
                        ) {
                            Image(
                                painter = painterResource(R.drawable.logo),
                                contentDescription = "Knowin logo",
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                        Spacer(Modifier.width(10.dp))
                        Column {
                            Text("Knowin", style = MaterialTheme.typography.titleLarge, lineHeight = 20.sp)
                            Text(
                                "KNOW IN 30 SEC",
                                fontSize = 9.5.sp,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = 1.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                },
                actions = {
                    IconButton(onClick = {
                        showNotifs = true
                        vm.loadNotifications()
                    }) {
                        BadgedBox(badge = {
                            if (notifUnread > 0) {
                                Surface(
                                    shape = CircleShape,
                                    color = BrandRed,
                                    modifier = Modifier.size(20.dp),
                                ) {
                                    Text(
                                        text = if (notifUnread > 9) "9+" else "$notifUnread",
                                        color = Color.White,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.align(Alignment.Center),
                                    )
                                }
                            }
                        }) {
                            Icon(Icons.Filled.Notifications, contentDescription = "Notifications")
                        }
                    }
                    if (FeatureFlags.EARNING) {
                        Surface(
                            shape = RoundedCornerShape(50),
                            color = MaterialTheme.colorScheme.primaryContainer,
                            modifier = Modifier.clickable { tab = Tab.Earn },
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                                modifier = Modifier.padding(horizontal = 11.dp, vertical = 7.dp),
                            ) {
                                Icon(
                                    Icons.Filled.AccountBalanceWallet,
                                    contentDescription = "Your wallet",
                                    tint = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.size(15.dp),
                                )
                                Text(
                                    fmtInrFromPoints(earn.wallet?.availablePoints ?: 0),
                                    color = MaterialTheme.colorScheme.primary,
                                    fontSize = 12.5.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                )
                            }
                        }
                    }
                    IconButton(onClick = { vm.refreshAll() }) {
                        Icon(Icons.Filled.Refresh, contentDescription = "Refresh news")
                    }
                    IconButton(onClick = { vm.toggleDark(isDark) }) {
                        Icon(
                            if (isDark) Icons.Filled.LightMode else Icons.Filled.DarkMode,
                            contentDescription = "Toggle dark mode",
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                ),
            )
        },
        bottomBar = {
            NavigationBar {
                val isHi = lang == "hi"
                NavItem(tab, Tab.Home, if (isHi) "होम" else "Home", Icons.Filled.Home, badge = null) { tab = Tab.Home }
                NavItem(tab, Tab.Categories, if (isHi) "श्रेणियाँ" else "Categories", Icons.Filled.Category, badge = null) { tab = Tab.Categories }
                if (FeatureFlags.EARNING) {
                    NavItem(
                        tab, Tab.Earn, if (isHi) "कमाएं" else "Earn", Icons.Filled.AccountBalanceWallet,
                        badge = earn.stats?.pendingCount?.takeIf { it > 0 },
                    ) { tab = Tab.Earn }
                }
                NavItem(
                    tab, Tab.Saved, if (isHi) "सहेजी गई" else "Saved", Icons.Filled.Bookmark,
                    badge = savedIds.size.takeIf { it > 0 },
                ) { tab = Tab.Saved }
            }
        },
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            when (tab) {
                Tab.Home -> HomeScreen(
                    vm = vm,
                    onOpenArticle = { openArticle(it) },
                    onOpenLocal = { tab = Tab.Local },
                )
                Tab.Local -> LocalScreen(vm = vm, onOpenArticle = { openArticle(it) })
                Tab.Categories -> CategoriesScreen(
                    counts = countsFor(articles),
                    lang = lang,
                    interests = interests,
                    onToggleInterest = { vm.toggleInterest(it) },
                    onPick = { id ->
                        if (id == "local") {
                            tab = Tab.Local
                        } else {
                            vm.setCategory(id)
                            tab = Tab.Home
                        }
                    },
                )
                Tab.Earn -> EarnScreen(
                    vm = vm,
                    onOpenArticle = { openArticle(it) },
                    onWriteOpinion = { prompt -> editorPrompt = prompt },
                    onWithdraw = { showWithdraw = true },
                )
                Tab.Saved -> SavedScreen(vm = vm, onOpenArticle = { openArticle(it) })
            }
        }
    }
}

private fun countsFor(articles: List<Article>): Map<String, Int> =
    articles.groupingBy { it.category.lowercase() }.eachCount()

@Composable
private fun androidx.compose.foundation.layout.RowScope.NavItem(
    current: Tab,
    target: Tab,
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    badge: Int?,
    onClick: () -> Unit,
) {
    NavigationBarItem(
        selected = current == target,
        onClick = onClick,
        icon = {
            BadgedBox(badge = {
                if (badge != null) {
                    Badge { Text(if (badge > 9) "9+" else "$badge") }
                }
            }) {
                Icon(icon, contentDescription = label)
            }
        },
        label = { Text(label) },
    )
}
