package com.example.messenger

import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class Acc(val id: Int, val name: String, val state: String)
data class Msg(
    val id: Int, val dir: String, val number: String, val body: String,
    val status: String, val ts: Long, val error: String
)

fun call(base: String, key: String, method: String, path: String, body: JSONObject? = null): String {
    val c = URL(base.trimEnd('/') + path).openConnection() as HttpURLConnection
    c.requestMethod = method
    c.connectTimeout = 10000
    c.readTimeout = 10000
    c.setRequestProperty("x-api-key", key)
    if (body != null) {
        c.doOutput = true
        c.setRequestProperty("Content-Type", "application/json")
        c.outputStream.use { it.write(body.toString().toByteArray()) }
    }
    val code = c.responseCode
    val text = (if (code in 200..299) c.inputStream else c.errorStream).bufferedReader().use { it.readText() }
    if (code !in 200..299) throw Exception("HTTP $code: $text")
    return text
}

// ---------- theme ----------
private val LightColors = lightColorScheme(
    primary = Color(0xFF0F7B63), onPrimary = Color.White,
    primaryContainer = Color(0xFFD6F0E3), onPrimaryContainer = Color(0xFF0A3D31),
    background = Color(0xFFF3F5F2), onBackground = Color(0xFF16231D),
    surface = Color.White, onSurface = Color(0xFF16231D),
    surfaceVariant = Color(0xFFE7EDE9), onSurfaceVariant = Color(0xFF5E6F66),
    outlineVariant = Color(0xFFDDE4DF), error = Color(0xFFC13F34)
)
private val DarkColors = darkColorScheme(
    primary = Color(0xFF3CC4A0), onPrimary = Color(0xFF06231B),
    primaryContainer = Color(0xFF17402F), onPrimaryContainer = Color(0xFFD6F0E3),
    background = Color(0xFF0E1512), onBackground = Color(0xFFE7EEE9),
    surface = Color(0xFF141D19), onSurface = Color(0xFFE7EEE9),
    surfaceVariant = Color(0xFF1C2822), onSurfaceVariant = Color(0xFF93A59B),
    outlineVariant = Color(0xFF24332C), error = Color(0xFFEE7A70)
)

@Composable
fun AppTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (isSystemInDarkTheme()) DarkColors else LightColors,
        content = content
    )
}

@Composable
fun stateColor(state: String): Color {
    val dark = isSystemInDarkTheme()
    return when (state) {
        "online" -> if (dark) Color(0xFF4CCB84) else Color(0xFF1B9B54)
        "qr" -> if (dark) Color(0xFFE0A93A) else Color(0xFFB97A06)
        else -> MaterialTheme.colorScheme.error
    }
}

@Composable
fun StatusDot(state: String, size: Dp = 10.dp) {
    Box(Modifier.size(size).clip(CircleShape).background(stateColor(state)))
}

private val timeFmt = SimpleDateFormat("HH:mm", Locale.getDefault())

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { AppTheme { MessengerScreen() } }
    }
}

