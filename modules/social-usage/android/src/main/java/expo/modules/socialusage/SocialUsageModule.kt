package expo.modules.socialusage

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Process
import android.provider.Settings
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class SocialUsageModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("SocialUsage")

    // "Usage access" অনুমতি চালু আছে কি না
    Function("hasPermission") {
      hasUsageAccess()
    }

    // সেটিংসের "Usage access" পাতা খোলে
    Function("openSettings") {
      val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    // startMs থেকে endMs পর্যন্ত প্রতিটি প্যাকেজ কত মিলিসেকেন্ড সামনে (foreground) ছিল
    AsyncFunction("getUsage") { startMs: Double, endMs: Double, packages: List<String> ->
      if (!hasUsageAccess()) {
        return@AsyncFunction mapOf<String, Double>()
      }
      val wanted = packages.toHashSet()
      val start = startMs.toLong()
      val end = minOf(endMs.toLong(), System.currentTimeMillis())
      val totals = HashMap<String, Long>()
      if (end <= start) {
        return@AsyncFunction totals.mapValues { it.value.toDouble() }
      }

      val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
      val events = usm.queryEvents(start, end)
      val event = UsageEvents.Event()
      val openedAt = HashMap<String, Long>()
      val seen = HashSet<String>()

      while (events.hasNextEvent()) {
        events.getNextEvent(event)
        val pkg = event.packageName ?: continue
        if (!wanted.contains(pkg)) continue
        when (event.eventType) {
          UsageEvents.Event.ACTIVITY_RESUMED -> {
            if (!openedAt.containsKey(pkg)) openedAt[pkg] = event.timeStamp
            seen.add(pkg)
          }
          UsageEvents.Event.ACTIVITY_PAUSED, UsageEvents.Event.ACTIVITY_STOPPED -> {
            val began = openedAt.remove(pkg)
            if (began != null) {
              totals[pkg] = (totals[pkg] ?: 0L) + (event.timeStamp - began)
            } else if (!seen.contains(pkg)) {
              // দিন শুরুর আগেই অ্যাপটি খোলা ছিল
              totals[pkg] = (totals[pkg] ?: 0L) + (event.timeStamp - start)
            }
            seen.add(pkg)
          }
        }
      }
      // সময়সীমার শেষেও যে অ্যাপ খোলা
      for ((pkg, began) in openedAt) {
        totals[pkg] = (totals[pkg] ?: 0L) + (end - began)
      }
      totals.mapValues { it.value.toDouble() }
    }
  }

  private fun hasUsageAccess(): Boolean {
    val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
    val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      appOps.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    } else {
      @Suppress("DEPRECATION")
      appOps.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.packageName)
    }
    return mode == AppOpsManager.MODE_ALLOWED
  }
}
