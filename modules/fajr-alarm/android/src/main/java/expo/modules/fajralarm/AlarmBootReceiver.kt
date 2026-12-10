package expo.modules.fajralarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** ফোন চালু, অ্যাপ আপডেট বা সময়/টাইমজোন বদলালে অ্যালার্মগুলো আবার বসায় */
class AlarmBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      Intent.ACTION_BOOT_COMPLETED,
      Intent.ACTION_MY_PACKAGE_REPLACED,
      Intent.ACTION_TIME_CHANGED,
      Intent.ACTION_TIMEZONE_CHANGED,
      "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" -> try {
        AlarmStore.scheduleAll(context)
      } catch (ignored: Exception) {
      }
    }
  }
}
