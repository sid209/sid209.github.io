package com.knowin.news.ui

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Newspaper
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.knowin.news.data.Article
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.time.Instant
import java.util.Locale

// ---- formatting ---------------------------------------------------------------

fun timeAgo(iso: String?): String {
    if (iso.isNullOrBlank()) return ""
    val instant = runCatching { Instant.parse(iso) }.getOrNull() ?: return ""
    val diffMs = System.currentTimeMillis() - instant.toEpochMilli()
    val mins = diffMs / 60_000
    return when {
        mins < 1 -> "just now"
        mins < 60 -> "${mins}m ago"
        mins < 60 * 24 -> "${mins / 60}h ago"
        else -> "${mins / (60 * 24)}d ago"
    }
}

fun timeLeft(iso: String?): String {
    if (iso.isNullOrBlank()) return ""
    val instant = runCatching { Instant.parse(iso) }.getOrNull() ?: return ""
    val diffMs = instant.toEpochMilli() - System.currentTimeMillis()
    if (diffMs <= 0) return "expired"
    val mins = diffMs / 60_000
    return when {
        mins < 60 -> "${mins}m left"
        mins < 60 * 24 -> "${mins / 60}h left"
        else -> "${mins / (60 * 24)}d left"
    }
}

/** 10 points = ₹1, Indian digit grouping. */
fun fmtInrFromPoints(points: Int, pointsPerRupee: Int = 10): String =
    fmtInr(points.toDouble() / pointsPerRupee.coerceAtLeast(1))

fun fmtInr(inr: Double): String {
    val symbols = DecimalFormatSymbols(Locale("en", "IN"))
    val fmt = DecimalFormat("#,##0.00", symbols)
    return "₹" + fmt.format(inr)
}

fun fmtPts(points: Int): String = "${DecimalFormat("#,##0").format(points)} pts"

fun openCustomTab(context: Context, url: String) {
    val uri = Uri.parse(url)
    try {
        CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(context, uri)
    } catch (_: Throwable) {
        runCatching {
            context.startActivity(Intent(Intent.ACTION_VIEW, uri).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            })
        }
    }
}

// ---- category meta --------------------------------------------------------------

data class CategoryMeta(
    val id: String,
    val name: String,
    val color: Color,
    val emoji: String,
    val hindiName: String = name,
)

val CATEGORY_METAS: Map<String, CategoryMeta> = listOf(
    CategoryMeta("local", "Local", Color(0xFFE8590C), "📍", "स्थानीय"),
    CategoryMeta("india", "India", Color(0xFFF08C00), "🇮🇳", "भारत"),
    CategoryMeta("politics", "Politics", Color(0xFF5C7CFA), "🏛️", "राजनीति"),
    CategoryMeta("world", "World", Color(0xFF12B886), "🌍", "विश्व"),
    CategoryMeta("business", "Business", Color(0xFF2F9E44), "📈", "कारोबार"),
    CategoryMeta("technology", "Technology", Color(0xFF7048E8), "🤖", "तकनीक"),
    CategoryMeta("entertainment", "Entertainment", Color(0xFFE64980), "🎬", "मनोरंजन"),
    CategoryMeta("sports", "Sports", Color(0xFF0B7285), "⚽", "खेल"),
    CategoryMeta("viral", "Viral", Color(0xFFF76707), "🔥", "वायरल"),
    CategoryMeta("all", "All", Color(0xFFE03131), "⚡", "सभी"),
).associateBy { it.id }

// ---- supported languages ---------------------------------------------------------

data class LangOption(val code: String, val native: String, val english: String)

val LANGUAGES = listOf(
    LangOption("en", "English", "English"),
    LangOption("hi", "हिंदी", "Hindi"),
    LangOption("gu", "ગુજરાતી", "Gujarati"),
    LangOption("kn", "ಕನ್ನಡ", "Kannada"),
    LangOption("ta", "தமிழ்", "Tamil"),
    LangOption("te", "తెలుగు", "Telugu"),
    LangOption("bn", "বাংলা", "Bengali"),
    LangOption("or", "ଓଡ଼ିଆ", "Odia"),
    LangOption("mr", "मराठी", "Marathi"),
)

fun isSupportedLang(code: String): Boolean = LANGUAGES.any { it.code == code }

fun langNativeName(code: String): String =
    LANGUAGES.firstOrNull { it.code == code }?.native ?: "English"

fun topStoriesLabel(lang: String): String = when (lang) {
    "hi" -> "प्रमुख खबरें"
    "gu" -> "મુખ્ય સમાચાર"
    "kn" -> "ಮುಖ್ಯ ಸುದ್ದಿ"
    "ta" -> "முக்கிய செய்திகள்"
    "te" -> "ప్రధాన వార్తలు"
    "bn" -> "প্রধান খবর"
    "or" -> "ପ୍ରମୁଖ ଖବର"
    "mr" -> "प्रमुख बातम्या"
    else -> "Top stories"
}

/** Feed title when the reader has interests: their picks are ranked first. */
fun forYouLabel(lang: String): String = when (lang) {
    "hi" -> "आपके लिए"
    "gu" -> "તમારા માટે"
    "kn" -> "ನಿಮಗಾಗಿ"
    "ta" -> "உங்களுக்காக"
    "te" -> "మీ కోసం"
    "bn" -> "আপনার জন্য"
    "or" -> "ଆପଣଙ୍କ ପାଇଁ"
    "mr" -> "तुमच्यासाठी"
    else -> "For you"
}

