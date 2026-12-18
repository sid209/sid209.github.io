package com.knowin.news.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil.compose.AsyncImage
import com.knowin.news.data.Article
import com.knowin.news.data.Prompt
import com.knowin.news.ui.ArticleCard
import com.knowin.news.ui.BrieflyViewModel
import com.knowin.news.ui.CATEGORIES
import com.knowin.news.ui.CategoryChipsRow
import com.knowin.news.ui.EmptyState
import com.knowin.news.ui.HeroPlaceholder
import com.knowin.news.ui.LANGUAGES
import com.knowin.news.ui.UpdatedNote
import com.knowin.news.ui.categoryMeta
import com.knowin.news.ui.forYouLabel
import com.knowin.news.ui.langNativeName
import com.knowin.news.ui.topStoriesLabel
import com.knowin.news.ui.fmtInrFromPoints
import com.knowin.news.ui.fmtPts
import com.knowin.news.ui.openCustomTab
import com.knowin.news.ui.timeAgo
import com.knowin.news.ui.theme.BrandPink
import com.knowin.news.ui.theme.BrandRed
import com.knowin.news.data.ApiFactory
import com.knowin.news.data.Comment
import com.knowin.news.data.CommentRequest
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

// ---- Home ------------------------------------------------------------------------

@Composable
private fun LanguageButton(label: String, selected: Boolean, onClick: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(50),
        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant,
        border = if (selected) null else androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = Modifier.clickable { onClick() },
    ) {
        Text(
            label,
            color = if (selected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 12.5.sp,
            fontWeight = FontWeight.ExtraBold,
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    vm: BrieflyViewModel,
    onOpenArticle: (Article) -> Unit,
    onOpenLocal: () -> Unit = {},
) {
    val articles by vm.articles.collectAsStateWithLifecycle()
    val category by vm.category.collectAsStateWithLifecycle()
    val generatedAt by vm.generatedAt.collectAsStateWithLifecycle()
    val loading by vm.feedLoading.collectAsStateWithLifecycle()
    val error by vm.feedError.collectAsStateWithLifecycle()
    val readIds by vm.readIds.collectAsStateWithLifecycle()
    val query by vm.searchQuery.collectAsStateWithLifecycle()
    val searchResults by vm.searchResults.collectAsStateWithLifecycle()
    val searchLoading by vm.searchLoading.collectAsStateWithLifecycle()
    val searchError by vm.searchError.collectAsStateWithLifecycle()
    val lang by vm.lang.collectAsStateWithLifecycle()
    val hasMore by vm.feedHasMore.collectAsStateWithLifecycle()
    val loadingMore by vm.feedLoadingMore.collectAsStateWithLifecycle()
    val interests by vm.interests.collectAsStateWithLifecycle()

    val searching = query.trim().isNotEmpty()

    LaunchedEffect(query) {
        if (query.trim().isEmpty()) return@LaunchedEffect
        delay(300)
        vm.runSearch(query)
    }

    val filtered = remember(articles, category) {
        if (category == "all") articles else articles.filter { it.category.equals(category, ignoreCase = true) }
    }
    val counts = remember(articles) { articles.groupingBy { it.category.lowercase() }.eachCount() }
    val title = when {
        searching -> if (lang == "hi") "“${query.trim()}” के परिणाम" else "Results for “${query.trim()}”"
        category == "all" && interests.isNotEmpty() -> forYouLabel(lang)
        category == "all" -> topStoriesLabel(lang)
        else -> categoryMeta(category, lang).name
    }

    PullToRefreshBox(
        isRefreshing = loading && articles.isNotEmpty(),
        onRefresh = { vm.refreshAll() },
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Language chooser (English, हिंदी, ગુજરાતી, ಕನ್ನಡ, தமிழ், తెలుగు,
            // বাংলা, ଓଡ଼ିଆ, मराठी)
            item {
                var langMenuOpen by remember { mutableStateOf(false) }
                Box(modifier = Modifier.padding(top = 6.dp)) {
                    LanguageButton("🌐 ${langNativeName(lang)} ▾", selected = true) { langMenuOpen = true }
                    DropdownMenu(
                        expanded = langMenuOpen,
                        onDismissRequest = { langMenuOpen = false },
                    ) {
                        LANGUAGES.forEach { option ->
                            DropdownMenuItem(
                                text = {
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        Text(
                                            option.native,
                                            fontWeight = if (option.code == lang) FontWeight.ExtraBold else FontWeight.Medium,
                                        )
                                        Spacer(Modifier.width(8.dp))
                                        Text(
                                            option.english,
                                            fontSize = 11.sp,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                },
                                onClick = {
                                    langMenuOpen = false
                                    vm.setLanguage(option.code)
                                },
                            )
                        }
                    }
                }
            }
            // Search bar sits on top of the feed (above Top stories).
            item {
                val searchColors = OutlinedTextFieldDefaults.colors(
                    focusedTextColor = MaterialTheme.colorScheme.onSurface,
                    unfocusedTextColor = MaterialTheme.colorScheme.onSurface,
                    focusedContainerColor = MaterialTheme.colorScheme.surface,
                    unfocusedContainerColor = MaterialTheme.colorScheme.surface,
                    cursorColor = BrandRed,
                    focusedBorderColor = BrandRed,
                    unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                    focusedPlaceholderColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    unfocusedPlaceholderColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    focusedLeadingIconColor = BrandRed,
                    unfocusedLeadingIconColor = BrandRed,
                    focusedTrailingIconColor = BrandRed,
                    unfocusedTrailingIconColor = BrandRed,
                )
                OutlinedTextField(
                    value = query,
                    onValueChange = { vm.onSearchQueryChange(it) },
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                    placeholder = {
                        Text(
                            "Search headlines, topics…",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                        )
                    },
                    leadingIcon = {
                        Icon(Icons.Filled.Search, contentDescription = "Search", tint = BrandRed)
                    },
                    trailingIcon = {
                        if (query.isNotEmpty()) {
                            IconButton(onClick = { vm.onSearchQueryChange("") }) {
                                Icon(Icons.Filled.Close, contentDescription = "Clear search", tint = BrandRed)
                            }
                        }
                    },
                    singleLine = true,
                    shape = RoundedCornerShape(28.dp),
                    colors = searchColors,
                    textStyle = MaterialTheme.typography.bodyMedium,
                )
            }

            if (!searching) {
                item {
                    CategoryChipsRow(
                        counts = counts,
                        selected = category,
                        onSelect = { id -> if (id == "local") onOpenLocal() else vm.setCategory(id) },
                        lang = lang,
                    )
                }
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        title,
                        style = MaterialTheme.typography.headlineSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    if (searching) {
                        Text(
                            when {
                                searchLoading -> "Searching…"
                                searchResults.isEmpty() -> ""
                                else -> "${searchResults.size} ${if (searchResults.size == 1) "result" else "results"}"
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontWeight = FontWeight.SemiBold,
                        )
                    } else {
                        UpdatedNote(generatedAt)
                    }
                }
            }

            if (searching) {
                when {
                    searchLoading && searchResults.isEmpty() -> {
                        items(3, key = { "s-skel-$it" }) {
                            Box(
                                Modifier.fillMaxWidth().height(210.dp)
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant)
                            )
                        }
                    }
                    searchError != null -> {
                        item { EmptyState("Search failed", searchError ?: "Unavailable right now.") }
                    }
                    searchResults.isEmpty() -> {
                        item { EmptyState("No results", "No stories match “${query.trim()}”. Try another keyword.") }
                    }
                    else -> {
                        items(searchResults, key = { it.id }) { article ->
                            ArticleCard(
                                article = article,
                                isRead = article.id in readIds,
                                categoryLabel = categoryMeta(article.category, lang).name,
                                onClick = { onOpenArticle(article) },
                            )
                        }
                        item { Spacer(Modifier.height(8.dp)) }
                    }
                }
            } else {
                when {
                    loading && articles.isEmpty() -> {
                        items(3, key = { "skel-$it" }) {
                            Box(
                                Modifier.fillMaxWidth().height(210.dp)
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(MaterialTheme.colorScheme.surfaceVariant)
                            )
                        }
                    }
                    error != null && articles.isEmpty() -> {
                        item {
                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                EmptyState("Couldn’t load news", error ?: "Network error")
                                Button(onClick = { vm.loadFeed(force = true) }) { Text("Try again") }
                            }
                        }
                    }
                    filtered.isEmpty() -> {
                        item { EmptyState("No stories yet", "No articles for this category yet. Sources publish throughout the day.") }
                    }
                    else -> {
                        items(filtered, key = { it.id }) { article ->
                            ArticleCard(
                                article = article,
                                isRead = article.id in readIds,
                                categoryLabel = categoryMeta(article.category, lang).name,
                                onClick = { onOpenArticle(article) },
                            )
                        }
                        if (hasMore) {
                            item(key = "load-more") {
                                LaunchedEffect(loadingMore) {
                                    if (!loadingMore) vm.loadMoreFeed()
                                }
                                Box(
                                    Modifier.fillMaxWidth().padding(vertical = 18.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    CircularProgressIndicator(
                                        modifier = Modifier.size(22.dp),
                                        strokeWidth = 2.5.dp,
                                    )
                                }
                            }
                        } else {
                            item { Spacer(Modifier.height(8.dp)) }
                        }
                    }
                }
            }
        }
    }
}

// ---- Categories --------------------------------------------------------------------

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun CategoriesScreen(
    counts: Map<String, Int>,
    onPick: (String) -> Unit,
    lang: String = "en",
    interests: Set<String> = emptySet(),
    onToggleInterest: (String) -> Unit = {},
) {
    val gridIds = listOf("india", "local", "politics", "world", "business", "technology", "entertainment", "sports", "viral")
    Column(Modifier.fillMaxSize().padding(horizontal = 14.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(if (lang == "hi") "श्रेणियाँ" else "Categories", style = MaterialTheme.typography.headlineSmall)
            Text(
                "${counts.values.sum()} stories",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontWeight = FontWeight.SemiBold,
            )
        }
        LazyVerticalGrid(
            columns = GridCells.Fixed(2),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            contentPadding = PaddingValues(bottom = 16.dp),
        ) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        if (lang == "hi") "आपकी रुचियाँ" else "Your interests",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    Text(
                        if (lang == "hi") "चुनी हुई श्रेणियों की खबरें फ़ीड में ऊपर दिखेंगी।"
                        else "Stories from your picks appear first in the feed.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        gridIds.filter { it != "local" }.forEach { id ->
                            val meta = categoryMeta(id, lang)
                            FilterChip(
                                selected = id in interests,
                                onClick = { onToggleInterest(id) },
                                label = { Text("${meta.emoji} ${meta.name}") },
                            )
                        }
                    }
                }
            }
            items(gridIds, key = { it }) { id ->
                val meta = categoryMeta(id, lang)
                val count = counts[id] ?: 0
                Card(
                    modifier = Modifier.clickable { onPick(id) },
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
                ) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Surface(shape = RoundedCornerShape(13.dp), color = meta.color.copy(alpha = 0.14f)) {
                            Text(meta.emoji, fontSize = 21.sp, modifier = Modifier.padding(10.dp))
                        }
                        Text(meta.name, style = MaterialTheme.typography.titleMedium)
                        Text(
                            if (id == "local") "Near you" else "$count ${if (count == 1) "story" else "stories"}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
    }
}


// ---- Saved ---------------------------------------------------------------------------

@Composable
fun SavedScreen(
    vm: BrieflyViewModel,
    onOpenArticle: (Article) -> Unit,
) {
    val articles by vm.articles.collectAsStateWithLifecycle()
    val savedIds by vm.savedIds.collectAsStateWithLifecycle()
    val savedCache by vm.savedCache.collectAsStateWithLifecycle()
    val readIds by vm.readIds.collectAsStateWithLifecycle()
    val lang by vm.lang.collectAsStateWithLifecycle()
    val byId = remember(articles, savedCache) { (articles + savedCache.values).associateBy { it.id } }
    val saved = savedIds.mapNotNull { byId[it] }

    // Saved stories that fell out of the loaded feed are fetched by id once.
    LaunchedEffect(savedIds) { vm.resolveSavedArticles() }

    Column(Modifier.fillMaxSize().padding(horizontal = 14.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text("Saved", style = MaterialTheme.typography.headlineSmall)
            if (saved.isNotEmpty()) {
                Text(
                    "${saved.size} ${if (saved.size == 1) "story" else "stories"}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
        if (saved.isEmpty()) {
            EmptyState("Nothing saved yet", "Tap the bookmark on any story to keep it here for later.")
        } else {
            LazyColumn(
                verticalArrangement = Arrangement.spacedBy(12.dp),
                contentPadding = PaddingValues(bottom = 16.dp),
            ) {
                items(saved, key = { it.id }) { article ->
                    Box {
                        ArticleCard(
                            article,
                            isRead = article.id in readIds,
                            categoryLabel = categoryMeta(article.category, lang).name,
                            onClick = { onOpenArticle(article) },
                        )
                        Surface(
                            shape = CircleShape,
                            color = Color(0xBF141418),
                            modifier = Modifier.align(Alignment.TopStart).padding(10.dp),
                        ) {
                            IconButton(onClick = { vm.toggleSaved(article.id) }, modifier = Modifier.size(34.dp)) {
                                Icon(Icons.Filled.Close, contentDescription = "Remove saved story", tint = Color.White, modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

// ---- Article detail ---------------------------------------------------------------------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ArticleDetailScreen(
    article: Article,
    isSaved: Boolean,
    earnPrompt: Prompt?,
    categoryLabel: String = article.category.uppercase(),
    onBack: () -> Unit,
    onToggleSave: () -> Unit,
    onEngage: (String) -> Unit = {},
    onLike: () -> Unit = {},
    onDislike: () -> Unit = {},
    onEarn: (Prompt) -> Unit,
) {
    val context = LocalContext.current
    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        article.source.uppercase(),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    IconButton(onClick = onToggleSave) {
                        Icon(
                            if (isSaved) Icons.Filled.Bookmark else Icons.Filled.BookmarkBorder,
                            contentDescription = if (isSaved) "Saved" else "Save article",
                            tint = if (isSaved) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                },
            )
        },
    ) { padding ->
        // Swiping works only here, in the opened story: right = like, left =
        // dislike. The swipe state is keyed to the story so that when the next
        // story opens, it starts fresh (no stuck swipe / hints).
        key(article.id) {
            val dismissState = rememberSwipeToDismissBoxState(
                positionalThreshold = { distance -> distance * 0.3f },
            )
            LaunchedEffect(dismissState.currentValue) {
                when (dismissState.currentValue) {
                    SwipeToDismissBoxValue.StartToEnd -> onLike()
                    SwipeToDismissBoxValue.EndToStart -> onDislike()
                    else -> {}
                }
            }
            SwipeToDismissBox(
                state = dismissState,
                modifier = Modifier.fillMaxSize().padding(padding),
                enableDismissFromStartToEnd = true,
                enableDismissFromEndToStart = true,
                backgroundContent = {
                    // Swipe backdrop: a blurred copy of the story's image with a
                    // soft glow (green for like, red for dislike) instead of a
                    // black void flashing in between stories.
                    val glow = when (dismissState.dismissDirection) {
                        SwipeToDismissBoxValue.StartToEnd -> Color(0xFF2FBF71)
                        SwipeToDismissBoxValue.EndToStart -> Color(0xFFE5484D)
                        else -> MaterialTheme.colorScheme.primary
                    }
                    Box(Modifier.fillMaxSize()) {
                        if (!article.image.isNullOrBlank()) {
                            AsyncImage(
                                model = article.image,
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize().blur(28.dp),
                            )
                        } else {
                            HeroPlaceholder(article.source, Modifier.fillMaxSize().blur(24.dp))
                        }
                        Box(
                            Modifier.fillMaxSize().background(
                                Brush.verticalGradient(
                                    0f to glow.copy(alpha = 0.45f),
                                    0.55f to Color.Transparent,
                                    1f to Color.Black.copy(alpha = 0.55f),
                                ),
                            ),
                        )
                        Row(
                            Modifier.fillMaxSize().padding(horizontal = 26.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("❤️", fontSize = 30.sp)
                            Text("👎", fontSize = 30.sp)
                        }
                    }
                },
            ) {
        LazyColumn(
            // Opaque background so the swipe hints (❤️/👎) behind the page
            // stay hidden until you actually drag.
            modifier = Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background),
            contentPadding = PaddingValues(bottom = 28.dp),
        ) {
            item {
                if (!article.image.isNullOrBlank()) {
                    AsyncImage(
                        model = article.image,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f),
                    )
                } else {
                    HeroPlaceholder(article.source, Modifier.fillMaxWidth().aspectRatio(16f / 9f))
                }
            }
            item {
                Column(Modifier.padding(horizontal = 18.dp, vertical = 16.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Surface(shape = RoundedCornerShape(50), color = MaterialTheme.colorScheme.primaryContainer) {
                            Text(
                                categoryLabel,
                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.ExtraBold,
                                letterSpacing = 0.6.sp,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                        Text(
                            timeAgo(article.date),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            "· ${article.words} words",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    Spacer(Modifier.height(12.dp))
                    Text(article.title, style = MaterialTheme.typography.headlineSmall)
                    Spacer(Modifier.height(12.dp))
                    Text(
                        article.short,
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            if (earnPrompt != null) {
                item {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = BrandRed,
                        modifier = Modifier.padding(horizontal = 18.dp).fillMaxWidth()
                            .clickable { onEarn(earnPrompt) },
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.padding(horizontal = 15.dp, vertical = 13.dp),
                        ) {
                            Icon(Icons.Filled.AccountBalanceWallet, contentDescription = null, tint = Color.White)
                            Spacer(Modifier.width(10.dp))
                            Column {
                                Text(
                                    "Get paid ${fmtInrFromPoints(earnPrompt.rewardPoints)} for your opinion",
                                    color = Color.White,
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 13.5.sp,
                                )
                                Text(
                                    "${earnPrompt.spotsLeft} spots left · ${fmtPts(earnPrompt.rewardPoints)}",
                                    color = Color.White.copy(alpha = 0.85f),
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                    Spacer(Modifier.height(14.dp))
                }
            }
            item {
                Row(
                    modifier = Modifier.padding(horizontal = 18.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Button(
                        onClick = {
                            onEngage("read")
                            openCustomTab(context, article.url)
                        },
                        modifier = Modifier.weight(1f).height(48.dp),
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Text("Read original")
                        Spacer(Modifier.width(6.dp))
                        Icon(Icons.AutoMirrored.Filled.OpenInNew, contentDescription = null, modifier = Modifier.size(16.dp))
                    }
                    TextButton(
                        onClick = onToggleSave,
                        modifier = Modifier.height(48.dp),
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Icon(
                            if (isSaved) Icons.Filled.Bookmark else Icons.Filled.BookmarkBorder,
                            contentDescription = null,
                            tint = if (isSaved) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(if (isSaved) "Saved" else "Save")
                    }
                }
            }
            item {
                CommentsSection(articleId = article.id)
            }
        }
            }
        }
    }
}

@Composable
private fun CommentsSection(articleId: String) {
    val scope = rememberCoroutineScope()
    var comments by remember(articleId) { mutableStateOf<List<Comment>>(emptyList()) }
    var text by remember(articleId) { mutableStateOf("") }
    var posting by remember(articleId) { mutableStateOf(false) }
    var error by remember(articleId) { mutableStateOf<String?>(null) }

    suspend fun reload() {
        runCatching { ApiFactory.api.comments(articleId) }
            .onSuccess { comments = it.comments }
    }
    LaunchedEffect(articleId) { reload() }

    Column(
        Modifier.padding(horizontal = 18.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("Your opinion", style = MaterialTheme.typography.titleMedium)
        OutlinedTextField(
            value = text,
            onValueChange = { text = it.take(500) },
            modifier = Modifier.fillMaxWidth(),
            placeholder = { Text("Share your opinion on this story…") },
            minLines = 3,
            shape = RoundedCornerShape(16.dp),
        )
        error?.let {
            Text(it, color = MaterialTheme.colorScheme.error, fontSize = 12.sp)
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            Button(
                enabled = text.isNotBlank() && !posting,
                onClick = {
                    scope.launch {
                        posting = true
                        error = null
                        try {
                            ApiFactory.api.postComment(CommentRequest(articleId, text.trim()))
                            text = ""
                            reload()
                        } catch (e: Throwable) {
                            error = e.message ?: "Could not post your opinion"
                        } finally {
                            posting = false
                        }
                    }
                },
                shape = RoundedCornerShape(14.dp),
            ) {
                Text(if (posting) "Posting…" else "Post")
            }
        }
        comments.forEach { c ->
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.surfaceVariant,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(10.dp)) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(c.name.ifBlank { "Reader" }, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
                        Text(timeAgo(c.createdAt), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Text(c.text, fontSize = 13.sp)
                }
            }
        }
    }
}
