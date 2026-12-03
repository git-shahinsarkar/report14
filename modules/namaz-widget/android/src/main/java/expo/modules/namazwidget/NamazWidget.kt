package expo.modules.namazwidget

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.res.Configuration
import android.os.Build
import android.widget.RemoteViews
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.Locale

/**
 * নামাজের উইজেট: নোটিফিকেশন প্যানেলে পাঁচ ওয়াক্তের পাঁচটি গোল ঘর।
 * ঘরে চাপ দিলে অ্যাপ না খুলেই অবস্থা বদলায় (বাকি → জামায়াত → একাকী → কাজা; মসজিদের সময়ের বাইরে হলে
 * বাকি → একাকী → কাজা → জামায়াত, অ্যাপের মতোই)। প্রতিটি বদল একটি তালিকায় জমে; অ্যাপ খুললে সেগুলো
 * দৈনিক রিপোর্টে বসে যায়। সব তথ্য শুধু এই অ্যাপের নিজস্ব জায়গায় (SharedPreferences) থাকে।
 */
object NamazWidget {
  const val ACTION_TAP = "expo.modules.namazwidget.TAP"
  const val ACTION_REFRESH = "expo.modules.namazwidget.REFRESH"

  private const val PREFS = "namaz_widget"
  private const val CHANNEL = "namaz_widget"
  private const val NOTIFY_ID = 7301
  private const val MAX_PENDING = 400

  private val DEFAULT_NAMES = arrayOf("ফজর", "যোহর", "আসর", "মাগরিব", "এশা")
  private val DEFAULT_LABELS = arrayOf("বাকি", "জামায়াত", "একাকী", "কাজা")

  private val CIRCLES = intArrayOf(R.id.c0, R.id.c1, R.id.c2, R.id.c3, R.id.c4)
  private val LABELS = intArrayOf(R.id.l0, R.id.l1, R.id.l2, R.id.l3, R.id.l4)
  private val CELLS = intArrayOf(R.id.k0, R.id.k1, R.id.k2, R.id.k3, R.id.k4)
  private val BACKGROUNDS = intArrayOf(
    R.drawable.namaz_w_none,
    R.drawable.namaz_w_jamaat,
    R.drawable.namaz_w_alone,
    R.drawable.namaz_w_kaza,
  )

  // গোল ঘরের ভেতরের লেখা (বাকি ঘরের রং লেআউট থেকেই আসে, রাতের রূপসহ)
  private val INK = intArrayOf(0, 0xFFFFFFFF.toInt(), 0xFF0B2434.toInt(), 0xFF6B3D00.toInt())
  // নিচের অবস্থার লেখা: দিনের ও রাতের (ডার্ক) রং
  private val LABEL_DAY = intArrayOf(0, 0xFF0A6A94.toInt(), 0xFF0284C7.toInt(), 0xFFB45309.toInt())
  private val LABEL_NIGHT = intArrayOf(0, 0xFF6FD3FA.toInt(), 0xFFA5E4FB.toInt(), 0xFFF5B65C.toInt())

  private val lock = Any()

  /** অ্যাপ চালু থাকলে (JS) বদলের খবর পায় */
  @Volatile
  var listener: (() -> Unit)? = null

