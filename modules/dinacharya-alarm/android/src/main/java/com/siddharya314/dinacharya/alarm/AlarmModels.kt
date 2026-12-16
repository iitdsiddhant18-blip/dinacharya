package com.siddharya314.dinacharya.alarm

import org.json.JSONArray
import org.json.JSONObject

object AlarmConstants {
  const val PREFS_NAME = "dinacharya_native_alarms_v1"
  const val KEY_ALARMS = "alarms_json"
  const val KEY_PENDING_EVENTS = "pending_events_json"

  const val CHANNEL_ID = "dinacharya_native_alarm_v1"
  const val NOTIFICATION_ID = 90421
  const val AUTO_STOP_TIMEOUT_MS = 10 * 60 * 1000L

  const val ACTION_START = "com.siddharya314.dinacharya.alarm.ACTION_START"
  const val ACTION_SNOOZE = "com.siddharya314.dinacharya.alarm.ACTION_SNOOZE"
  const val ACTION_DISMISS = "com.siddharya314.dinacharya.alarm.ACTION_DISMISS"
  const val ACTION_STOP = "com.siddharya314.dinacharya.alarm.ACTION_STOP"
  const val ACTION_ALARM_CLOSED = "com.siddharya314.dinacharya.alarm.ACTION_ALARM_CLOSED"

  const val EXTRA_ALARM_ID = "extra_alarm_id"
  const val EXTRA_LABEL = "extra_label"
  const val EXTRA_SCHEDULED_AT = "extra_scheduled_at"
  const val EXTRA_IS_SNOZE = "extra_is_snooze"
  const val EXTRA_SNOOZE_COUNT = "extra_snooze_count"
  const val EXTRA_SNOOZE_MINUTES = "extra_snooze_minutes"
  const val EXTRA_MAX_SNOOZES = "extra_max_snoozes"
  const val EXTRA_VIBRATE = "extra_vibrate"
  const val EXTRA_IS_PREVIEW = "extra_is_preview"
}

data class NativeAlarmConfig(
  val id: String,
  val label: String,
  val hour: Int,
  val minute: Int,
  val repeatDays: List<Int>,
  val enabled: Boolean,
  val snoozeMinutes: Int,
  val maxSnoozes: Int,
  val vibrate: Boolean,
  val soundKey: String,
  val nextTriggerAt: Long?,
  val currentSnoozeCount: Int = 0,
  val originalScheduledAt: Long? = null
) {
  fun toJson(): JSONObject {
    val obj = JSONObject()
    obj.put("id", id)
    obj.put("label", label)
    obj.put("hour", hour)
    obj.put("minute", minute)
    val daysArr = JSONArray()
    repeatDays.forEach { daysArr.put(it) }
    obj.put("repeatDays", daysArr)
    obj.put("enabled", enabled)
    obj.put("snoozeMinutes", snoozeMinutes)
    obj.put("maxSnoozes", maxSnoozes)
    obj.put("vibrate", vibrate)
    obj.put("soundKey", soundKey)
    if (nextTriggerAt != null) {
      obj.put("nextTriggerAt", nextTriggerAt)
    } else {
      obj.put("nextTriggerAt", JSONObject.NULL)
    }
    obj.put("currentSnoozeCount", currentSnoozeCount)
    if (originalScheduledAt != null) {
      obj.put("originalScheduledAt", originalScheduledAt)
    } else {
      obj.put("originalScheduledAt", JSONObject.NULL)
    }
    return obj
  }

  companion object {
    fun fromJson(obj: JSONObject): NativeAlarmConfig {
      val daysArr = obj.optJSONArray("repeatDays") ?: JSONArray()
      val daysSet = mutableSetOf<Int>()
      for (i in 0 until daysArr.length()) {
        val d = daysArr.optInt(i, -1)
        if (d in 0..6) {
          daysSet.add(d)
        }
      }
      val nextTriggerAt = if (obj.isNull("nextTriggerAt")) {
        null
      } else {
        obj.optLong("nextTriggerAt", 0L).takeIf { it > 0L }
      }
      val originalScheduledAt = if (obj.isNull("originalScheduledAt")) {
        null
      } else {
        obj.optLong("originalScheduledAt", 0L).takeIf { it > 0L }
      }

      return NativeAlarmConfig(
        id = obj.optString("id", ""),
        label = obj.optString("label", "Alarm").ifBlank { "Alarm" },
        hour = obj.optInt("hour", 7).coerceIn(0, 23),
        minute = obj.optInt("minute", 0).coerceIn(0, 59),
        repeatDays = daysSet.sorted(),
        enabled = obj.optBoolean("enabled", true),
        snoozeMinutes = obj.optInt("snoozeMinutes", 5).coerceIn(1, 30),
        maxSnoozes = obj.optInt("maxSnoozes", 3).coerceIn(0, 10),
        vibrate = obj.optBoolean("vibrate", true),
        soundKey = obj.optString("soundKey", "default").ifBlank { "default" },
        nextTriggerAt = nextTriggerAt,
        currentSnoozeCount = obj.optInt("currentSnoozeCount", 0).coerceAtLeast(0),
        originalScheduledAt = originalScheduledAt
      )
    }
  }
}

data class NativeAlarmEvent(
  val eventId: String,
  val alarmId: String,
  val alarmLabel: String,
  val eventType: String,
  val scheduledAt: Long,
  val eventAt: Long,
  val snoozeCount: Int
) {
  fun toJson(): JSONObject {
    val obj = JSONObject()
    obj.put("eventId", eventId)
    obj.put("alarmId", alarmId)
    obj.put("alarmLabel", alarmLabel)
    obj.put("eventType", eventType)
    obj.put("scheduledAt", scheduledAt)
    obj.put("eventAt", eventAt)
    obj.put("snoozeCount", snoozeCount)
    return obj
  }

  companion object {
    fun fromJson(obj: JSONObject): NativeAlarmEvent {
      return NativeAlarmEvent(
        eventId = obj.optString("eventId", ""),
        alarmId = obj.optString("alarmId", ""),
        alarmLabel = obj.optString("alarmLabel", "Alarm"),
        eventType = obj.optString("eventType", "FIRED"),
        scheduledAt = obj.optLong("scheduledAt", 0L),
        eventAt = obj.optLong("eventAt", 0L),
        snoozeCount = obj.optInt("snoozeCount", 0).coerceAtLeast(0)
      )
    }
  }
}
