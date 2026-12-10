package expo.modules.fajralarm

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.provider.Settings
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * ফজর অ্যালার্ম ও জামাতের রিমাইন্ডার (শুধু অ্যান্ড্রয়েড)।
 *  setAlarms(json) — চালু অ্যালার্মের পুরো তালিকা; আগেরগুলো বাতিল করে নতুন করে বসায়
 *  pickRingtone(current) — ফোনের রিংটোন বাছাইয়ের পাতা; ফেরত {uri, name} বা null
 *  pickAudio() — নিজের অডিও ফাইল (অ্যাপের ভেতরে কপি হয়ে থাকে); ফেরত {uri, name} বা null
 *  preview(uri) / stopPreview() — বাছাইয়ের সময় শুনে দেখা
 */
class FajrAlarmModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  private var pending: Promise? = null
  private var preview: MediaPlayer? = null
  private val handler = Handler(Looper.getMainLooper())

  companion object {
    private const val REQ_RINGTONE = 7301
    private const val REQ_AUDIO = 7302
    private const val MAX_BYTES = 20L * 1024 * 1024
  }

  override fun definition() = ModuleDefinition {
    Name("FajrAlarm")

    Function("setAlarms") { json: String ->
      AlarmStore.save(context, json)
      AlarmStore.scheduleAll(context)
      true
    }

    Function("canExact") {
      AlarmStore.canExact(context)
    }

    Function("openExactSettings") {
      if (Build.VERSION.SDK_INT >= 31) {
        val i = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + context.packageName))
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
          context.startActivity(i)
        } catch (ignored: Exception) {
        }
      }
    }

    Function("nearest") {
      AlarmStore.nearest(context).toDouble()
    }

    Function("stop") {
      val i = Intent(context, AlarmService::class.java).setAction(AlarmService.ACTION_STOP)
      try {
        context.startService(i)
      } catch (ignored: Exception) {
      }
    }

    Function("preview") { uri: String? ->
      playPreview(uri ?: "")
    }

    Function("stopPreview") {
      stopPreview()
    }

    // নিজের তোলা রিংটোন মুছে ফেলা (শুধু অ্যাপের নিজের ফোল্ডারের ফাইল)
    Function("deleteTone") { uri: String ->
      val dir = File(context.filesDir, "alarm_tones").canonicalPath
      val path = Uri.parse(uri).path ?: return@Function false
      val f = File(path)
      if (f.canonicalPath.startsWith(dir + File.separator)) f.delete() else false
    }

    AsyncFunction("pickRingtone") { current: String?, promise: Promise ->
      val act = appContext.currentActivity
      if (act == null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      pending?.resolve(null)
      pending = promise
      val i = Intent(RingtoneManager.ACTION_RINGTONE_PICKER)
      i.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM or RingtoneManager.TYPE_RINGTONE)
      i.putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "রিংটোন বেছে নিন")
      i.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
      i.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
      if (!current.isNullOrEmpty() && current.startsWith("content://")) i.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, Uri.parse(current))
      try {
        act.startActivityForResult(i, REQ_RINGTONE)
      } catch (e: Exception) {
        pending = null
        promise.resolve(null)
      }
    }

    AsyncFunction("pickAudio") { promise: Promise ->
      val act = appContext.currentActivity
      if (act == null) {
        promise.resolve(null)
        return@AsyncFunction
      }
      pending?.resolve(null)
      pending = promise
      val i = Intent(Intent.ACTION_OPEN_DOCUMENT)
      i.addCategory(Intent.CATEGORY_OPENABLE)
      i.type = "audio/*"
      try {
        act.startActivityForResult(i, REQ_AUDIO)
      } catch (e: Exception) {
        pending = null
        promise.resolve(null)
      }
    }

    OnActivityResult { _: Activity, payload ->
      val p = pending ?: return@OnActivityResult
      when (payload.requestCode) {
        REQ_RINGTONE -> {
          pending = null
          if (payload.resultCode != Activity.RESULT_OK || payload.data == null) {
            p.resolve(null)
            return@OnActivityResult
          }
          val uri: Uri? = if (Build.VERSION.SDK_INT >= 33) {
            payload.data!!.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI, Uri::class.java)
          } else {
            @Suppress("DEPRECATION")
            payload.data!!.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
          }
          if (uri == null) {
            p.resolve(null)
            return@OnActivityResult
          }
          val name = try {
            RingtoneManager.getRingtone(context, uri)?.getTitle(context) ?: "রিংটোন"
          } catch (e: Exception) {
            "রিংটোন"
          }
          p.resolve(mapOf("uri" to uri.toString(), "name" to name))
        }
        REQ_AUDIO -> {
          pending = null
          val src = payload.data?.data
          if (payload.resultCode != Activity.RESULT_OK || src == null) {
            p.resolve(null)
            return@OnActivityResult
          }
          try {
            p.resolve(copyTone(src))
          } catch (e: Exception) {
            p.reject("ERR_TONE", e.message ?: "copy failed", e)
          }
        }
      }
    }

    OnDestroy {
      stopPreview()
    }
  }

  /** বাছাই করা অডিও অ্যাপের নিজের ফোল্ডারে কপি (অন্য অ্যাপের অনুমতি হারালেও বাজে) */
  private fun copyTone(src: Uri): Map<String, String> {
    val cr = context.contentResolver
    var name = "tone"
    var size = -1L
    cr.query(src, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { c ->
      if (c.moveToFirst()) {
        name = c.getString(0) ?: name
        if (!c.isNull(1)) size = c.getLong(1)
      }
    }
    if (size > MAX_BYTES) throw IllegalArgumentException("ফাইলটি ২০ MB-এর বেশি")
    val type = cr.getType(src) ?: ""
    if (!type.startsWith("audio/") && !name.lowercase().matches(Regex(".*\\.(mp3|m4a|aac|ogg|wav|flac|opus)$"))) throw IllegalArgumentException("শুধু অডিও ফাইল")
    val safe = name.replace(Regex("[^A-Za-z0-9._-]"), "_").take(60).ifEmpty { "tone" }
    val dir = File(context.filesDir, "alarm_tones")
    dir.mkdirs()
    val out = File(dir, System.currentTimeMillis().toString() + "_" + safe)
    var total = 0L
    cr.openInputStream(src)?.use { input ->
      out.outputStream().use { o ->
        val buf = ByteArray(64 * 1024)
        while (true) {
          val n = input.read(buf)
          if (n < 0) break
          total += n
          if (total > MAX_BYTES) {
            o.close()
            out.delete()
            throw IllegalArgumentException("ফাইলটি ২০ MB-এর বেশি")
          }
          o.write(buf, 0, n)
        }
      }
    } ?: throw IllegalStateException("ফাইল খোলা যায়নি")
    return mapOf("uri" to Uri.fromFile(out).toString(), "name" to name.take(80))
  }

  private fun playPreview(tone: String) {
    stopPreview()
    val uri: Uri = when {
      tone.isEmpty() -> RingtoneManager.getActualDefaultRingtoneUri(context, RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM) ?: return
      tone.startsWith("file://") -> Uri.fromFile(File(Uri.parse(tone).path ?: return))
      else -> Uri.parse(tone)
    }
    try {
      val mp = MediaPlayer()
      mp.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
      mp.setDataSource(context, uri)
      mp.setVolume(0.6f, 0.6f)
      mp.prepare()
      mp.start()
      preview = mp
      handler.postDelayed({ stopPreview() }, 12_000)
    } catch (ignored: Exception) {
      stopPreview()
    }
  }

  private fun stopPreview() {
    handler.removeCallbacksAndMessages(null)
    try {
      preview?.stop()
    } catch (ignored: Exception) {
    }
    preview?.release()
    preview = null
  }
}