  private fun prefs(ctx: Context): SharedPreferences = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun today(): String {
    val c = Calendar.getInstance()
    return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH))
  }

  /** আজকের পাঁচ ওয়াক্তের অবস্থা; দিন বদলে গেলে সব বাকি */
  private fun status(p: SharedPreferences): IntArray {
    val out = IntArray(5)
    if (p.getString("date", "") != today()) return out
    val s = p.getString("status", "") ?: ""
    for (i in 0 until 5) {
      val d = if (i < s.length) s[i] - '0' else 0
      out[i] = if (d in 0..3) d else 0
    }
    return out
  }

  private fun pendingOf(p: SharedPreferences): JSONArray =
    try {
      JSONArray(p.getString("pending", "[]") ?: "[]")
    } catch (ignored: Exception) {
      JSONArray()
    }

  /** অ্যাপ থেকে: আজকের অবস্থা, নাম ও মসজিদের সময় নিয়ে উইজেট দেখায় */
  fun configure(ctx: Context, json: String): Boolean {
    synchronized(lock) {
      val o = JSONObject(json)
      val p = prefs(ctx)
      val e = p.edit()
      val date = o.optString("date", today()).take(10)
      // অ্যাপ এখনো নেয়নি এমন বদল থাকলে উইজেটের নিজের অবস্থাই নতুন — সেটিই থাকে
      val keepOwn = pendingOf(p).length() > 0 && p.getString("date", "") == date
      if (!keepOwn) {
        val st = o.optJSONArray("status")
        val sb = StringBuilder()
        for (i in 0 until 5) {
          val v = st?.optInt(i, 0) ?: 0
          sb.append(if (v in 0..3) v else 0)
        }
        e.putString("status", sb.toString())
        e.putString("date", date)
      }
      cleanList(o.optJSONArray("names"), 5)?.let { e.putString("names", it.toString()) }
      cleanList(o.optJSONArray("labels"), 4)?.let { e.putString("labels", it.toString()) }
      val ranges = JSONArray()
      val src = o.optJSONArray("ranges")
      for (i in 0 until 5) {
        val r = src?.optJSONArray(i)
        val s = r?.optInt(0, -1) ?: -1
        val en = r?.optInt(1, -1) ?: -1
        ranges.put(if (s in 0..1439 && en in 0..1439) JSONArray().put(s).put(en) else JSONObject.NULL)
      }
      e.putString("ranges", ranges.toString())
      e.putBoolean("on", true)
      e.commit()
    }
    post(ctx)
    scheduleMidnight(ctx)
    return enabled(ctx)
  }

  private fun cleanList(a: JSONArray?, size: Int): JSONArray? {
    if (a == null || a.length() != size) return null
    val out = JSONArray()
    for (i in 0 until size) {
      val t = a.optString(i, "").trim().take(14)
      if (t.isEmpty()) return null
      out.put(t)
    }
    return out
  }

  fun disable(ctx: Context) {
    synchronized(lock) {
      prefs(ctx).edit().putBoolean("on", false).commit()
    }
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    nm.cancel(NOTIFY_ID)
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    am.cancel(refreshIntent(ctx))
  }

  fun isOn(ctx: Context): Boolean = prefs(ctx).getBoolean("on", false)

  /** অ্যাপ খুললে: জমে থাকা বদলগুলো দেয় ও তালিকা খালি করে */
  fun takeChanges(ctx: Context): String {
    synchronized(lock) {
      val p = prefs(ctx)
      val s = pendingOf(p).toString()
      p.edit().putString("pending", "[]").commit()
      return s
    }
  }

  /** উইজেটে এখন যা দেখা যাচ্ছে */
  fun state(ctx: Context): String {
    val p = prefs(ctx)
    val st = status(p)
    return JSONObject().put("date", today()).put("status", JSONArray().apply { st.forEach { put(it) } }).put("on", p.getBoolean("on", false)).toString()
  }

  fun enabled(ctx: Context): Boolean {
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (!nm.areNotificationsEnabled()) return false
    if (Build.VERSION.SDK_INT >= 26) {
      val ch = nm.getNotificationChannel(CHANNEL)
      if (ch != null && ch.importance == NotificationManager.IMPORTANCE_NONE) return false
    }
    return true
  }

  /** নোটিফিকেশনের একটি ঘরে চাপ */
  fun tap(ctx: Context, i: Int) {
    if (i !in 0..4) return
    synchronized(lock) {
      val p = prefs(ctx)
      if (!p.getBoolean("on", false)) return
      val st = status(p)
      val out = outside(p, i)
      val order = if (out) intArrayOf(0, 2, 3, 1) else intArrayOf(0, 1, 2, 3)
      val at = order.indexOf(st[i]).let { if (it < 0) 0 else it }
      val next = order[(at + 1) % 4]
      st[i] = next
      val date = today()
      val pending = pendingOf(p)
      if (pending.length() < MAX_PENDING) {
        pending.put(JSONObject().put("date", date).put("i", i).put("v", next).put("outside", out))
      }
      p.edit()
        .putString("date", date)
        .putString("status", st.joinToString(""))
        .putString("pending", pending.toString())
        .commit()
    }
    post(ctx)
    try {
      listener?.invoke()
    } catch (ignored: Throwable) {
    }
  }

  /** এখন কি এই ওয়াক্তের মসজিদের জামায়াতের সময়ের বাইরে? সময় চালু না থাকলে কখনো নয় */
  private fun outside(p: SharedPreferences, i: Int): Boolean {
    val ranges = try {
      JSONArray(p.getString("ranges", "[]") ?: "[]")
    } catch (ignored: Exception) {
      return false
    }
    val r = ranges.optJSONArray(i) ?: return false
    val start = r.optInt(0, -1)
    val end = r.optInt(1, -1)
    if (start < 0 || end < 0) return false
    val c = Calendar.getInstance()
    val minute = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE)
    return if (end >= start) minute < start || minute > end else minute < start && minute > end
  }

  private fun readList(raw: String?, def: Array<String>): Array<String> {
    if (raw == null) return def
    return try {
      val a = JSONArray(raw)
      Array(def.size) { i -> a.optString(i, "").ifEmpty { def[i] } }
    } catch (ignored: Exception) {
      def
    }
  }

  private fun bn(n: Int): String = n.toString().map { "০১২৩৪৫৬৭৮৯"[it - '0'] }.joinToString("")

  private fun color(rv: RemoteViews, id: Int, day: Int, night: Int, isNight: Boolean) {
    if (Build.VERSION.SDK_INT >= 31) rv.setColorInt(id, "setTextColor", day, night)
    else rv.setTextColor(id, if (isNight) night else day)
  }

  private fun icon(ctx: Context): Int {
    val id = ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName)
    return if (id != 0) id else ctx.applicationInfo.icon
  }

  private fun tapIntent(ctx: Context, i: Int): PendingIntent {
    val intent = Intent(ctx, NamazTapReceiver::class.java).setAction(ACTION_TAP).putExtra("i", i)
    return PendingIntent.getBroadcast(ctx, 7310 + i, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  private fun refreshIntent(ctx: Context): PendingIntent {
    val intent = Intent(ctx, NamazTapReceiver::class.java).setAction(ACTION_REFRESH)
    return PendingIntent.getBroadcast(ctx, 7320, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  /** মাঝরাতের পর নতুন দিনের খালি ঘর দেখাতে (ফোন জাগলে চলে, ব্যাটারি খায় না) */
  fun scheduleMidnight(ctx: Context) {
    if (!isOn(ctx)) return
    val c = Calendar.getInstance()
    c.add(Calendar.DAY_OF_YEAR, 1)
    c.set(Calendar.HOUR_OF_DAY, 0)
    c.set(Calendar.MINUTE, 1)
    c.set(Calendar.SECOND, 0)
    c.set(Calendar.MILLISECOND, 0)
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    am.set(AlarmManager.RTC, c.timeInMillis, refreshIntent(ctx))
  }

  /** নোটিফিকেশন দেখায় বা হালনাগাদ করে */
  fun post(ctx: Context) {
    val p = prefs(ctx)
    if (!p.getBoolean("on", false)) return
    val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= 26) {
      val ch = NotificationChannel(CHANNEL, "নামাজের উইজেট", NotificationManager.IMPORTANCE_LOW)
      ch.description = "নোটিফিকেশন প্যানেল থেকেই নামাজের অবস্থা বদলান"
      ch.setShowBadge(false)
      ch.enableVibration(false)
      ch.setSound(null, null)
      nm.createNotificationChannel(ch)
    }
    val st = status(p)
    val names = readList(p.getString("names", null), DEFAULT_NAMES)
    val labels = readList(p.getString("labels", null), DEFAULT_LABELS)
    val isNight = (ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    val small = RemoteViews(ctx.packageName, R.layout.namaz_w_small)
    val big = RemoteViews(ctx.packageName, R.layout.namaz_w_big)
    for (i in 0 until 5) {
      val v = st[i]
      val tap = tapIntent(ctx, i)
      for (rv in arrayOf(small, big)) {
        rv.setTextViewText(CIRCLES[i], names[i])
        rv.setInt(CIRCLES[i], "setBackgroundResource", BACKGROUNDS[v])
        if (v != 0) rv.setTextColor(CIRCLES[i], INK[v])
        rv.setOnClickPendingIntent(CELLS[i], tap)
        rv.setContentDescription(CELLS[i], names[i] + ": " + labels[v])
      }
      big.setTextViewText(LABELS[i], labels[v])
      if (v != 0) color(big, LABELS[i], LABEL_DAY[v], LABEL_NIGHT[v], isNight)
    }

    val done = st.count { it == 1 }
    val sub = "আজকের নামাজ · জামায়াত " + bn(done) + "/৫"

    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)
    val content = launch?.let {
      it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
      PendingIntent.getActivity(ctx, 7300, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CHANNEL) else Notification.Builder(ctx)
    b.setSmallIcon(icon(ctx))
      .setContentTitle("আজকের নামাজ")
      .setContentText(sub)
      .setSubText(sub)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setColor(0xFF0A6A94.toInt())
      // লক স্ক্রিনে শুধু নাম; ভেতরের অবস্থা ফোন খোলার পর
      .setVisibility(Notification.VISIBILITY_PRIVATE)
      .setStyle(Notification.DecoratedCustomViewStyle())
      .setCustomContentView(small)
      .setCustomBigContentView(big)
    if (content != null) b.setContentIntent(content)
    if (Build.VERSION.SDK_INT < 26) lowPriority(b)

    val pub = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CHANNEL) else Notification.Builder(ctx)
    pub.setSmallIcon(icon(ctx)).setContentTitle("নামাজের উইজেট").setShowWhen(false)
    b.setPublicVersion(pub.build())

    try {
      nm.notify(NOTIFY_ID, b.build())
    } catch (ignored: SecurityException) {
      // নোটিফিকেশনের অনুমতি নেই — অ্যাপ থেকে আবার চাওয়া হবে
    }
  }

  @Suppress("DEPRECATION")
  private fun lowPriority(b: Notification.Builder) {
    b.setPriority(Notification.PRIORITY_LOW)
  }

  /** ফোন চালু বা অ্যাপ হালনাগাদের পর */
  fun restore(ctx: Context) {
    if (!isOn(ctx)) return
    post(ctx)
    scheduleMidnight(ctx)
  }
}
