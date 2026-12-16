package com.siddharya314.dinacharya.alarm

import android.app.AlarmManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray
import org.json.JSONObject

class DinacharyaAlarmModule : Module() {
  private val ctx: Context
    get() = requireNotNull(appContext.reactContext) {
      "DinacharyaAlarmModule: React context unavailable"
    }

  override fun definition() = ModuleDefinition {
    Name("DinacharyaAlarm")

    Function("isNativeAlarmSupported") {
      true
    }

    AsyncFunction("getPermissionStatus") {
      val alarmManager = ctx.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
      val notifManager = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager

      val exactAlarm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        alarmManager?.canScheduleExactAlarms() ?: false
      } else {
        true
      }

      val fullScreenIntent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        notifManager?.canUseFullScreenIntent() ?: false
      } else {
        true
      }

      val notifications = NotificationManagerCompat.from(ctx).areNotificationsEnabled()

      mapOf(
        "exactAlarm" to exactAlarm,
        "fullScreenIntent" to fullScreenIntent,
        "notifications" to notifications
      )
    }

    AsyncFunction("openExactAlarmSettings") {
      val primary = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
          data = Uri.parse("package:${ctx.packageName}")
        }
      } else {
        appDetailsIntent()
      }
      openSettingsWithFallback(primary, appDetailsIntent())
    }

    AsyncFunction("openFullScreenIntentSettings") {
      val primary = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
        Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
          data = Uri.parse("package:${ctx.packageName}")
        }
      } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
          putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
        }
      } else {
        appDetailsIntent()
      }
      openSettingsWithFallback(primary, appDetailsIntent())
    }

    AsyncFunction("openBatteryOptimizationSettings") {
      val primary = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
      openSettingsWithFallback(primary, appDetailsIntent())
    }

    AsyncFunction("scheduleAlarm") { configJson: String ->
      val parsed = NativeAlarmConfig.fromJson(JSONObject(configJson))
      if (parsed.id.isBlank()) {
        return@AsyncFunction 0.0
      }

      val nowMs = System.currentTimeMillis()
      if (!parsed.enabled) {
        AlarmScheduler.cancelAlarm(ctx, parsed.id)
        AlarmPrefsStore.upsertAlarm(
          ctx,
          parsed.copy(
            nextTriggerAt = null,
            currentSnoozeCount = 0,
            originalScheduledAt = null
          )
        )
        return@AsyncFunction 0.0
      }

      val triggerAt = parsed.nextTriggerAt?.takeIf { it > nowMs + 1000L }
        ?: AlarmScheduler.computeNextTriggerAt(
          hour = parsed.hour,
          minute = parsed.minute,
          repeatDays = parsed.repeatDays,
          nowMs = nowMs
        )

      val saved = parsed.copy(
        nextTriggerAt = triggerAt,
        currentSnoozeCount = 0,
        originalScheduledAt = null
      )
      AlarmPrefsStore.upsertAlarm(ctx, saved)
      AlarmScheduler.scheduleExactAlarm(
        context = ctx,
        alarm = saved,
        triggerAtMs = triggerAt,
        isSnooze = false,
        originalScheduledAt = triggerAt,
        snoozeCount = 0
      )
      triggerAt.toDouble()
    }

    AsyncFunction("cancelAlarm") { alarmId: String ->
      if (alarmId.isBlank()) return@AsyncFunction
      AlarmScheduler.cancelAlarm(ctx, alarmId)
      AlarmPrefsStore.removeAlarm(ctx, alarmId)
    }

    AsyncFunction("syncAlarms") { alarmsJson: String ->
      val nowMs = System.currentTimeMillis()
      val arr = JSONArray(alarmsJson)
      val incoming = mutableListOf<NativeAlarmConfig>()
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        val cfg = NativeAlarmConfig.fromJson(obj)
        if (cfg.id.isNotBlank()) {
          incoming.add(cfg)
        }
      }

      val previousById = AlarmPrefsStore.getAllAlarms(ctx).associateBy { it.id }
      val incomingIds = incoming.map { it.id }.toSet()

      for (old in previousById.values) {
        if (!incomingIds.contains(old.id)) {
          AlarmScheduler.cancelAlarm(ctx, old.id)
        }
      }

      val resolved = incoming.map { cfg ->
        if (!cfg.enabled) {
          AlarmScheduler.cancelAlarm(ctx, cfg.id)
          cfg.copy(
            nextTriggerAt = null,
            currentSnoozeCount = 0,
            originalScheduledAt = null
          )
        } else {
          val prev = previousById[cfg.id]
          if (
            prev != null &&
            prev.enabled &&
            prev.currentSnoozeCount > 0 &&
            prev.originalScheduledAt != null &&
            prev.nextTriggerAt != null &&
            prev.nextTriggerAt > nowMs + 1000L
          ) {
            val kept = cfg.copy(
              nextTriggerAt = prev.nextTriggerAt,
              currentSnoozeCount = prev.currentSnoozeCount,
              originalScheduledAt = prev.originalScheduledAt
            )
            AlarmScheduler.scheduleExactAlarm(
              context = ctx,
              alarm = kept,
              triggerAtMs = prev.nextTriggerAt,
              isSnooze = true,
              originalScheduledAt = prev.originalScheduledAt,
              snoozeCount = prev.currentSnoozeCount
            )
            kept
          } else {
            val triggerAt = cfg.nextTriggerAt?.takeIf { it > nowMs + 1000L }
              ?: AlarmScheduler.computeNextTriggerAt(
                hour = cfg.hour,
                minute = cfg.minute,
                repeatDays = cfg.repeatDays,
                nowMs = nowMs
              )
            val fresh = cfg.copy(
              nextTriggerAt = triggerAt,
              currentSnoozeCount = 0,
              originalScheduledAt = null
            )
            AlarmScheduler.scheduleExactAlarm(
              context = ctx,
              alarm = fresh,
              triggerAtMs = triggerAt,
              isSnooze = false,
              originalScheduledAt = triggerAt,
              snoozeCount = 0
            )
            fresh
          }
        }
      }

      AlarmPrefsStore.replaceAllAlarms(ctx, resolved)
    }

    AsyncFunction("drainPendingEvents") {
      val drained = AlarmPrefsStore.drainPendingEvents(ctx)
      val arr = JSONArray()
      drained.forEach { arr.put(it.toJson()) }
      arr.toString()
    }

    AsyncFunction("previewAlarmScreen") { label: String, snoozeMinutes: Int, vibrate: Boolean ->
      val serviceIntent = Intent(ctx, AlarmForegroundService::class.java).apply {
        action = AlarmConstants.ACTION_START
        putExtra(AlarmConstants.EXTRA_ALARM_ID, "preview")
        putExtra(AlarmConstants.EXTRA_LABEL, label.ifBlank { "Dinacharya Alarm Preview" })
        putExtra(AlarmConstants.EXTRA_SCHEDULED_AT, System.currentTimeMillis())
        putExtra(AlarmConstants.EXTRA_IS_SNOZE, false)
        putExtra(AlarmConstants.EXTRA_SNOOZE_COUNT, 0)
        putExtra(AlarmConstants.EXTRA_SNOOZE_MINUTES, snoozeMinutes.coerceIn(1, 30))
        putExtra(AlarmConstants.EXTRA_MAX_SNOOZES, 1)
        putExtra(AlarmConstants.EXTRA_VIBRATE, vibrate)
        putExtra(AlarmConstants.EXTRA_IS_PREVIEW, true)
      }
      ContextCompat.startForegroundService(ctx, serviceIntent)
    }
  }

  private fun appDetailsIntent(): Intent {
    return Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
      data = Uri.parse("package:${ctx.packageName}")
    }
  }

  private fun openSettingsWithFallback(primary: Intent, fallback: Intent): Boolean {
    primary.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    return try {
      ctx.startActivity(primary)
      true
    } catch (_: Throwable) {
      try {
        fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        ctx.startActivity(fallback)
        true
      } catch (_: Throwable) {
        false
      }
    }
  }
}
