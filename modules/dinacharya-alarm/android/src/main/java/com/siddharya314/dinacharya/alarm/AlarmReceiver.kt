package com.siddharya314.dinacharya.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent == null) return

    val serviceIntent = Intent(context, AlarmForegroundService::class.java).apply {
      action = AlarmConstants.ACTION_START
      putExtra(
        AlarmConstants.EXTRA_ALARM_ID,
        intent.getStringExtra(AlarmConstants.EXTRA_ALARM_ID) ?: ""
      )
      putExtra(
        AlarmConstants.EXTRA_LABEL,
        intent.getStringExtra(AlarmConstants.EXTRA_LABEL) ?: "Alarm"
      )
      putExtra(
        AlarmConstants.EXTRA_SCHEDULED_AT,
        intent.getLongExtra(AlarmConstants.EXTRA_SCHEDULED_AT, System.currentTimeMillis())
      )
      putExtra(
        AlarmConstants.EXTRA_IS_SNOZE,
        intent.getBooleanExtra(AlarmConstants.EXTRA_IS_SNOZE, false)
      )
      putExtra(
        AlarmConstants.EXTRA_SNOOZE_COUNT,
        intent.getIntExtra(AlarmConstants.EXTRA_SNOOZE_COUNT, 0)
      )
      putExtra(
        AlarmConstants.EXTRA_SNOOZE_MINUTES,
        intent.getIntExtra(AlarmConstants.EXTRA_SNOOZE_MINUTES, 5)
      )
      putExtra(
        AlarmConstants.EXTRA_MAX_SNOOZES,
        intent.getIntExtra(AlarmConstants.EXTRA_MAX_SNOOZES, 3)
      )
      putExtra(
        AlarmConstants.EXTRA_VIBRATE,
        intent.getBooleanExtra(AlarmConstants.EXTRA_VIBRATE, true)
      )
      putExtra(
        AlarmConstants.EXTRA_IS_PREVIEW,
        intent.getBooleanExtra(AlarmConstants.EXTRA_IS_PREVIEW, false)
      )
    }

    try {
      ContextCompat.startForegroundService(context, serviceIntent)
    } catch (_: Throwable) {
      // Prevent crash if foreground service restriction hits on rare OEM firmware
    }
  }
}
