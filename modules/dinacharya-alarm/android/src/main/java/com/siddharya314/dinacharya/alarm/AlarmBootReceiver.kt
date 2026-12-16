package com.siddharya314.dinacharya.alarm

import android.app.AlarmManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class AlarmBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    val action = intent?.action ?: return
    val relevant = action == Intent.ACTION_BOOT_COMPLETED ||
      action == Intent.ACTION_LOCKED_BOOT_COMPLETED ||
      action == Intent.ACTION_TIME_SET ||
      action == Intent.ACTION_TIMEZONE_CHANGED ||
      action == AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED

    if (!relevant) return

    try {
      AlarmScheduler.rescheduleAllEnabled(context)
    } catch (_: Throwable) {
      // Direct-boot or permission failure handled gracefully on next unlock
    }
  }
}
