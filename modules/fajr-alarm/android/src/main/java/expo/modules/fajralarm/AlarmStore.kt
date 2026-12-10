package expo.modules.fajralarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import java.util.Calendar

/**
 * অ্যালার্মের তালিকা ফোনে রাখা ও AlarmManager-এ বসানো।
 * JS থেকে পুরো তালিকা আসে (setAlarms); প্রতিটির পরের সময় হিসাব করে setAlarmClock দিয়ে বসানো হয়,
 * বাজার পর আবার পরের দিনের জন্য বসে। ফোন চালু হলে AlarmBootReceiver আবার বসায়।
 */
data class Alarm(
  val id: String,
  /** দিনের মিনিট (০–১৪৩৯) */
  val at: Int,
  /** সপ্তাহের দিন: বিট ০ = রবিবার … ৬ = শনিবার; ০ = প্রতিদিন */
  val days: Int,
  val title: String,
  val body: String,
  /** রিংটোন: content:// বা file:// ঠিকানা; ফাঁকা = ফোনের অ্যালার্ম টোন */
  val tone: String,
  val vibrate: Boolean,
  /** কতক্ষণ বাজবে (সেকেন্ড) */
  val ringSec: Int,
  /** স্নুজ (মিনিট); ০ = স্নুজ নেই */
  val snoozeMin: Int,
  /** fajr বা jamaat */
  val kind: String,
)

object AlarmStore {
  private const val PREFS = "fajr_alarm"
  private const val KEY = "alarms"
  private const val IDS = "scheduled_ids"
  const val ACTION_FIRE = "expo.modules.fajralarm.FIRE"
  const val EXTRA_ID = "id"
  const val SNOOZE_SUFFIX = "#snooze"

  fun parse(json: String): List<Alarm> {
    val out = ArrayList<Alarm>()
    val arr = try { JSONArray(json) } catch (e: Exception) { JSONArray() }
    for (i in 0 until minOf(arr.length(), 40)) {
      val o = arr.optJSONObject(i) ?: continue
      val id = o.optString("id").take(60)
      val at = o.optInt("at", -1)
      if (id.isEmpty() || at !in 0..1439) continue
      out.add(
        Alarm(
          id = id,
          at = at,
          days = o.optInt("days", 0) and 0x7f,
          title = o.optString("title").take(80),
          body = o.optString("body").take(200),
          tone = o.optString("tone").take(600),
          vibrate = o.optBoolean("vibrate", true),
          ringSec = o.optInt("ringSec", 300).coerceIn(10, 900),
          snoozeMin = o.optInt("snoozeMin", 5).coerceIn(0, 30),
          kind = o.optString("kind", "fajr").take(20),
        )
      )
    }
    return out
  }

  private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  fun save(ctx: Context, json: String) {
    prefs(ctx).edit().putString(KEY, json).apply()
  }

  fun load(ctx: Context): List<Alarm> = parse(prefs(ctx).getString(KEY, "[]") ?: "[]")

  fun find(ctx: Context, id: String): Alarm? = load(ctx).firstOrNull { it.id == id.removeSuffix(SNOOZE_SUFFIX) }

  /** এখনকার পরের বাজার সময় (মিলিসেকেন্ড) */
  fun nextTime(a: Alarm, now: Long = System.currentTimeMillis()): Long {
    val c = Calendar.getInstance()
    c.timeInMillis = now
    c.set(Calendar.SECOND, 0)
    c.set(Calendar.MILLISECOND, 0)
    c.set(Calendar.HOUR_OF_DAY, a.at / 60)
    c.set(Calendar.MINUTE, a.at % 60)
    for (i in 0..7) {
      val dow = c.get(Calendar.DAY_OF_WEEK) - 1 // ০ = রবিবার
      val allowed = a.days == 0 || (a.days shr dow) and 1 == 1
      if (allowed && c.timeInMillis > now + 1000) return c.timeInMillis
      c.add(Calendar.DAY_OF_YEAR, 1)
    }
    return c.timeInMillis
  }

  private fun code(id: String) = id.hashCode() and 0x7fffffff

  private fun fireIntent(ctx: Context, id: String, flags: Int): PendingIntent? {
    val i = Intent(ctx, AlarmReceiver::class.java).setAction(ACTION_FIRE).putExtra(EXTRA_ID, id)
    i.setPackage(ctx.packageName)
    return PendingIntent.getBroadcast(ctx, code(id), i, flags or PendingIntent.FLAG_IMMUTABLE)
  }

  fun launchIntent(ctx: Context, code: Int): PendingIntent? {
    val launch = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName) ?: return null
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(ctx, code, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  fun canExact(ctx: Context): Boolean {
    if (Build.VERSION.SDK_INT < 31) return true
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    return am.canScheduleExactAlarms()
  }

  private fun set(ctx: Context, id: String, triggerAt: Long) {
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    val op = fireIntent(ctx, id, PendingIntent.FLAG_UPDATE_CURRENT) ?: return
    try {
      if (canExact(ctx)) {
        val show = launchIntent(ctx, code(id) xor 0x5a5a) ?: op
        am.setAlarmClock(AlarmManager.AlarmClockInfo(triggerAt, show), op)
      } else {
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, op)
      }
    } catch (e: SecurityException) {
      am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, op)
    }
  }

  private fun cancel(ctx: Context, id: String) {
    val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    fireIntent(ctx, id, PendingIntent.FLAG_NO_CREATE)?.let {
      am.cancel(it)
      it.cancel()
    }
  }

  /** সব অ্যালার্ম নতুন করে বসানো; তালিকা থেকে বাদ পড়াগুলো বাতিল */
  fun scheduleAll(ctx: Context) {
    val list = load(ctx)
    val p = prefs(ctx)
    val old = p.getStringSet(IDS, emptySet()) ?: emptySet()
    val now = list.map { it.id }.toSet()
    for (id in old) if (id !in now) cancel(ctx, id)
    for (a in list) set(ctx, a.id, nextTime(a))
    p.edit().putStringSet(IDS, now).apply()
  }

  fun snooze(ctx: Context, id: String, minutes: Int) {
    if (minutes <= 0) return
    set(ctx, id.removeSuffix(SNOOZE_SUFFIX) + SNOOZE_SUFFIX, System.currentTimeMillis() + minutes * 60_000L)
  }

  /** সবচেয়ে কাছের বাজার সময় (JS-এ দেখানোর জন্য); কিছু না থাকলে ০ */
  fun nearest(ctx: Context): Long = load(ctx).minOfOrNull { nextTime(it) } ?: 0L
}
