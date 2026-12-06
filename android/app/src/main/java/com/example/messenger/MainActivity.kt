package com.example.messenger

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.core.content.FileProvider
import java.io.File
import android.util.LruCache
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
    val status: String, val ts: Long, val error: String,
    val mediaKey: String = "", val mediaType: String = "", val mediaName: String = "", val mediaMime: String = ""
)
data class Conv(val number: String, val body: String, val dir: String, val mediaType: String, val ts: Long, val unread: Int, val avatar: String = "")

fun parseMsg(it: JSONObject) = Msg(
    it.getInt("id"), it.getString("direction"), it.getString("number"),
    it.getString("body"), it.getString("status"), it.getLong("created_at"),
    if (it.isNull("error")) "" else it.getString("error"),
    if (it.isNull("media_key")) "" else it.getString("media_key"),
    if (it.isNull("media_type")) "" else it.getString("media_type"),
    if (it.isNull("media_name")) "" else it.getString("media_name"),
    if (it.isNull("media_mime")) "" else it.getString("media_mime")
)

// ---------- binary helpers (media) ----------
fun callBytes(base: String, key: String, path: String): ByteArray {
    val c = URL(base.trimEnd('/') + path).openConnection() as HttpURLConnection
    c.connectTimeout = 15000; c.readTimeout = 30000
    c.setRequestProperty("x-api-key", key)
    if (c.responseCode !in 200..299) throw Exception("HTTP ${c.responseCode}")
    return c.inputStream.use { it.readBytes() }
}

fun uploadBytes(base: String, key: String, name: String, mime: String, data: ByteArray): String {
    val q = "?name=" + java.net.URLEncoder.encode(name, "UTF-8") + "&mime=" + java.net.URLEncoder.encode(mime, "UTF-8")
    val c = URL(base.trimEnd('/') + "/api/media" + q).openConnection() as HttpURLConnection
    c.requestMethod = "POST"; c.connectTimeout = 15000; c.readTimeout = 60000
    c.setRequestProperty("x-api-key", key)
    c.setRequestProperty("Content-Type", "application/octet-stream")
    c.doOutput = true
    c.setFixedLengthStreamingMode(data.size)
    c.outputStream.use { it.write(data) }
    val code = c.responseCode
    val text = (if (code in 200..299) c.inputStream else c.errorStream).bufferedReader().use { it.readText() }
    if (code !in 200..299) throw Exception("HTTP $code: $text")
    return JSONObject(text).getString("key")
}

private val imageCache = object : LruCache<String, Bitmap>(24 * 1024 * 1024) {
    override fun sizeOf(key: String, value: Bitmap) = value.byteCount
}

fun decodeScaled(bytes: ByteArray, maxSide: Int = 900): Bitmap? {
    val o = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, o)
    var sample = 1
    while (o.outWidth / sample > maxSide * 2 || o.outHeight / sample > maxSide * 2) sample *= 2
    return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
}

