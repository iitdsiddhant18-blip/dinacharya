package com.siddharya314.dinacharya.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import java.util.Calendar

object AlarmScheduler {
  fun requestCodeFor(alarmId: String): Int {
    val masked = alarmId.hashCode() and 0x7fffffff
    return if (masked == 0) 1 else masked
  }

  fun computeNextTriggerAt(
    hour: Int,
    minute: Int,
    repeatDays: List<Int>,
    nowMs: Long = System.currentTimeMillis()
  ): Long {
    val validDays = repeatDays.filter { it in 0..6 }.toSet()
    val base = Calendar.getInstance()
    base.timeInMillis = nowMs
    base.set(Calendar.HOUR_OF_DAY, hour.coerceIn(0, 23))
    base.set(Calendar.MINUTE, minute.coerceIn(0, 59))
    base.set(Calendar.SECOND, 0)
    base.set(Calendar.MILLISECOND, 0)

    if (validDays.isEmpty()) {
      if (base.timeInMillis <= nowMs + 1000L) {
        base.add(Calendar.DAY_OF_YEAR, 1)
      }
      return base.timeInMillis
    }

    for (offset in 0..7) {
      val candidate = Calendar.getInstance()
      candidate.timeInMillis = base.timeInMillis
      if (offset > 0) {
        candidate.add(Calendar.DAY_OF_YEAR, offset)
      }
      val dayOfWeekZeroBased = candidate.get(Calendar.DAY_OF_WEEK) - 1
      if (validDays.contains(dayOfWeekZeroBased) && candidate.timeInMillis > nowMs + 1000L) {
        return candidate.timeInMillis
      }
    }

    base.add(Calendar.DAY_OF_YEAR, 1)
    return base.timeInMillis
  }

  fun scheduleExactAlarm(
    context: Context,
    alarm: NativeAlarmConfig,
    triggerAtMs: Long,
    isSnooze: Boolean = false,
    originalScheduledAt: Long = triggerAtMs,
    snoozeCount: Int = 0
  ) {
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return

    val receiverIntent = Intent(context, AlarmReceiver::class.java).apply {
      putExtra(AlarmConstants.EXTRA_ALARM_ID, alarm.id)
      putExtra(AlarmConstants.EXTRA_LABEL, alarm.label)
      putExtra(AlarmConstants.EXTRA_SCHEDULED_AT, originalScheduledAt)
      putExtra(AlarmConstants.EXTRA_IS_SNOZE, isSnooze)
      putExtra(AlarmConstants.EXTRA_SNOOZE_COUNT, snoozeCount)
      putExtra(AlarmConstants.EXTRA_SNOOZE_MINUTES, alarm.snoozeMinutes)
      putExtra(AlarmConstants.EXTRA_MAX_SNOOZES, alarm.maxSnoozes)
      putExtra(AlarmConstants.EXTRA_VIBRATE, alarm.vibrate)
      putExtra(AlarmConstants.EXTRA_IS_PREVIEW, false)
    }

    val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
    val requestCode = requestCodeFor(alarm.id)
    val receiverPendingIntent = PendingIntent.getBroadcast(
      context,
      requestCode,
      receiverIntent,
      flags
    )

    val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
      ?: Intent(context, AlarmRingActivity::class.java)
    val showPendingIntent = PendingIntent.getActivity(
      context,
      requestCode xor 0x40000000,
      launchIntent,
      flags
    )

    try {
      val clockInfo = AlarmManager.AlarmClockInfo(triggerAtMs, showPendingIntent)
      alarmManager.setAlarmClock(clockInfo, receiverPendingIntent)
    } catch (_: SecurityException) {
      try {
        alarmManager.setExactAndAllowWhileIdle(
          AlarmManager.RTC_WAKEUP,
          triggerAtMs,
          receiverPendingIntent
        )
      } catch (_: SecurityException) {
        alarmManager.setAndAllowWhileIdle(
          AlarmManager.RTC_WAKEUP,
          triggerAtMs,
          receiverPendingIntent
        )
      }
    }
  }

  fun cancelAlarm(context: Context, alarmId: String) {
    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val receiverIntent = Intent(context, AlarmReceiver::class.java)
    val existing = PendingIntent.getBroadcast(
      context,
      requestCodeFor(alarmId),
      receiverIntent,
      PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
    )
    if (existing != null) {
      alarmManager.cancel(existing)
      existing.cancel()
    }
  }

  fun rescheduleAllEnabled(context: Context, nowMs: Long = System.currentTimeMillis()) {
    val all = AlarmPrefsStore.getAllAlarms(context)
    if (all.isEmpty()) return

    val updated = all.map { alarm ->
      if (!alarm.enabled) {
        cancelAlarm(context, alarm.id)
        alarm
      } else if (
        alarm.currentSnoozeCount > 0 &&
        alarm.originalScheduledAt != null &&
        alarm.nextTriggerAt != null &&
        alarm.nextTriggerAt > nowMs + 1000L
      ) {
        scheduleExactAlarm(
          context = context,
          alarm = alarm,
          triggerAtMs = alarm.nextTriggerAt,
          isSnooze = true,
          originalScheduledAt = alarm.originalScheduledAt,
          snoozeCount = alarm.currentSnoozeCount
        )
        alarm
      } else {
        val nextAt = computeNextTriggerAt(alarm.hour, alarm.minute, alarm.repeatDays, nowMs)
        val refreshed = alarm.copy(
          nextTriggerAt = nextAt,
          currentSnoozeCount = 0,
          originalScheduledAt = null
        )
        scheduleExactAlarm(
          context = context,
          alarm = refreshed,
          triggerAtMs = nextAt,
          isSnooze = false,
          originalScheduledAt = nextAt,
          snoozeCount = 0
        )
        refreshed
      }
    }

    AlarmPrefsStore.replaceAllAlarms(context, updated)
  }
}