fun categoryMeta(idOrName: String, lang: String = "en"): CategoryMeta {
    val base = CATEGORY_METAS[idOrName.lowercase()]
        ?: CategoryMeta(idOrName.lowercase(), idOrName, Color(0xFF12B886), "🌍")
    return if (lang == "hi") base.copy(name = base.hindiName) else base
}

// ---- chips ----------------------------------------------------------------------

@Composable
fun CategoryChipsRow(
    counts: Map<String, Int>,
    selected: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
    lang: String = "en",
) {
    val total = counts.values.sum()
    LazyRow(
        modifier = modifier,
        contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        items(CATEGORIES, key = { it }) { id ->
            val isActive = id == selected
            val meta = categoryMeta(id, lang)
            val count = if (id == "all") total else counts[id] ?: 0
            val bg = if (isActive) MaterialTheme.colorScheme.onBackground else MaterialTheme.colorScheme.surface
            val fg = if (isActive) MaterialTheme.colorScheme.background else MaterialTheme.colorScheme.onSurfaceVariant
            Surface(
                shape = RoundedCornerShape(50),
                color = bg,
                border = if (isActive) null else androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
                modifier = Modifier.clickable { onSelect(id) },
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.padding(horizontal = 13.dp, vertical = 8.dp),
                ) {
                    if (id == "local") {
                        // Local opens the regional screen; no feed count to show.
                        Text("${meta.emoji} ${meta.name}", color = fg, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                    } else {
                        Text(meta.name, color = fg, fontSize = 12.5.sp, fontWeight = FontWeight.Bold)
                        Surface(shape = RoundedCornerShape(50), color = if (isActive) fg.copy(alpha = 0.22f) else MaterialTheme.colorScheme.surfaceVariant) {
                            Text(
                                "$count",
                                color = fg,
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.ExtraBold,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}

// ---- article card -----------------------------------------------------------------

@Composable
fun ArticleCard(
    article: Article,
    isRead: Boolean,
    modifier: Modifier = Modifier,
    categoryLabel: String? = null,
    onClick: () -> Unit,
) {
    Card(
        modifier = modifier
            .fillMaxWidth()
            .clickable { onClick() },
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Column {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 9f)
                    .background(MaterialTheme.colorScheme.surfaceVariant),
            ) {
                if (!article.image.isNullOrBlank()) {
                    AsyncImage(
                        model = article.image,
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    Column(
                        modifier = Modifier.fillMaxSize(),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surface) {
                            Icon(
                                Icons.Filled.Newspaper,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(12.dp).size(28.dp),
                            )
                        }
                        Spacer(Modifier.height(8.dp))
                        Text(
                            article.source.substringBefore(" — ").uppercase(Locale.US),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = Color(0xD9141418),
                    modifier = Modifier.align(Alignment.BottomStart).padding(10.dp),
                ) {
                    Text(
                        (categoryLabel ?: article.category).uppercase(Locale.US),
                        color = Color.White,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 0.8.sp,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }

                if (!isRead) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(12.dp)
                            .size(11.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.primary)
                            .border(2.dp, MaterialTheme.colorScheme.surface, CircleShape),
                    )
                }
            }

            Column(
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        article.source.uppercase(Locale.US),
                        color = MaterialTheme.colorScheme.primary,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.ExtraBold,
                        letterSpacing = 0.5.sp,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        timeAgo(article.date),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                Text(
                    article.title,
                    style = MaterialTheme.typography.titleMedium,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    color = if (isRead) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    article.short,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Surface(shape = RoundedCornerShape(6.dp), color = MaterialTheme.colorScheme.surfaceVariant) {
                        Text(
                            "${article.words} WORDS",
                            fontSize = 10.sp,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 0.7.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                    Text(
                        "Read original →",
                        color = MaterialTheme.colorScheme.primary,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.ExtraBold,
                    )
                }
            }
        }
    }
}

// ---- shared bits -------------------------------------------------------------------

@Composable
fun HeroPlaceholder(source: String, modifier: Modifier = Modifier) {
    Box(
        modifier = modifier.background(
            Brush.linearGradient(
                listOf(MaterialTheme.colorScheme.surfaceVariant, MaterialTheme.colorScheme.surface)
            )
        ),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Icon(Icons.Filled.Newspaper, contentDescription = null, modifier = Modifier.size(34.dp))
            Spacer(Modifier.height(6.dp))
            Text(source.substringBefore(" — ").uppercase(Locale.US), style = MaterialTheme.typography.labelSmall)
        }
    }
}

@Composable
fun UpdatedNote(generatedAt: String?, modifier: Modifier = Modifier) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = modifier) {
        Box(Modifier.size(8.dp).clip(CircleShape).background(Color(0xFF2F9E44)))
        Spacer(Modifier.width(6.dp))
        Text(
            "Updated ${timeAgo(generatedAt)}",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
fun EmptyState(title: String, subtitle: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier.fillMaxWidth().padding(vertical = 40.dp, horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Surface(shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceVariant) {
            Icon(
                Icons.Filled.Newspaper,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(14.dp).size(28.dp),
            )
        }
        Spacer(Modifier.height(12.dp))
        Text(title, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(4.dp))
        Text(
            subtitle,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 8.dp),
        )
    }
}
