package expo.modules.fajralarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import androidx.core.app.NotificationCompat
import java.io.File

/**
 * অ্যালার্ম বাজানো: সামনের সার্ভিস, অ্যালার্মের শব্দ-ধারায় (alarm stream) বারবার বাজে, আস্তে আস্তে জোরে হয়,
 * কাঁপে; নোটিফিকেশনে "বন্ধ করুন" ও "স্নুজ"। নির্দিষ্ট সময় পর নিজেই থামে।
 */
class AlarmService : Service() {
  companion object {
    const val ACTION_RING = "expo.modules.fajralarm.RING"
    const val ACTION_STOP = "expo.modules.fajralarm.STOP"
    const val ACTION_SNOOZE = "expo.modules.fajralarm.SNOOZE"
    private const val CHANNEL = "fajr_alarm_ring"
    private const val NOTIF_ID = 47021

    fun ensureChannel(ctx: Context) {
      if (Build.VERSION.SDK_INT < 26) return
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (nm.getNotificationChannel(CHANNEL) != null) return
      val ch = NotificationChannel(CHANNEL, "অ্যালার্ম", NotificationManager.IMPORTANCE_HIGH)
      ch.description = "ফজর অ্যালার্ম ও জামাতের রিমাইন্ডার"
      ch.setSound(null, null) // শব্দ সার্ভিস নিজে চালায়
      ch.enableVibration(false)
      ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      nm.createNotificationChannel(ch)
    }

    /** সার্ভিস চালু করা না গেলে: সাধারণ উঁচু-অগ্রাধিকারের নোটিফিকেশন (ফোনের নোটিফিকেশন শব্দে) */
    fun fallbackNotify(ctx: Context, id: String) {
      val a = AlarmStore.find(ctx, id) ?: return
      val chId = "fajr_alarm_fallback"
      val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(chId) == null) {
        val ch = NotificationChannel(chId, "অ্যালার্ম (বিকল্প)", NotificationManager.IMPORTANCE_HIGH)
        ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM), AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
        nm.createNotificationChannel(ch)
      }
      val n = NotificationCompat.Builder(ctx, chId)
        .setSmallIcon(ctx.applicationInfo.icon)
        .setContentTitle(a.title.ifEmpty { "অ্যালার্ম" })
        .setContentText(a.body)
        .setPriority(NotificationCompat.PRIORITY_MAX)
        .setCategory(NotificationCompat.CATEGORY_ALARM)
        .setAutoCancel(true)
        .setContentIntent(AlarmStore.launchIntent(ctx, 47022))
        .build()
      n.flags = n.flags or Notification.FLAG_INSISTENT
      try {
        nm.notify(NOTIF_ID + 1, n)
      } catch (ignored: SecurityException) {
      }
    }
  }

  private var player: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private var wake: PowerManager.WakeLock? = null
  private val handler = Handler(Looper.getMainLooper())
  private var current: Alarm? = null
  private var volume = 0.15f

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      ACTION_STOP -> {
        stopRinging()
        return START_NOT_STICKY
      }
      ACTION_SNOOZE -> {
        val a = current ?: intent.getStringExtra(AlarmStore.EXTRA_ID)?.let { AlarmStore.find(this, it) }
        if (a != null) AlarmStore.snooze(this, a.id, if (a.snoozeMin > 0) a.snoozeMin else 5)
        stopRinging()
        return START_NOT_STICKY
      }
    }
    val id = intent?.getStringExtra(AlarmStore.EXTRA_ID)
    val a = id?.let { AlarmStore.find(this, it) }
    if (a == null) {
      // বাদ পড়া অ্যালার্ম: তবু সামনে আসতে হবে, তারপর বন্ধ
      startForegroundCompat(buildNotification(Alarm("x", 0, 0, "অ্যালার্ম", "", "", false, 10, 0, "fajr")))
      stopRinging()
      return START_NOT_STICKY
    }
    // আগেরটা বাজছে থাকলে থামিয়ে নতুনটা
    release()
    current = a
    startForegroundCompat(buildNotification(a))
    acquireWake(a.ringSec)
    play(a)
    if (a.vibrate) vibrate()
    handler.removeCallbacksAndMessages(null)
    handler.postDelayed({ stopRinging() }, a.ringSec * 1000L)
    return START_NOT_STICKY
  }

  private fun startForegroundCompat(n: Notification) {
    if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIF_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    else startForeground(NOTIF_ID, n)
  }

  private fun action(act: String, code: Int, id: String): PendingIntent =
    PendingIntent.getService(this, code, Intent(this, AlarmService::class.java).setAction(act).putExtra(AlarmStore.EXTRA_ID, id), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

  private fun buildNotification(a: Alarm): Notification {
    ensureChannel(this)
    val open = AlarmStore.launchIntent(this, 47023)
    val b = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(applicationInfo.icon)
      .setContentTitle(a.title.ifEmpty { "অ্যালার্ম" })
      .setContentText(a.body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(a.body))
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setContentIntent(open)
      .addAction(0, "বন্ধ করুন", action(ACTION_STOP, 47024, a.id))
    if (a.snoozeMin > 0) b.addAction(0, "${bnNum(a.snoozeMin)} মিনিট পরে", action(ACTION_SNOOZE, 47025, a.id))
    if (open != null) b.setFullScreenIntent(open, true)
    return b.build()
  }

  private fun bnNum(n: Int): String = n.toString().map { c -> if (c in '0'..'9') '০' + (c - '0') else c }.joinToString("")

  private fun toneUri(tone: String): Uri? {
    if (tone.isEmpty()) return null
    return if (tone.startsWith("file://")) Uri.fromFile(File(Uri.parse(tone).path ?: return null)) else Uri.parse(tone)
  }

  private fun defaultUri(): Uri? =
    RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
      ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

  private fun play(a: Alarm) {
    val tries = listOfNotNull(toneUri(a.tone), defaultUri())
    for (uri in tries) {
      try {
        val mp = MediaPlayer()
        mp.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
        mp.setDataSource(this, uri)
        mp.isLooping = true
        volume = 0.15f
        mp.setVolume(volume, volume)
        mp.prepare()
        mp.start()
        player = mp
        rampUp()
        return
      } catch (e: Exception) {
        player?.release()
        player = null
      }
    }
  }

  /** ২০ সেকেন্ডে আস্তে আস্তে পুরো জোরে */
  private fun rampUp() {
    handler.postDelayed(object : Runnable {
      override fun run() {
        val mp = player ?: return
        volume = minOf(1f, volume + 0.085f)
        try {
          mp.setVolume(volume, volume)
        } catch (ignored: Exception) {
          return
        }
        if (volume < 1f) handler.postDelayed(this, 2000)
      }
    }, 2000)
  }

  private fun vibrate() {
    val v = if (Build.VERSION.SDK_INT >= 31) {
      (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    }
    vibrator = v
    val pattern = longArrayOf(0, 700, 500)
    try {
      if (Build.VERSION.SDK_INT >= 26) {
        v.vibrate(VibrationEffect.createWaveform(pattern, 0))
      } else {
        @Suppress("DEPRECATION")
        v.vibrate(pattern, 0)
      }
    } catch (ignored: Exception) {
    }
  }

  private fun acquireWake(sec: Int) {
    try {
      val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
      wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "reportapp:alarm").also { it.acquire((sec + 10) * 1000L) }
    } catch (ignored: Exception) {
    }
  }

  private fun release() {
    handler.removeCallbacksAndMessages(null)
    try {
      player?.stop()
    } catch (ignored: Exception) {
    }
    player?.release()
    player = null
    try {
      vibrator?.cancel()
    } catch (ignored: Exception) {
    }
    vibrator = null
    try {
      if (wake?.isHeld == true) wake?.release()
    } catch (ignored: Exception) {
    }
    wake = null
  }

  private fun stopRinging() {
    release()
    current = null
    if (Build.VERSION.SDK_INT >= 24) {
      stopForeground(STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    stopSelf()
  }

  override fun onDestroy() {
    release()
    super.onDestroy()
  }
}
