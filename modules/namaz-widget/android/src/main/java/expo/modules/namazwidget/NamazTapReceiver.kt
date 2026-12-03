package expo.modules.namazwidget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** নোটিফিকেশনের ঘরে চাপ ও মাঝরাতের হালনাগাদ (exported=false — শুধু এই অ্যাপ পাঠাতে পারে) */
class NamazTapReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      NamazWidget.ACTION_TAP -> NamazWidget.tap(context, intent.getIntExtra("i", -1))
      NamazWidget.ACTION_REFRESH -> NamazWidget.restore(context)
    }
  }
}
