package expo.modules.namazwidget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** ফোন চালু হলে বা অ্যাপ হালনাগাদ হলে উইজেট ফিরিয়ে আনে (চালু থাকলে) */
class NamazBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val action = intent.action
    if (action == Intent.ACTION_BOOT_COMPLETED || action == Intent.ACTION_MY_PACKAGE_REPLACED) {
      NamazWidget.restore(context)
    }
  }
}
