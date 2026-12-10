package expo.modules.fajralarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/** অ্যালার্মের সময় হলে: বাজানোর সার্ভিস চালু, আর পরের দিনের জন্য আবার বসানো */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != AlarmStore.ACTION_FIRE) return
    val id = intent.getStringExtra(AlarmStore.EXTRA_ID) ?: return
    val svc = Intent(context, AlarmService::class.java).setAction(AlarmService.ACTION_RING).putExtra(AlarmStore.EXTRA_ID, id)
    try {
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(svc) else context.startService(svc)
    } catch (e: Exception) {
      // সার্ভিস চালু করা না গেলে অন্তত শব্দসহ নোটিফিকেশন
      AlarmService.fallbackNotify(context, id)
    }
    try {
      AlarmStore.scheduleAll(context)
    } catch (ignored: Exception) {
    }
  }
}
