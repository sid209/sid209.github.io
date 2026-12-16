package com.knowin.news.ui.screens

import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.border
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knowin.news.data.Article
import com.knowin.news.data.CommunityOpinion
import com.knowin.news.data.Prompt
import com.knowin.news.data.Submission
import com.knowin.news.ui.BrieflyViewModel
import com.knowin.news.ui.EmptyState
import com.knowin.news.ui.fmtInr
import com.knowin.news.ui.fmtInrFromPoints
import com.knowin.news.ui.fmtPts
import com.knowin.news.ui.openCustomTab
import com.knowin.news.ui.timeAgo
import com.knowin.news.ui.timeLeft
import com.knowin.news.ui.theme.BrandPink
import com.knowin.news.ui.theme.BrandPurple
import com.knowin.news.ui.theme.BrandRed

// ---- Earn home -------------------------------------------------------------------

@Composable
fun EarnScreen(
    vm: BrieflyViewModel,
    onOpenArticle: (Article) -> Unit,
    onWriteOpinion: (Prompt) -> Unit,
    onWithdraw: () -> Unit,
) {
    val earn by vm.earn.collectAsStateWithLifecycle()
    val wallet = earn.wallet
    val context = LocalContext.current

    LaunchedEffect(Unit) { vm.loadCommunity() }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(
                modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text("Earn", style = MaterialTheme.typography.headlineSmall)
                Text(
                    "Get paid for opinions",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }

        if (earn.error != null && wallet == null) {
            item {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    EmptyState("Couldn’t load your wallet", earn.error ?: "Network error")
                    Button(onClick = { vm.loadEarn(force = true) }) { Text("Try again") }
                }
            }
        } else {
            // Wallet hero
            item {
                Box(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(22.dp))
                        .background(Brush.linearGradient(listOf(BrandRed, BrandPink, BrandPurple)))
                        .padding(18.dp),
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text("AVAILABLE BALANCE", color = Color.White.copy(alpha = 0.85f), fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, letterSpacing = 1.2.sp)
                            Surface(shape = RoundedCornerShape(50), color = Color.White.copy(alpha = 0.22f)) {
                                Text(fmtPts(wallet?.availablePoints ?: 0), color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.ExtraBold, modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp))
                            }
                        }
                        Text(
                            fmtInrFromPoints(wallet?.availablePoints ?: 0),
                            color = Color.White,
                            fontSize = 40.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = (-1).sp,
                        )
                        Text(
                            "10 points = ₹1 · Withdraw from ${fmtInr(wallet?.minPayoutInr ?: 500.0)} · Wallet cap ${fmtInr(wallet?.maxWalletInr ?: 486.0)}",
                            color = Color.White.copy(alpha = 0.85f),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            WalletStat(fmtInrFromPoints(wallet?.pendingPoints ?: 0), "Pending review", Modifier.weight(1f))
                            WalletStat(fmtInrFromPoints(wallet?.totalEarnedPoints ?: 0), "Total earned", Modifier.weight(1f))
                            WalletStat("${earn.stats?.dailyRemaining ?: 10} left", "Today’s opinions", Modifier.weight(1f))
                        }
                        Spacer(Modifier.height(4.dp))
                        Button(
                            onClick = onWithdraw,
                            modifier = Modifier.fillMaxWidth().height(46.dp),
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = BrandRed),
                        ) {
                            Text("Withdraw money", fontWeight = FontWeight.ExtraBold)
                        }
                        Text(
                            "Demo wallet — in the live product, approved points pay out to UPI/bank via a payment provider after KYC.",
                            color = Color.White.copy(alpha = 0.8f),
                            fontSize = 10.5.sp,
                            lineHeight = 14.sp,
                        )
                    }
                }
            }

            // How it works
            item {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("How it works", style = MaterialTheme.typography.titleLarge)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        HowStep("1", "Pick a story", "Choose a paid opinion below.", Modifier.weight(1f))
                        HowStep("2", "Write your take", "15+ words, your own words.", Modifier.weight(1f))
                        HowStep("3", "Get paid", "Approved opinions credit your wallet.", Modifier.weight(1f))
                    }
                }
            }

            // Prompts
            item {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Paid opinions", style = MaterialTheme.typography.titleLarge)
                    Text(
                        if (earn.prompts.isEmpty()) "" else "${earn.prompts.size} paying now",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }

            if (earn.loading && earn.prompts.isEmpty()) {
                items(2, key = { "ep-$it" }) {
                    Box(Modifier.fillMaxWidth().height(180.dp).clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceVariant))
                }
            } else if (earn.prompts.isEmpty()) {
                item { EmptyState("No paid opinions right now", "New earning prompts appear as fresh stories publish.") }
            } else {
                items(earn.prompts, key = { it.id }) { prompt ->
                    PromptCard(
                        prompt = prompt,
                        onReadStory = {
                            val article = vm.articles.value.firstOrNull { a -> a.id == prompt.articleId }
                            if (article != null) onOpenArticle(article) else openCustomTab(context, prompt.url)
                        },
                        onWrite = { onWriteOpinion(prompt) },
                    )
                }
            }

            // History
            item {
                Text("My opinions & earnings", style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(top = 10.dp))
            }
            if (earn.submissions.isEmpty()) {
                item { EmptyState("No opinions yet", "Write your first paid opinion above — approved opinions credit your wallet.") }
            } else {
                items(earn.submissions, key = { it.id }) { sub ->
                    HistoryCard(
                        sub = sub,
                        rulesPts = earn.rules?.pointsPerRupee ?: 10,
                    )
                }
            }

            // Community: readers approve opinions with likes + replies
            item {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Community opinions", style = MaterialTheme.typography.titleLarge)
                    Text(
                        "${earn.communityRules?.likesToApprove ?: 5}👍 + ${earn.communityRules?.repliesToApprove ?: 2}💬 to approve",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
            if (earn.community.isEmpty()) {
                item { EmptyState("Nothing to vote on yet", "Reader opinions show up here for likes and replies.") }
            } else {
                items(earn.community, key = { "com-${it.id}" }) { op ->
                    CommunityCard(
                        op = op,
                        maxReply = earn.communityRules?.maxReplyChars ?: 300,
                        onLike = {
                            vm.likeOpinion(op.id) { msg ->
                                msg?.let { Toast.makeText(context, it, Toast.LENGTH_SHORT).show() }
                            }
                        },
                        onReply = { text ->
                            vm.replyOpinion(op.id, text) { msg ->
                                msg?.let { Toast.makeText(context, it, Toast.LENGTH_SHORT).show() }
                            }
                        },
                    )
                }
            }

            // Payouts
            item {
                Text("Payouts", style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(top = 10.dp))
            }
            if (earn.payouts.isEmpty()) {
                item {
                    EmptyState(
                        "No payouts yet",
                        "Withdraw once your balance reaches ${fmtInr(wallet?.minPayoutInr ?: 500.0)} (${fmtPts(wallet?.minPayoutPoints ?: 5000)}).",
                    )
                }
            } else {
                items(earn.payouts, key = { it.id }) { payout ->
                    Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(MaterialTheme.colorScheme.surface)) {
                        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                StatusPill(payout.status)
                                Text(fmtInr(payout.amountInr), fontWeight = FontWeight.ExtraBold, color = MaterialTheme.colorScheme.primary, fontSize = 14.sp)
                            }
                            Text(
                                "${if (payout.method == "upi") "UPI" else "Bank transfer"} to ${payout.destination} · ETA ${payout.eta ?: "2–3 business days"}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(timeAgo(payout.createdAt), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }

            // Leaderboard
            item {
                Text("Top earners", style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(top = 10.dp))
            }
            items(earn.leaderboard.take(7), key = { it.rank }) { entry ->
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = if (entry.isYou) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                    border = if (entry.isYou) androidx.compose.foundation.BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary) else null,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 13.dp, vertical = 10.dp),
                    ) {
                        Box(
                            Modifier.size(26.dp).clip(CircleShape)
                                .background(if (entry.rank == 1) Color(0xFFFFD43B) else MaterialTheme.colorScheme.surfaceVariant),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("${entry.rank}", fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(
                                entry.name + if (entry.isYou) " (you)" else "",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text("${entry.opinions} approved opinions", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text(fmtInr(entry.totalEarnedInr), fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp)
                            Text(fmtPts(entry.totalEarnedPoints), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
            item { Spacer(Modifier.height(10.dp)) }
        }
    }
}

@Composable
private fun WalletStat(value: String, label: String, modifier: Modifier = Modifier) {
    Surface(shape = RoundedCornerShape(12.dp), color = Color.White.copy(alpha = 0.16f), modifier = modifier) {
        Column(Modifier.padding(horizontal = 10.dp, vertical = 9.dp)) {
            Text(value, color = Color.White, fontSize = 14.5.sp, fontWeight = FontWeight.ExtraBold)
            Text(label.uppercase(), color = Color.White.copy(alpha = 0.8f), fontSize = 9.5.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.5.sp)
        }
    }
}

@Composable
private fun HowStep(num: String, title: String, body: String, modifier: Modifier = Modifier) {
    Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(MaterialTheme.colorScheme.surface), modifier = modifier) {
        Column(Modifier.padding(12.dp)) {
            Box(Modifier.size(24.dp).clip(CircleShape).background(BrandRed), contentAlignment = Alignment.Center) {
                Text(num, color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.ExtraBold)
            }
            Spacer(Modifier.height(8.dp))
            Text(title, fontWeight = FontWeight.Bold, fontSize = 12.5.sp)
            Text(body, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
fun StatusPill(status: String) {
    val (bg, fg) = when (status) {
        "approved" -> Color(0xFFD3F9D8) to Color(0xFF2B8A3E)
        "rejected" -> Color(0xFFFFE3E3) to Color(0xFFC92A2A)
        else -> Color(0xFFFFF3BF) to Color(0xFFE8590C) // pending / processing
    }
    Surface(shape = RoundedCornerShape(50), color = bg) {
        Text(
            status.uppercase(),
            color = fg,
            fontSize = 10.sp,
            fontWeight = FontWeight.ExtraBold,
            letterSpacing = 0.5.sp,
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
        )
    }
}

@Composable
private fun PromptCard(prompt: Prompt, onReadStory: () -> Unit, onWrite: () -> Unit) {
    val full = prompt.isFull || prompt.isExpired || prompt.status != "active"
    Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(9.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Surface(shape = RoundedCornerShape(50), color = BrandRed) {
                    Text(
                        "+${prompt.rewardPoints} pts · ${fmtInrFromPoints(prompt.rewardPoints)}",
                        color = Color.White,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.ExtraBold,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
                Text(
                    "${prompt.category} · ${prompt.source}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    if (prompt.isExpired) "Expired" else "Ends ${timeLeft(prompt.expiresAt)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = FontWeight.SemiBold,
                )
            }
            Text(prompt.question, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, fontSize = 14.5.sp, lineHeight = 19.sp)
            Text(prompt.title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.SemiBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(prompt.short, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                LinearProgressIndicator(
                    progress = { prompt.progressPct / 100f },
                    modifier = Modifier.fillMaxWidth().height(7.dp).clip(RoundedCornerShape(50)),
                    color = Color(0xFF37B24D),
                    trackColor = MaterialTheme.colorScheme.surfaceVariant,
                )
                Text("${prompt.spotsLeft} of ${prompt.totalSpots} spots left", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, fontWeight = FontWeight.Bold)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = onReadStory, modifier = Modifier.weight(1f).height(42.dp), shape = RoundedCornerShape(12.dp)) {
                    Text("Read story", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                }
                Button(
                    onClick = onWrite,
                    enabled = !prompt.submitted && !full,
                    modifier = Modifier.weight(1f).height(42.dp),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Text(
                        when {
                            prompt.submitted && prompt.mySubmissionStatus == "approved" -> "Paid ✓"
                            prompt.submitted -> "Submitted ✓"
                            full -> "Closed"
                            else -> "Earn ${fmtInrFromPoints(prompt.rewardPoints)}"
                        },
                        fontWeight = FontWeight.ExtraBold,
                        fontSize = 13.sp,
                    )
                }
            }
        }
    }
}

@Composable
private fun HistoryCard(sub: Submission, rulesPts: Int) {
    Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatusPill(sub.status)
                Text(
                    fmtInrFromPoints(if (sub.status == "approved") sub.rewardEarned else sub.rewardPoints, rulesPts),
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 12.5.sp,
                    modifier = Modifier.weight(1f),
                )
                Text(timeAgo(sub.createdAt), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Text(sub.articleTitle, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(sub.text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(
                "${sub.words} words · Quality ${sub.qualityScore}/100",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontWeight = FontWeight.SemiBold,
            )
            sub.reviewNote?.takeIf { it.isNotBlank() }?.let { note ->
                Text("“$note”", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, fontStyle = androidx.compose.ui.text.font.FontStyle.Italic)
            }
        }
    }
}

@Composable
private fun CommunityCard(
    op: CommunityOpinion,
    maxReply: Int,
    onLike: () -> Unit,
    onReply: (String) -> Unit,
) {
    var reply by remember(op.id) { mutableStateOf("") }
    Card(shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatusPill(op.status)
                Text(
                    op.articleTitle,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                Text(fmtInr(op.rewardInr), color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.ExtraBold, fontSize = 12.5.sp)
            }
            Text(op.text, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(
                    onClick = onLike,
                    shape = RoundedCornerShape(50),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                    modifier = Modifier.height(34.dp),
                ) { Text("👍 ${op.likes}", fontSize = 12.5.sp, fontWeight = FontWeight.Bold) }
                Text("💬 ${op.replies}", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                if (op.status == "pending") {
                    Text(
                        "${op.likesNeeded}👍 · ${op.repliesNeeded}💬 left",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
            if (op.status == "pending") {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = reply,
                        onValueChange = { reply = it.take(maxReply) },
                        modifier = Modifier.weight(1f),
                        placeholder = { Text("Reply to this opinion…", fontSize = 12.5.sp) },
                        singleLine = true,
                        shape = RoundedCornerShape(12.dp),
                    )
                    Button(
                        onClick = {
                            val t = reply.trim()
                            if (t.isNotEmpty()) { onReply(t); reply = "" }
                        },
                        enabled = reply.isNotBlank(),
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp),
                    ) { Text("Send", fontSize = 12.5.sp, fontWeight = FontWeight.Bold) }
                }
            }
            op.recentReplies.takeLast(2).forEach { r ->
                Text("↩ ${r.text}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

// ---- Opinion editor ------------------------------------------------------------------

private fun clientQuality(text: String): Triple<Int, Int, Int> {
    val clean = text.trim()
    val words = if (clean.isEmpty()) 0 else clean.split(Regex("\\s+")).size
    val sentences = clean.split(Regex("[.!?]+")).count { it.trim().length > 3 }
    val uniqueRatio = if (words == 0) 0.0 else clean.lowercase().split(Regex("[^a-z0-9]+")).filter { it.isNotEmpty() }.toSet().size.toDouble() / words.toDouble()
    val score = (minOf(words / 60f, 1f) * 50 + minOf(sentences / 4f, 1f) * 25 + uniqueRatio.toFloat() * 25).toInt()
    return Triple(words, clean.length, score.coerceIn(0, 100))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OpinionEditorScreen(
    prompt: Prompt,
    vm: BrieflyViewModel,
    onBack: () -> Unit,
) {
    val earn by vm.earn.collectAsStateWithLifecycle()
    val rules = earn.rules
    val minWords = rules?.minWords ?: 15
    val minChars = rules?.minChars ?: 80
    var text by remember { mutableStateOf("") }
    var localError by remember { mutableStateOf<String?>(null) }
    val (words, chars, quality) = clientQuality(text)
    val context = LocalContext.current

    BackHandler { onBack() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Paid opinion", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    Surface(shape = RoundedCornerShape(50), color = BrandRed) {
                        Text(
                            "+${prompt.rewardPoints} pts · ${fmtInrFromPoints(prompt.rewardPoints)}",
                            color = Color.White,
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.ExtraBold,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                },
            )
        },
    ) { padding ->
        Column(
            Modifier.fillMaxSize().padding(padding).verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(prompt.question, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold, fontSize = 14.sp)
            Text(prompt.title, style = MaterialTheme.typography.headlineSmall)
            Text(prompt.short, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(
                "${prompt.spotsLeft} spots left · Ends ${timeLeft(prompt.expiresAt)}",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                fontWeight = FontWeight.Bold,
            )

            Text("YOUR OPINION", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            OutlinedTextField(
                value = text,
                onValueChange = { text = it.take(1500); localError = null },
                modifier = Modifier.fillMaxWidth().heightIn(min = 150.dp),
                placeholder = { Text("I think this matters because…") },
                shape = RoundedCornerShape(16.dp),
            )
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text(
                    "$words / $minWords words · $chars chars",
                    style = MaterialTheme.typography.bodySmall,
                    color = if (words >= minWords && chars >= minChars) Color(0xFF2B8A3E) else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    if (words == 0) "Quality —" else "Quality $quality/100",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = FontWeight.Bold,
                )
            }
            LinearProgressIndicator(
                progress = { quality / 100f },
                modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(50)),
                color = Color(0xFF37B24D),
                trackColor = MaterialTheme.colorScheme.surfaceVariant,
            )
            Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.surfaceVariant, modifier = Modifier.fillMaxWidth()) {
                Text(
                    "Tips to get approved: write 30–80 words in your own words, mention who is affected and why, and avoid copying the story text. Duplicate or one-line opinions are rejected.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(12.dp),
                )
            }
            val shownError = localError ?: earn.submitError
            if (shownError != null) {
                Surface(shape = RoundedCornerShape(10.dp), color = MaterialTheme.colorScheme.primaryContainer, modifier = Modifier.fillMaxWidth()) {
                    Text(shownError, color = MaterialTheme.colorScheme.primary, fontSize = 12.5.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(12.dp))
                }
            }
            Button(
                onClick = {
                    if (words < minWords || chars < minChars) {
                        localError = "Please write at least $minWords words ($minChars+ characters)."
                        return@Button
                    }
                    vm.submitOpinion(prompt.id, text) {
                        Toast.makeText(context, "Opinion submitted — earn ${fmtInrFromPoints(prompt.rewardPoints)} once approved", Toast.LENGTH_SHORT).show()
                        onBack()
                    }
                },
                enabled = !earn.submitting,
                modifier = Modifier.fillMaxWidth().height(50.dp),
                shape = RoundedCornerShape(14.dp),
            ) {
                if (earn.submitting) {
                    CircularProgressIndicator(Modifier.size(18.dp), color = Color.White)
                    Spacer(Modifier.width(8.dp))
                }
                Text("Submit & earn ${fmtInrFromPoints(prompt.rewardPoints)}", fontWeight = FontWeight.ExtraBold)
            }
            Spacer(Modifier.height(12.dp))
        }
    }
}

// ---- Withdraw -------------------------------------------------------------------------

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WithdrawScreen(
    vm: BrieflyViewModel,
    onBack: () -> Unit,
) {
    val earn by vm.earn.collectAsStateWithLifecycle()
    val wallet = earn.wallet
    var amountText by remember { mutableStateOf("") }
    var method by remember { mutableStateOf("upi") }
    var destination by remember { mutableStateOf("") }
    var localError by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val amount = amountText.toIntOrNull() ?: 0

    BackHandler { onBack() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Withdraw", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                actions = {
                    Text(
                        "${fmtPts(wallet?.availablePoints ?: 0)} · ${fmtInrFromPoints(wallet?.availablePoints ?: 0)} available",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(end = 12.dp),
                    )
                },
            )
        },
    ) { padding ->
        Column(
            Modifier.fillMaxSize().padding(padding).verticalScroll(rememberScrollState())
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("AMOUNT (POINTS)", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            OutlinedTextField(
                value = amountText,
                onValueChange = { amountText = it.filter { c -> c.isDigit() }.take(8); localError = null },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text("e.g. 500") },
                shape = RoundedCornerShape(12.dp),
                singleLine = true,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = false,
                    onClick = {
                        val bal = wallet?.availablePoints ?: 0
                        amountText = (bal / 2).toString()
                    },
                    label = { Text("50%") },
                )
                FilterChip(
                    selected = false,
                    onClick = { amountText = (wallet?.availablePoints ?: 0).toString() },
                    label = { Text("Max") },
                )
                Text(
                    "≈ ${fmtInrFromPoints(amount)} · min ${fmtInrFromPoints(earn.rules?.minPayoutPoints ?: 5000)} (${fmtPts(earn.rules?.minPayoutPoints ?: 5000)})",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = FontWeight.SemiBold,
                )
            }

            Text("PAYOUT METHOD", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("upi" to "UPI", "bank" to "Bank account").forEach { (value, label) ->
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = if (method == value) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                        border = androidx.compose.foundation.BorderStroke(
                            1.5.dp,
                            if (method == value) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline,
                        ),
                        modifier = Modifier.weight(1f).clickable { method = value; localError = null },
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                            modifier = Modifier.padding(vertical = 12.dp),
                        ) {
                            RadioButton(selected = method == value, onClick = { method = value; localError = null })
                            Text(label, fontWeight = FontWeight.ExtraBold, fontSize = 13.5.sp)
                        }
                    }
                }
            }

            Text(
                if (method == "bank") "BANK ACCOUNT NUMBER" else "UPI ID",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            OutlinedTextField(
                value = destination,
                onValueChange = { destination = it; localError = null },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text(if (method == "bank") "Account number (8–18 digits)" else "yourname@okhdfcbank") },
                shape = RoundedCornerShape(12.dp),
                singleLine = true,
            )

            if (localError != null) {
                Surface(shape = RoundedCornerShape(10.dp), color = MaterialTheme.colorScheme.primaryContainer, modifier = Modifier.fillMaxWidth()) {
                    Text(localError!!, color = MaterialTheme.colorScheme.primary, fontSize = 12.5.sp, fontWeight = FontWeight.Bold, modifier = Modifier.padding(12.dp))
                }
            }

            Button(
                onClick = {
                    localError = null
                    busy = true
                    vm.requestPayout(amount, method, destination,
                        onSuccess = { masked ->
                            busy = false
                            Toast.makeText(context, "Payout requested — ${fmtInrFromPoints(amount)} to $masked", Toast.LENGTH_LONG).show()
                            onBack()
                        },
                        onError = { msg ->
                            busy = false
                            localError = msg
                        },
                    )
                },
                enabled = !busy,
                modifier = Modifier.fillMaxWidth().height(50.dp),
                shape = RoundedCornerShape(14.dp),
            ) {
                if (busy) {
                    CircularProgressIndicator(Modifier.size(18.dp), color = Color.White)
                    Spacer(Modifier.width(8.dp))
                }
                Text("Request payout", fontWeight = FontWeight.ExtraBold)
            }
            Text(
                "Demo payout: this creates a “processing” request in the app. Production payouts would be sent via Razorpay Payouts/UPI after KYC verification.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(12.dp))
        }
    }
}
