package com.knowin.news.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

val BrandRed = Color(0xFFE03131)
val BrandRedDark = Color(0xFFC92A2A)
val BrandPink = Color(0xFFC2255C)
val BrandPurple = Color(0xFF862E9C)

private val LightColors = lightColorScheme(
    primary = BrandRed,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFFFE3E3),
    onPrimaryContainer = BrandRedDark,
    secondary = BrandPink,
    background = Color(0xFFF6F7FB),
    surface = Color(0xFFFFFFFF),
    surfaceVariant = Color(0xFFF1F3F9),
    onBackground = Color(0xFF16181D),
    onSurface = Color(0xFF16181D),
    onSurfaceVariant = Color(0xFF5A6070),
    outline = Color(0xFFE6E8F0),
    error = BrandRedDark,
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFFFF8787),
    onPrimary = Color(0xFF2B0B0B),
    primaryContainer = Color(0xFF3D1A1A),
    onPrimaryContainer = Color(0xFFFFD3D3),
    secondary = Color(0xFFFAA2C1),
    background = Color(0xFF101218),
    surface = Color(0xFF181B24),
    surfaceVariant = Color(0xFF222633),
    onBackground = Color(0xFFF2F3F7),
    onSurface = Color(0xFFF2F3F7),
    onSurfaceVariant = Color(0xFFB7BCC9),
    outline = Color(0xFF262B38),
    error = Color(0xFFFF8787),
)

private val AppTypography = Typography(
    headlineSmall = TextStyle(fontWeight = FontWeight.Bold, fontSize = 22.sp, letterSpacing = (-0.3).sp),
    titleLarge = TextStyle(fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, letterSpacing = (-0.4).sp),
    titleMedium = TextStyle(fontWeight = FontWeight.Bold, fontSize = 16.sp, letterSpacing = (-0.2).sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 17.sp),
    labelSmall = TextStyle(fontWeight = FontWeight.Bold, fontSize = 11.sp),
)

@Composable
fun BrieflyTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        typography = AppTypography,
        content = content,
    )
}
