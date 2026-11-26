package expo.modules.appicon

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * ফোনের হোম স্ক্রিনে অ্যাপের আইকন বদলায়।
 * প্রতিটি আইকনের জন্য ম্যানিফেস্টে একটি activity-alias আছে (plugins/withAppIcons.js বসায়);
 * এখানে বাছাই করা alias চালু হয়, বাকিগুলো বন্ধ হয়।
 */
class AppIconModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("AppIcon")

    // id: যে আইকন চাই; all: সব আইকনের id; primary অ্যান্ড্রয়েডে লাগে না
    AsyncFunction("setIcon") { id: String, all: List<String>, _: String ->
      if (!all.contains(id)) {
        return@AsyncFunction false
      }
      val pm = context.packageManager
      val pkg = context.packageName
      // আগে নতুনটি চালু, তারপর বাকিগুলো বন্ধ — যাতে কোনো মুহূর্তে আইকন শূন্য না হয়
      pm.setComponentEnabledSetting(
        ComponentName(pkg, "$pkg.Icon_$id"),
        PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
        PackageManager.DONT_KILL_APP
      )
      for (other in all) {
        if (other != id) {
          pm.setComponentEnabledSetting(
            ComponentName(pkg, "$pkg.Icon_$other"),
            PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.DONT_KILL_APP
          )
        }
      }
      true
    }
  }
}