fun openFileBytes(ctx: Context, bytes: ByteArray, name: String, mime: String) {
    val dir = File(ctx.cacheDir, "shared").apply { mkdirs() }
    val file = File(dir, name.replace(Regex("[^A-Za-z0-9._-]"), "_").ifEmpty { "file" })
    file.writeBytes(bytes)
    val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".fileprovider", file)
    val i = Intent(Intent.ACTION_VIEW).setDataAndType(uri, mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    ctx.startActivity(Intent.createChooser(i, name))
}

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
fun Bubble(m: Msg, url: String, key: String, showNumber: Boolean = false, onNumber: () -> Unit = {}) {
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
                if (showNumber) Text(
                    "+" + m.number,
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.clickable { onNumber() }
                )
                if (m.mediaKey.isNotEmpty()) MediaView(m, url, key)
                if (m.body.isNotEmpty()) Text(m.body)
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
fun MediaView(m: Msg, url: String, key: String) {
    val ctx = LocalContext.current
    val scope = rememberCoroutineScope()
    var bmp by remember(m.mediaKey) { mutableStateOf(imageCache.get(m.mediaKey)) }
    var failed by remember(m.mediaKey) { mutableStateOf(false) }
    var busy by remember(m.mediaKey) { mutableStateOf(false) }

    suspend fun fetch(): ByteArray = withContext(Dispatchers.IO) { callBytes(url, key, "/api/media/" + m.mediaKey) }
    fun open() {
        scope.launch {
            busy = true
            try {
                val bytes = fetch()
                openFileBytes(ctx, bytes, m.mediaName.ifEmpty { "file" }, m.mediaMime.ifEmpty { "*/*" })
            } catch (e: Exception) { failed = true }
            busy = false
        }
    }

    if (m.mediaType == "image" || m.mediaType == "sticker") {
        LaunchedEffect(m.mediaKey) {
            if (bmp == null) {
                try {
                    val b = withContext(Dispatchers.IO) { decodeScaled(fetch()) }
                    if (b != null) { imageCache.put(m.mediaKey, b); bmp = b } else failed = true
                } catch (e: CancellationException) { throw e } catch (e: Exception) { failed = true }
            }
        }
        val b = bmp
        if (b != null) {
            Image(
                b.asImageBitmap(), contentDescription = "Photo",
                contentScale = ContentScale.Crop,
                modifier = Modifier.padding(top = 4.dp, bottom = 4.dp).widthIn(max = 260.dp).heightIn(max = 320.dp)
                    .clip(RoundedCornerShape(12.dp)).clickable { open() }
            )
        } else {
            Text(
                if (failed) "Photo unavailable (expired?)" else "Loading photo...",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(vertical = 8.dp)
            )
        }
    } else {
        val label = when (m.mediaType) { "video" -> "Video"; "audio" -> "Audio"; else -> "File" }
        Surface(
            color = MaterialTheme.colorScheme.surfaceVariant, shape = RoundedCornerShape(12.dp),
            modifier = Modifier.padding(vertical = 4.dp).clickable(enabled = !busy) { open() }
        ) {
            Column(Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
                Text(m.mediaName.ifEmpty { label }, fontWeight = FontWeight.Medium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                Text(
                    if (failed) "$label expired or unavailable" else if (busy) "Opening..." else "$label - tap to open",
                    style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

@Composable
fun Composer(
    number: String, onNumber: (String) -> Unit, showNumber: Boolean,
    text: String, onText: (String) -> Unit,
    attachment: String, onAttach: () -> Unit, onClearAttach: () -> Unit,
    canSend: Boolean, onSend: () -> Unit
) {
    Surface(color = MaterialTheme.colorScheme.surface, tonalElevation = 3.dp) {
        Column(
            Modifier.navigationBarsPadding().imePadding().padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (showNumber) OutlinedTextField(
                number, onNumber,
                singleLine = true,
                label = { Text("To") },
                placeholder = { Text("9876543210") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth()
            )
            if (attachment.isNotEmpty()) {
                AssistChip(onClick = onClearAttach, label = { Text("$attachment  (tap to remove)", maxLines = 1, overflow = TextOverflow.Ellipsis) })
            }
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                IconButton(onClick = onAttach, modifier = Modifier.size(52.dp)) {
                    Icon(Icons.Filled.Add, contentDescription = "Attach photo or file")
                }
                OutlinedTextField(
                    text, onText,
                    placeholder = { Text(if (attachment.isNotEmpty()) "Caption (optional)" else "Message") },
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

@Composable
fun Avatar(number: String, avatarKey: String, url: String, key: String, size: androidx.compose.ui.unit.Dp = 44.dp) {
    var bmp by remember(avatarKey) { mutableStateOf(if (avatarKey.isEmpty()) null else imageCache.get("av:" + avatarKey)) }
    LaunchedEffect(avatarKey) {
        if (avatarKey.isNotEmpty() && bmp == null) {
            try {
                val b = withContext(Dispatchers.IO) { decodeScaled(callBytes(url, key, "/api/media/" + avatarKey), 160) }
                if (b != null) { imageCache.put("av:" + avatarKey, b); bmp = b }
            } catch (e: CancellationException) { throw e } catch (e: Exception) { /* keep initials */ }
        }
    }
    val b = bmp
    if (b != null) {
        Image(
            b.asImageBitmap(), contentDescription = "Profile picture",
            contentScale = ContentScale.Crop,
            modifier = Modifier.size(size).clip(CircleShape)
        )
    } else {
        Box(
            Modifier.size(size).clip(CircleShape).background(MaterialTheme.colorScheme.primaryContainer),
            contentAlignment = Alignment.Center
        ) { Text(number.takeLast(2), fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onPrimaryContainer) }
    }
}

@Composable
fun ConvRow(c: Conv, url: String, key: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable { onClick() }.padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Avatar(c.number, c.avatar, url, key)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text("+" + c.number, fontWeight = FontWeight.Bold)
            val preview = c.body.ifEmpty {
                when (c.mediaType) { "image" -> "Photo"; "video" -> "Video"; "audio" -> "Audio"; "" -> ""; else -> "File" }
            }
            Text(
                (if (c.dir == "out") "You: " else "") + preview,
                maxLines = 1, overflow = TextOverflow.Ellipsis,
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(timeFmt.format(Date(c.ts)), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (c.unread > 0) {
                Spacer(Modifier.height(4.dp))
                Box(Modifier.clip(CircleShape).background(MaterialTheme.colorScheme.primary).padding(horizontal = 7.dp, vertical = 2.dp)) {
                    Text(c.unread.toString(), color = MaterialTheme.colorScheme.onPrimary, style = MaterialTheme.typography.labelSmall)
                }
            }
        }
    }
    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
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
    var openNumber by remember { mutableStateOf<String?>(null) }   // null = chat list, else thread with this number
    var newChat by remember { mutableStateOf(false) }
    var threadAvatar by remember { mutableStateOf("") }
    var number by remember { mutableStateOf("") }
    var text by remember { mutableStateOf("") }
    var accounts by remember { mutableStateOf(listOf<Acc>()) }
    var sel by remember { mutableIntStateOf(prefs.getInt("sel", 0)) }
    var convs by remember { mutableStateOf(listOf<Conv>()) }
    var msgs by remember { mutableStateOf(listOf<Msg>()) }
    var error by remember { mutableStateOf("") }
    var tick by remember { mutableIntStateOf(0) }
    var attUri by remember { mutableStateOf<Uri?>(null) }
    var attName by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    val snack = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    val cur = accounts.find { it.id == sel }
    val inThread = openNumber != null || newChat

    LaunchedEffect(error) { if (error.isNotEmpty()) snack.showSnackbar(error) }

    BackHandler(enabled = inThread) {
        openNumber = null; newChat = false; text = ""; attUri = null; attName = ""; msgs = emptyList(); threadAvatar = ""; tick++
    }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        if (uri != null) {
            attUri = uri
            attName = ctx.contentResolver.query(uri, null, null, null, null)?.use { c ->
                val i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (c.moveToFirst() && i >= 0) c.getString(i) else null
            } ?: "file"
        }
    }

    // Sync with the Worker every 2 seconds while the app is open
    LaunchedEffect(url, key, tick, sel, openNumber) {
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
                    convs = emptyList(); msgs = emptyList()
                } else if (openNumber == null) {
                    val r = withContext(Dispatchers.IO) {
                        JSONObject(call(url, key, "GET", "/api/conversations?account=$sel")).getJSONArray("conversations")
                    }
                    convs = List(r.length()) { i ->
                        r.getJSONObject(i).let {
                            Conv(
                                it.getString("number"), it.getString("body"), it.getString("direction"),
                                if (it.isNull("media_type")) "" else it.getString("media_type"),
                                it.getLong("ts"), it.getInt("unread"),
                                if (it.isNull("avatar")) "" else it.getString("avatar")
                            )
                        }
                    }
                } else {
                    val num = openNumber!!
                    val r = withContext(Dispatchers.IO) {
                        val j = JSONObject(call(url, key, "GET", "/api/thread?account=$sel&number=$num&limit=100"))
                        call(url, key, "POST", "/api/thread/read", JSONObject().put("account", sel).put("number", num))
                        j
                    }
                    val a = r.getJSONArray("messages")
                    msgs = List(a.length()) { i -> parseMsg(a.getJSONObject(i)) }
                    threadAvatar = if (r.isNull("avatar")) "" else r.optString("avatar", "")
                }
                error = ""
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.message ?: "Sync failed"
            }
            delay(2000)
        }
    }

    fun send(target: String) {
        scope.launch {
            sending = true
            try {
                withContext(Dispatchers.IO) {
                    val body = JSONObject().put("account", sel).put("number", target).put("message", text)
                    val u = attUri
                    if (u != null) {
                        val bytes = ctx.contentResolver.openInputStream(u)!!.use { it.readBytes() }
                        if (bytes.size > 20 * 1024 * 1024) throw Exception("File too large (max 20 MB)")
                        val mime = ctx.contentResolver.getType(u) ?: "application/octet-stream"
                        val mkey = uploadBytes(url, key, attName, mime, bytes)
                        val type = when {
                            mime.startsWith("image/") -> "image"
                            mime.startsWith("video/") -> "video"
                            mime.startsWith("audio/") -> "audio"
                            else -> "document"
                        }
                        body.put("media_key", mkey).put("media_type", type).put("media_name", attName).put("media_mime", mime)
                    }
                    call(url, key, "POST", "/api/messages", body)
                }
                text = ""; attUri = null; attName = ""
                if (newChat) { openNumber = target.filter { it.isDigit() }.let { if (it.length == 10) "91$it" else it }; newChat = false }
                tick++
                launch { snack.showSnackbar("Message queued") }
            } catch (e: Exception) {
                error = e.message ?: "Could not send"
            }
            sending = false
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snack) },
        topBar = {
            TopAppBar(
                navigationIcon = {
                    if (inThread) IconButton(onClick = {
                        openNumber = null; newChat = false; text = ""; attUri = null; attName = ""; msgs = emptyList(); tick++
                    }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back to chats") }
                },
                title = {
                  Row(verticalAlignment = Alignment.CenterVertically) {
                    if (openNumber != null) {
                        Avatar(openNumber!!, threadAvatar, url, key, 36.dp)
                        Spacer(Modifier.width(10.dp))
                    }
                    Column {
                        Text(
                            when {
                                openNumber != null -> "+" + openNumber
                                newChat -> "New chat"
                                else -> "WABaileys"
                            }, fontWeight = FontWeight.Bold
                        )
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
        floatingActionButton = {
            if (!inThread && sel != 0) FloatingActionButton(onClick = { newChat = true; number = ""; msgs = emptyList() }) {
                Icon(Icons.Filled.Add, contentDescription = "New chat")
            }
        },
        bottomBar = {
            if (inThread) {
                val target = openNumber ?: number
                Composer(
                    number, { number = it }, showNumber = newChat,
                    text = text, onText = { text = it },
                    attachment = attName, onAttach = { picker.launch("*/*") },
                    onClearAttach = { attUri = null; attName = "" },
                    canSend = !sending && target.isNotBlank() && (text.isNotBlank() || attUri != null) && sel != 0,
                    onSend = { send(target) }
                )
            }
        }
    ) { pad ->
        Column(Modifier.padding(pad).fillMaxSize()) {
            // account picker: switching shows that account's own chats
            if (!inThread) Row(
                Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                accounts.forEach { a ->
                    FilterChip(
                        selected = a.id == sel,
                        onClick = {
                            if (a.id != sel) { convs = emptyList() }
                            sel = a.id; prefs.edit().putInt("sel", a.id).apply()
                        },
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
                } else if (!inThread) {
                    if (convs.isEmpty()) {
                        Text(
                            "No chats on this account yet.\nTap + to start one.",
                            modifier = Modifier.align(Alignment.Center).padding(32.dp),
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else {
                        LazyColumn(Modifier.fillMaxSize()) {
                            items(convs, key = { it.number }) { c ->
                                ConvRow(c, url, key) { openNumber = c.number; threadAvatar = c.avatar; msgs = emptyList() }
                            }
                        }
                    }
                } else if (msgs.isEmpty()) {
                    Text(
                        if (newChat) "Enter a number below and send the first message." else "No messages yet.",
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
                        items(msgs, key = { it.id }) { m -> Bubble(m, url, key) }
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
