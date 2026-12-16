package com.knowin.news.ui.screens

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Looper
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.knowin.news.data.Article
import com.knowin.news.ui.ArticleCard
import com.knowin.news.ui.BrieflyViewModel
import com.knowin.news.ui.EmptyState
import com.knowin.news.ui.categoryMeta

private fun hasLocationPermission(context: Context): Boolean =
    ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) ==
        PackageManager.PERMISSION_GRANTED

/** Last known device location, or one fresh fix from the first enabled provider. */
private fun requestDeviceLocation(context: Context, onResult: (Double, Double) -> Unit) {
    val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return
    val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
    val last = providers
        .mapNotNull { p -> runCatching { lm.getLastKnownLocation(p) }.getOrNull() }
        .maxByOrNull { it.time }
    if (last != null) {
        onResult(last.latitude, last.longitude)
        return
    }
    val provider = providers.firstOrNull { runCatching { lm.isProviderEnabled(it) }.getOrDefault(false) } ?: return
    val listener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            runCatching { lm.removeUpdates(this) }
            onResult(location.latitude, location.longitude)
        }

        @Deprecated("Deprecated in Java")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}

        override fun onProviderEnabled(provider: String) {}
        override fun onProviderDisabled(provider: String) {}
    }
    runCatching { lm.requestLocationUpdates(provider, 0L, 0f, listener, Looper.getMainLooper()) }
}

@Composable
private fun PickerPill(label: String, enabled: Boolean = true, onClick: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(50),
        color = MaterialTheme.colorScheme.surfaceVariant,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
        modifier = if (enabled) Modifier.clickable { onClick() } else Modifier,
    ) {
        Row(
            Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                label,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Icon(Icons.Filled.KeyboardArrowDown, contentDescription = null, modifier = Modifier.size(16.dp))
        }
    }
}

@Composable
fun LocalScreen(vm: BrieflyViewModel, onOpenArticle: (Article) -> Unit) {
    val local by vm.local.collectAsStateWithLifecycle()
    val readIds by vm.readIds.collectAsStateWithLifecycle()
    val lang by vm.lang.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var stateMenu by remember { mutableStateOf(false) }
    var cityMenu by remember { mutableStateOf(false) }

    fun locate() {
        if (hasLocationPermission(context)) {
            requestDeviceLocation(context) { lat, lon -> vm.useMyLocation(lat, lon) }
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) locate()
        else vm.setLocalStatus("Location permission denied - pick a state and city manually")
    }

    LaunchedEffect(Unit) { vm.loadRegions() }

    val cities = local.regions.firstOrNull { it.name == local.selectedState }?.cities.orEmpty()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Row(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Local news", style = MaterialTheme.typography.headlineSmall)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Box {
                        PickerPill(local.selectedState ?: "State") { stateMenu = true }
                        DropdownMenu(expanded = stateMenu, onDismissRequest = { stateMenu = false }) {
                            local.regions.forEach { region ->
                                DropdownMenuItem(
                                    text = { Text(region.name) },
                                    onClick = { stateMenu = false; vm.setLocalState(region.name) },
                                )
                            }
                        }
                    }
                    Box {
                        PickerPill(local.selectedCity ?: "City", enabled = cities.isNotEmpty()) { cityMenu = true }
                        DropdownMenu(expanded = cityMenu, onDismissRequest = { cityMenu = false }) {
                            cities.forEach { city ->
                                DropdownMenuItem(
                                    text = { Text(city) },
                                    onClick = { cityMenu = false; vm.setLocalCity(city) },
                                )
                            }
                        }
                    }
                }
            }
        }
        item {
            Surface(
                shape = RoundedCornerShape(50),
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.clickable {
                    if (hasLocationPermission(context)) locate()
                    else permissionLauncher.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
                },
            ) {
                Row(
                    Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(Icons.Filled.LocationOn, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                    Text("Use my location", color = Color.White, fontWeight = FontWeight.ExtraBold, fontSize = 12.5.sp)
                }
            }
        }
        local.status?.let { status ->
            item {
                Text(
                    status,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        when {
            local.selectedState == null -> item {
                EmptyState(
                    "Local news",
                    "Pick your state and city, or use your location, to see news near you.",
                )
            }
            local.loading -> item {
                Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            }
            else -> {
                item {
                    Text(
                        "${local.selectedCity ?: local.selectedState} news",
                        style = MaterialTheme.typography.titleMedium,
                    )
                }
                if (local.cityArticles.isEmpty()) {
                    item {
                        Text(
                            "No city stories right now.",
                            fontSize = 12.5.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                items(local.cityArticles, key = { "city-${it.id}" }) { article ->
                    ArticleCard(
                        article = article,
                        isRead = article.id in readIds,
                        categoryLabel = categoryMeta(article.category, lang).name,
                        onClick = { onOpenArticle(article) },
                    )
                }
                item {
                    Text("Across ${local.selectedState}", style = MaterialTheme.typography.titleMedium)
                }
                items(local.stateArticles, key = { "state-${it.id}" }) { article ->
                    ArticleCard(
                        article = article,
                        isRead = article.id in readIds,
                        categoryLabel = categoryMeta(article.category, lang).name,
                        onClick = { onOpenArticle(article) },
                    )
                }
            }
        }
        item { Spacer(Modifier.height(8.dp)) }
    }
}
