package com.siddharya314.dinacharya.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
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
import androidx.core.app.ServiceCompat
import java.util.UUID

class AlarmForegroundService : Service() {
  private var mediaPlayer: MediaPlayer? = null
  private var audioFocusRequest: AudioFocusRequest? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var vibrator: Vibrator? = null
  private val autoStopHandler = Handler(Looper.getMainLooper())
  private var autoStopRunnable: Runnable? = null

  private var activeAlarmId: String = ""
  private var activeLabel: String = "Alarm"
  private var activeScheduledAt: Long = 0L
  private var activeSnoozeCount: Int = 0
  private var activeSnoozeMinutes: Int = 5
  private var activeMaxSnoozes: Int = 3
  private var activeVibrate: Boolean = true
  private var activeIsPreview: Boolean = false

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    when (intent?.action) {
      AlarmConstants.ACTION_START -> handleStart(intent)
      AlarmConstants.ACTION_SNOOZE -> handleSnooze(intent)
      AlarmConstants.ACTION_DISMISS -> handleDismiss(intent)
      AlarmConstants.ACTION_STOP -> handleStop()
      else -> handleStop()
    }
    return START_NOT_STICKY
  }

  private fun handleStart(intent: Intent) {
    stopAlarmPlayback()

    activeAlarmId = intent.getStringExtra(AlarmConstants.EXTRA_ALARM_ID) ?: ""
    activeLabel = intent.getStringExtra(AlarmConstants.EXTRA_LABEL) ?: "Alarm"
    activeScheduledAt = intent.getLongExtra(
      AlarmConstants.EXTRA_SCHEDULED_AT,
      System.currentTimeMillis()
    )
    activeSnoozeCount = intent.getIntExtra(AlarmConstants.EXTRA_SNOOZE_COUNT, 0)
    activeSnoozeMinutes = intent.getIntExtra(AlarmConstants.EXTRA_SNOOZE_MINUTES, 5).coerceIn(1, 30)
    activeMaxSnoozes = intent.getIntExtra(AlarmConstants.EXTRA_MAX_SNOOZES, 3).coerceIn(0, 10)
    activeVibrate = intent.getBooleanExtra(AlarmConstants.EXTRA_VIBRATE, true)
    activeIsPreview = intent.getBooleanExtra(AlarmConstants.EXTRA_IS_PREVIEW, false)

    ensureSilentAlarmChannel()
    acquireWakeLock()

    val ringActivityIntent = buildRingActivityIntent()
    val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val ringActivityPendingIntent = PendingIntent.getActivity(
      this,
      90422,
      ringActivityIntent,
      piFlags
    )

    val dismissIntent = buildServiceActionIntent(AlarmConstants.ACTION_DISMISS)
    val dismissPendingIntent = PendingIntent.getService(this, 90423, dismissIntent, piFlags)

    val smallIcon = applicationInfo.icon.takeIf { it != 0 }
      ?: android.R.drawable.ic_lock_idle_alarm

    val notifBuilder = NotificationCompat.Builder(this, AlarmConstants.CHANNEL_ID)
      .setSmallIcon(smallIcon)
      .setContentTitle(activeLabel)
      .setContentText(
        if (activeSnoozeCount > 0) {
          "Snoozed alarm ($activeSnoozeCount/$activeMaxSnoozes) — tap to wake"
        } else {
          "Dinacharya Alarm — tap to wake"
        }
      )
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(false)
      .setFullScreenIntent(ringActivityPendingIntent, true)
      .setContentIntent(ringActivityPendingIntent)
      .addAction(0, "I'm Awake", dismissPendingIntent)

    if (activeSnoozeCount < activeMaxSnoozes) {
      val snoozeIntent = buildServiceActionIntent(AlarmConstants.ACTION_SNOOZE)
      val snoozePendingIntent = PendingIntent.getService(this, 90424, snoozeIntent, piFlags)
      notifBuilder.addAction(0, "Snooze ${activeSnoozeMinutes}m", snoozePendingIntent)
    }

    val notification = notifBuilder.build()
    val foregroundType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
    } else {
      0
    }
    ServiceCompat.startForeground(
      this,
      AlarmConstants.NOTIFICATION_ID,
      notification,
      foregroundType
    )

    if (!activeIsPreview && activeAlarmId.isNotBlank()) {
      AlarmPrefsStore.appendEvent(
        this,
        NativeAlarmEvent(
          eventId = UUID.randomUUID().toString(),
          alarmId = activeAlarmId,
          alarmLabel = activeLabel,
          eventType = "FIRED",
          scheduledAt = activeScheduledAt,
          eventAt = System.currentTimeMillis(),
          snoozeCount = activeSnoozeCount
        )
      )
    }

    startAlarmAudio()
    if (activeVibrate) {
      startVibration()
    }

    try {
      startActivity(ringActivityIntent)
    } catch (_: Throwable) {
      // Full-screen notification intent covers background activity restriction
    }

    scheduleAutoStopTimeout()
  }

  private fun handleSnooze(intent: Intent) {
    hydrateFallbackFromIntent(intent)
    stopAlarmPlayback()

    if (!activeIsPreview && activeAlarmId.isNotBlank() && activeSnoozeCount < activeMaxSnoozes) {
      val nextSnoozeCount = activeSnoozeCount + 1
      val nowMs = System.currentTimeMillis()
      val snoozedUntilMs = nowMs + activeSnoozeMinutes * 60_000L

      AlarmPrefsStore.appendEvent(
        this,
        NativeAlarmEvent(
          eventId = UUID.randomUUID().toString(),
          alarmId = activeAlarmId,
          alarmLabel = activeLabel,
          eventType = "SNOOZED",
          scheduledAt = activeScheduledAt,
          eventAt = nowMs,
          snoozeCount = nextSnoozeCount
        )
      )

      val stored = AlarmPrefsStore.getAlarm(this, activeAlarmId)
      if (stored != null) {
        val updated = stored.copy(
          currentSnoozeCount = nextSnoozeCount,
          originalScheduledAt = activeScheduledAt,
          nextTriggerAt = snoozedUntilMs
        )
        AlarmPrefsStore.upsertAlarm(this, updated)
        AlarmScheduler.scheduleExactAlarm(
          context = this,
          alarm = updated,
          triggerAtMs = snoozedUntilMs,
          isSnooze = true,
          originalScheduledAt = activeScheduledAt,
          snoozeCount = nextSnoozeCount
        )
      }
    }

    broadcastClosed()
    finishForegroundService()
  }

  private fun handleDismiss(intent: Intent) {
    hydrateFallbackFromIntent(intent)
    stopAlarmPlayback()

    if (!activeIsPreview && activeAlarmId.isNotBlank()) {
      val nowMs = System.currentTimeMillis()
      AlarmPrefsStore.appendEvent(
        this,
        NativeAlarmEvent(
          eventId = UUID.randomUUID().toString(),
          alarmId = activeAlarmId,
          alarmLabel = activeLabel,
          eventType = "DISMISSED",
          scheduledAt = activeScheduledAt,
          eventAt = nowMs,
          snoozeCount = activeSnoozeCount
        )
      )

      advanceOrDisableStoredAlarm(nowMs)
    }

    broadcastClosed()
    finishForegroundService()
  }

  private fun handleStop() {
    stopAlarmPlayback()
    broadcastClosed()
    finishForegroundService()
  }

  private fun advanceOrDisableStoredAlarm(nowMs: Long) {
    val stored = AlarmPrefsStore.getAlarm(this, activeAlarmId) ?: return
    if (stored.repeatDays.isNotEmpty() && stored.enabled) {
      val nextAt = AlarmScheduler.computeNextTriggerAt(
        hour = stored.hour,
        minute = stored.minute,
        repeatDays = stored.repeatDays,
        nowMs = nowMs + 1000L
      )
      val refreshed = stored.copy(
        nextTriggerAt = nextAt,
        currentSnoozeCount = 0,
        originalScheduledAt = null
      )
      AlarmPrefsStore.upsertAlarm(this, refreshed)
      AlarmScheduler.scheduleExactAlarm(
        context = this,
        alarm = refreshed,
        triggerAtMs = nextAt,
        isSnooze = false,
        originalScheduledAt = nextAt,
        snoozeCount = 0
      )
    } else {
      val disabled = stored.copy(
        enabled = false,
        nextTriggerAt = null,
        currentSnoozeCount = 0,
        originalScheduledAt = null
      )
      AlarmPrefsStore.upsertAlarm(this, disabled)
      AlarmScheduler.cancelAlarm(this, activeAlarmId)
    }
  }

  private fun hydrateFallbackFromIntent(intent: Intent) {
    if (activeAlarmId.isBlank()) {
      activeAlarmId = intent.getStringExtra(AlarmConstants.EXTRA_ALARM_ID) ?: ""
      activeLabel = intent.getStringExtra(AlarmConstants.EXTRA_LABEL) ?: "Alarm"
      activeScheduledAt = intent.getLongExtra(
        AlarmConstants.EXTRA_SCHEDULED_AT,
        System.currentTimeMillis()
      )
      activeSnoozeCount = intent.getIntExtra(AlarmConstants.EXTRA_SNOOZE_COUNT, 0)
      activeSnoozeMinutes = intent.getIntExtra(AlarmConstants.EXTRA_SNOOZE_MINUTES, 5).coerceIn(1, 30)
      activeMaxSnoozes = intent.getIntExtra(AlarmConstants.EXTRA_MAX_SNOOZES, 3).coerceIn(0, 10)
      activeIsPreview = intent.getBooleanExtra(AlarmConstants.EXTRA_IS_PREVIEW, false)
    }
  }

  private fun buildRingActivityIntent(): Intent {
    return Intent(this, AlarmRingActivity::class.java).apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or
        Intent.FLAG_ACTIVITY_CLEAR_TOP or
        Intent.FLAG_ACTIVITY_SINGLE_TOP
      putExtra(AlarmConstants.EXTRA_ALARM_ID, activeAlarmId)
      putExtra(AlarmConstants.EXTRA_LABEL, activeLabel)
      putExtra(AlarmConstants.EXTRA_SCHEDULED_AT, activeScheduledAt)
      putExtra(AlarmConstants.EXTRA_SNOOZE_COUNT, activeSnoozeCount)
      putExtra(AlarmConstants.EXTRA_SNOOZE_MINUTES, activeSnoozeMinutes)
      putExtra(AlarmConstants.EXTRA_MAX_SNOOZES, activeMaxSnoozes)
      putExtra(AlarmConstants.EXTRA_IS_PREVIEW, activeIsPreview)
    }
  }

  private fun buildServiceActionIntent(actionName: String): Intent {
    return Intent(this, AlarmForegroundService::class.java).apply {
      action = actionName
      putExtra(AlarmConstants.EXTRA_ALARM_ID, activeAlarmId)
      putExtra(AlarmConstants.EXTRA_LABEL, activeLabel)
      putExtra(AlarmConstants.EXTRA_SCHEDULED_AT, activeScheduledAt)
      putExtra(AlarmConstants.EXTRA_SNOOZE_COUNT, activeSnoozeCount)
      putExtra(AlarmConstants.EXTRA_SNOOZE_MINUTES, activeSnoozeMinutes)
      putExtra(AlarmConstants.EXTRA_MAX_SNOOZES, activeMaxSnoozes)
      putExtra(AlarmConstants.EXTRA_IS_PREVIEW, activeIsPreview)
    }
  }

  private fun ensureSilentAlarmChannel() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
      val existing = nm.getNotificationChannel(AlarmConstants.CHANNEL_ID)
      if (existing != null) return

      val channel = NotificationChannel(
        AlarmConstants.CHANNEL_ID,
        "Active Alarm Ring",
        NotificationManager.IMPORTANCE_HIGH
      ).apply {
        description = "Displays full-screen alarm controls while Dinacharya alarm rings"
        setSound(null, null)
        enableVibration(false)
        setBypassDnd(true)
        lockscreenVisibility = Notification.VISIBILITY_PUBLIC
      }
      nm.createNotificationChannel(channel)
    }
  }

  private fun startAlarmAudio() {
    val alarmAttrs = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()

    val audioManager = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    try {
      if (audioManager != null) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          val focusReq = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE)
            .setAudioAttributes(alarmAttrs)
            .build()
          audioFocusRequest = focusReq
          audioManager.requestAudioFocus(focusReq)
        } else {
          @Suppress("DEPRECATION")
          audioManager.requestAudioFocus(
            null,
            AudioManager.STREAM_ALARM,
            AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE
          )
        }
      }
    } catch (_: Throwable) {
      // Continue playing even if OEM blocks focus API
    }

    val candidates: List<Uri> = listOfNotNull(
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
      RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
    )

    for (uri in candidates) {
      try {
        val mp = MediaPlayer()
        mp.setAudioAttributes(alarmAttrs)
        mp.setDataSource(this, uri)
        mp.isLooping = true
        mp.prepare()
        mp.start()
        mediaPlayer = mp
        return
      } catch (_: Throwable) {
        // Fall through to next fallback system ringtone URI
      }
    }
  }

  private fun startVibration() {
    try {
      val pattern = longArrayOf(0L, 600L, 400L)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
        val vib = vm?.defaultVibrator
        vibrator = vib
        vib?.vibrate(VibrationEffect.createWaveform(pattern, 0))
      } else {
        @Suppress("DEPRECATION")
        val vib = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        vibrator = vib
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          vib?.vibrate(VibrationEffect.createWaveform(pattern, 0))
        } else {
          @Suppress("DEPRECATION")
          vib?.vibrate(pattern, 0)
        }
      }
    } catch (_: Throwable) {
      // Ignore vibration failures cleanly
    }
  }

  private fun acquireWakeLock() {
    try {
      val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
      val wl = pm.newWakeLock(
        PowerManager.PARTIAL_WAKE_LOCK,
        "dinacharya:alarm_wakelock"
      )
      wl.setReferenceCounted(false)
      wl.acquire(AlarmConstants.AUTO_STOP_TIMEOUT_MS + 15_000L)
      wakeLock = wl
    } catch (_: Throwable) {
      // Ignore wake lock failures
    }
  }

  private fun scheduleAutoStopTimeout() {
    autoStopRunnable?.let { autoStopHandler.removeCallbacks(it) }
    val runnable = Runnable {
      stopAlarmPlayback()
      if (!activeIsPreview && activeAlarmId.isNotBlank()) {
        val nowMs = System.currentTimeMillis()
        AlarmPrefsStore.appendEvent(
          this,
          NativeAlarmEvent(
            eventId = UUID.randomUUID().toString(),
            alarmId = activeAlarmId,
            alarmLabel = activeLabel,
            eventType = "MISSED",
            scheduledAt = activeScheduledAt,
            eventAt = nowMs,
            snoozeCount = activeSnoozeCount
          )
        )
        advanceOrDisableStoredAlarm(nowMs)
      }
      broadcastClosed()
      finishForegroundService()
    }
    autoStopRunnable = runnable
    autoStopHandler.postDelayed(runnable, AlarmConstants.AUTO_STOP_TIMEOUT_MS)
  }

  private fun stopAlarmPlayback() {
    autoStopRunnable?.let { autoStopHandler.removeCallbacks(it) }
    autoStopRunnable = null

    try {
      mediaPlayer?.let { mp ->
        if (mp.isPlaying) {
          mp.stop()
        }
        mp.reset()
        mp.release()
      }
    } catch (_: Throwable) {
      // Ignore release exceptions
    } finally {
      mediaPlayer = null
    }

    try {
      val audioManager = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
      if (audioManager != null) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          audioFocusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
        } else {
          @Suppress("DEPRECATION")
          audioManager.abandonAudioFocus(null)
        }
      }
    } catch (_: Throwable) {
      // Ignore audio focus errors
    } finally {
      audioFocusRequest = null
    }

    try {
      vibrator?.cancel()
    } catch (_: Throwable) {
      // Ignore vibrator errors
    } finally {
      vibrator = null
    }

    try {
      wakeLock?.let { wl ->
        if (wl.isHeld) {
          wl.release()
        }
      }
    } catch (_: Throwable) {
      // Ignore wakelock errors
    } finally {
      wakeLock = null
    }
  }

  private fun broadcastClosed() {
    val closedIntent = Intent(AlarmConstants.ACTION_ALARM_CLOSED).apply {
      setPackage(packageName)
    }
    sendBroadcast(closedIntent)
  }

  private fun finishForegroundService() {
    try {
      ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    } catch (_: Throwable) {
      // Ignore
    }
    stopSelf()
  }

  override fun onDestroy() {
    stopAlarmPlayback()
    super.onDestroy()
  }
}
