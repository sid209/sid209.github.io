package com.knowin.news.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knowin.news.data.Article
import com.knowin.news.ui.BrieflyViewModel
import com.knowin.news.ui.EmptyState
import com.knowin.news.ui.openCustomTab
import com.knowin.news.ui.timeAgo

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationsScreen(
    vm: BrieflyViewModel,
    onBack: () -> Unit,
    onOpenArticle: (Article) -> Unit,
    onOpenEarn: () -> Unit,
) {
    val notifs by vm.notifs.collectAsStateWithLifecycle()
    val context = LocalContext.current

    BackHandler { onBack() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        "Notifications",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                    )
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    TextButton(onClick = { vm.markAllNotifsRead() }) {
                        Text("Mark all read", fontWeight = FontWeight.ExtraBold, fontSize = 12.5.sp)
                    }
                },
            )
        },
    ) { padding ->
        if (notifs.isEmpty()) {
            Column(Modifier.fillMaxSize().padding(padding)) {
                LockNewsRow(vm)
                Box(Modifier.fillMaxSize()) {
                    EmptyState(
                        "No notifications yet",
                        "Breaking news digests and earning updates will appear here. Push is on — you will also get system notifications in the background.",
                    )
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize().padding(padding),
                contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                item { LockNewsRow(vm) }
                items(notifs, key = { it.id }) { notif ->
                    val glyph = when (notif.type) {
                        "earning" -> "💰"
                        "payout" -> "🏦"
                        else -> "📰"
                    }
                    val iconBg = when (notif.type) {
                        "earning" -> Color(0xFFEBFBEE)
                        "payout" -> Color(0xFFF3F0FF)
                        else -> Color(0xFFE7F5FF)
                    }
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = if (notif.read) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.primaryContainer,
                        border = if (notif.read) {
                            androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                        } else {
                            null
                        },
                        modifier = Modifier.fillMaxWidth().clickable {
                            vm.markNotifRead(notif.id)
                            when {
                                notif.type == "earning" || notif.type == "payout" -> onOpenEarn()
                                !notif.articleId.isNullOrBlank() -> {
                                    val article = vm.articles.value.firstOrNull { it.id == notif.articleId }
                                    if (article != null) onOpenArticle(article)
                                    else notif.url?.let { openCustomTab(context, it) }
                                }
                                !notif.url.isNullOrBlank() -> openCustomTab(context, notif.url)
                            }
                        },
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            verticalAlignment = Alignment.Top,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Surface(shape = RoundedCornerShape(12.dp), color = iconBg) {
                                Text(glyph, fontSize = 18.sp, modifier = Modifier.padding(9.dp))
                            }
                            Column(
                                Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    notif.title,
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 13.5.sp,
                                    lineHeight = 18.sp,
                                )
                                if (notif.body.isNotBlank()) {
                                    Text(
                                        notif.body,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Text(
                                    timeAgo(notif.createdAt),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            if (!notif.read) {
                                Box(
                                    Modifier.size(9.dp).clip(CircleShape)
                                        .background(MaterialTheme.colorScheme.primary)
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

/** On/off switch for the silent headline card on the lock screen. */
@Composable
private fun LockNewsRow(vm: BrieflyViewModel) {
    val on by vm.lockNews.collectAsStateWithLifecycle()
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surfaceVariant,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("📰", fontSize = 18.sp)
            Column(Modifier.weight(1f)) {
                Text("News on lock screen", fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp)
                Text(
                    "Latest headline on your lock screen",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Switch(checked = on, onCheckedChange = { vm.toggleLockNews(it) })
        }
    }
}