// ---------- pieces ----------
@Composable
fun Notice(text: String) {
    Surface(
        color = MaterialTheme.colorScheme.surfaceVariant,
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp).fillMaxWidth()
    ) {
        Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.Warning, contentDescription = null, modifier = Modifier.size(18.dp), tint = stateColor("qr"))
            Spacer(Modifier.width(10.dp))
            Text(text, style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
fun Bubble(m: Msg, onNumber: () -> Unit) {
    val out = m.dir == "out"
    val shape = RoundedCornerShape(
        topStart = 18.dp, topEnd = 18.dp,
        bottomEnd = if (out) 6.dp else 18.dp,
        bottomStart = if (out) 18.dp else 6.dp
    )
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (out) Arrangement.End else Arrangement.Start) {
        Surface(
            color = if (out) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
            shape = shape,
            border = if (out) null else BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
            modifier = Modifier.widthIn(max = 300.dp)
        ) {
            Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                Text(
                    "+" + m.number,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.clickable { onNumber() }
                )
                Text(m.body)
                Row(Modifier.align(Alignment.End), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        timeFmt.format(Date(m.ts)),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    if (out) {
                        Spacer(Modifier.width(4.dp))
                        when (m.status) {
                            "sent" -> Icon(Icons.Filled.Check, contentDescription = "Sent", modifier = Modifier.size(13.dp),
                                tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            "failed" -> Icon(Icons.Filled.Warning, contentDescription = "Not sent", modifier = Modifier.size(13.dp),
                                tint = MaterialTheme.colorScheme.error)
                            else -> Text("Sending", style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
                if (out && m.status == "failed") {
                    Text(
                        "Not sent: " + m.error.ifEmpty { "unknown error" },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            }
        }
    }
}

@Composable
fun Composer(
    number: String, onNumber: (String) -> Unit,
    text: String, onText: (String) -> Unit,
    canSend: Boolean, onSend: () -> Unit
) {
    Surface(color = MaterialTheme.colorScheme.surface, tonalElevation = 3.dp) {
        Column(
            Modifier.navigationBarsPadding().imePadding().padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            OutlinedTextField(
                number, onNumber,
                singleLine = true,
                label = { Text("To") },
                placeholder = { Text("9876543210") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    text, onText,
                    placeholder = { Text("Message") },
                    maxLines = 4,
                    shape = RoundedCornerShape(24.dp),
                    modifier = Modifier.weight(1f)
                )
                FilledIconButton(onClick = onSend, enabled = canSend, modifier = Modifier.size(52.dp)) {
                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send message")
                }
            }
        }
    }
}

// ---------- screen ----------
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MessengerScreen() {
    val ctx = LocalContext.current
    val prefs = remember { ctx.getSharedPreferences("cfg", Context.MODE_PRIVATE) }
    var url by remember { mutableStateOf(prefs.getString("url", "") ?: "") }
    var key by remember { mutableStateOf(prefs.getString("key", "") ?: "") }
    var showCfg by remember { mutableStateOf(url.isEmpty()) }
    var number by remember { mutableStateOf("") }
    var text by remember { mutableStateOf("") }
    var accounts by remember { mutableStateOf(listOf<Acc>()) }
    var sel by remember { mutableIntStateOf(prefs.getInt("sel", 0)) }
    var msgs by remember { mutableStateOf(listOf<Msg>()) }
    var error by remember { mutableStateOf("") }
    var tick by remember { mutableIntStateOf(0) }
    val snack = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val cur = accounts.find { it.id == sel }

    LaunchedEffect(error) { if (error.isNotEmpty()) snack.showSnackbar(error) }

    // Sync with the Worker every 4 seconds while the app is open
    LaunchedEffect(url, key, tick, sel) {
        if (url.isBlank() || key.isBlank()) return@LaunchedEffect
        while (true) {
            try {
                val ra = withContext(Dispatchers.IO) {
                    JSONObject(call(url, key, "GET", "/api/accounts")).getJSONArray("accounts")
                }
                accounts = List(ra.length()) { i ->
                    ra.getJSONObject(i).let { Acc(it.getInt("id"), it.getString("name"), it.getString("state")) }
                }
                if (accounts.none { it.id == sel }) {
                    sel = accounts.firstOrNull()?.id ?: 0 // restarts this effect
                    msgs = emptyList()
                } else {
                    val r = withContext(Dispatchers.IO) {
                        JSONObject(call(url, key, "GET", "/api/messages?account=$sel&limit=100"))
                    }
                    val a = r.getJSONArray("messages")
                    msgs = List(a.length()) { i ->
                        a.getJSONObject(i).let {
                            Msg(
                                it.getInt("id"), it.getString("direction"), it.getString("number"),
                                it.getString("body"), it.getString("status"), it.getLong("created_at"),
                                if (it.isNull("error")) "" else it.getString("error")
                            )
                        }
                    }
                }
                error = ""
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.message ?: "Sync failed"
            }
            delay(4000)
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snack) },
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("WABaileys", fontWeight = FontWeight.Bold)
                        if (cur != null) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                StatusDot(cur.state, 8.dp)
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    when (cur.state) {
                                        "online" -> "${cur.name} is online"
                                        "qr" -> "${cur.name} needs linking"
                                        else -> "${cur.name} is offline"
                                    },
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                },
                actions = {
                    IconButton(onClick = { showCfg = true }) {
                        Icon(Icons.Filled.Settings, contentDescription = "Connection settings")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(containerColor = MaterialTheme.colorScheme.background)
            )
        },
        bottomBar = {
            Composer(
                number, { number = it },
                text, { text = it },
                canSend = number.isNotBlank() && text.isNotBlank() && sel != 0,
                onSend = {
                    scope.launch {
                        try {
                            withContext(Dispatchers.IO) {
                                call(url, key, "POST", "/api/messages",
                                    JSONObject().put("account", sel).put("number", number).put("message", text))
                            }
                            text = ""
                            tick++ // refresh right away
                            launch { snack.showSnackbar("Message queued") }
                        } catch (e: Exception) {
                            error = e.message ?: "Could not send"
                        }
                    }
                }
            )
        }
    ) { pad ->
        Column(Modifier.padding(pad).fillMaxSize()) {
            // account picker: WABaileys 1, 2, 3, 4 ...
            Row(
                Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                accounts.forEach { a ->
                    FilterChip(
                        selected = a.id == sel,
                        onClick = { sel = a.id; prefs.edit().putInt("sel", a.id).apply() },
                        label = { Text(a.name) },
                        leadingIcon = { StatusDot(a.state, 8.dp) },
                        shape = RoundedCornerShape(50),
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primaryContainer
                        )
                    )
                }
            }

            when (cur?.state) {
                "qr" -> Notice("Scan the QR code in the web panel to link this account.")
                "offline" -> Notice("This account is offline. Messages wait in the queue until the relay is running.")
            }

            Box(Modifier.weight(1f).fillMaxWidth()) {
                if (cur == null) {
                    Text(
                        "No accounts yet.\nAdd one in the web panel, then scan its QR code.",
                        modifier = Modifier.align(Alignment.Center).padding(32.dp),
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                } else if (msgs.isEmpty()) {
                    Text(
                        "No messages yet.\nMessages you send or receive on this account appear here.",
                        modifier = Modifier.align(Alignment.Center).padding(32.dp),
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                } else {
                    // newest message at the bottom
                    LazyColumn(
                        Modifier.fillMaxSize(),
                        reverseLayout = true,
                        contentPadding = PaddingValues(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        items(msgs, key = { it.id }) { m -> Bubble(m) { number = m.number } }
                    }
                }
            }
        }
    }

    if (showCfg) {
        AlertDialog(
            onDismissRequest = { if (url.isNotBlank()) showCfg = false },
            title = { Text("Connection") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(url, { url = it }, label = { Text("Worker URL") },
                        placeholder = { Text("https://...") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(key, { key = it }, label = { Text("App key") },
                        singleLine = true, modifier = Modifier.fillMaxWidth())
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    url = url.trim(); key = key.trim()
                    prefs.edit().putString("url", url).putString("key", key).apply()
                    showCfg = false
                }) { Text("Save") }
            }
        )
    }
}
