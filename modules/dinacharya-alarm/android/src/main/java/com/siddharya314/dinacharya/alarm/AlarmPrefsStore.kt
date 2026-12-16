package com.siddharya314.dinacharya.alarm

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray

object AlarmPrefsStore {
  private const val MAX_QUEUED_EVENTS = 500

  private fun prefsOrNull(context: Context): SharedPreferences? {
    return try {
      context.applicationContext.getSharedPreferences(
        AlarmConstants.PREFS_NAME,
        Context.MODE_PRIVATE
      )
    } catch (_: Throwable) {
      null
    }
  }

  @Synchronized
  fun getAllAlarms(context: Context): List<NativeAlarmConfig> {
    val prefs = prefsOrNull(context) ?: return emptyList()
    val raw = prefs.getString(AlarmConstants.KEY_ALARMS, null) ?: return emptyList()
    return try {
      val arr = JSONArray(raw)
      val list = mutableListOf<NativeAlarmConfig>()
      for (i in 0 until arr.length()) {
        val item = arr.optJSONObject(i) ?: continue
        val parsed = NativeAlarmConfig.fromJson(item)
        if (parsed.id.isNotBlank()) {
          list.add(parsed)
        }
      }
      list
    } catch (_: Throwable) {
      emptyList()
    }
  }

  @Synchronized
  fun getAlarm(context: Context, alarmId: String): NativeAlarmConfig? {
    return getAllAlarms(context).firstOrNull { it.id == alarmId }
  }

  @Synchronized
  fun upsertAlarm(context: Context, alarm: NativeAlarmConfig) {
    val current = getAllAlarms(context).toMutableList()
    val idx = current.indexOfFirst { it.id == alarm.id }
    if (idx >= 0) {
      current[idx] = alarm
    } else {
      current.add(alarm)
    }
    replaceAllAlarms(context, current)
  }

  @Synchronized
  fun replaceAllAlarms(context: Context, alarms: List<NativeAlarmConfig>) {
    val prefs = prefsOrNull(context) ?: return
    val arr = JSONArray()
    alarms.forEach { arr.put(it.toJson()) }
    prefs.edit().putString(AlarmConstants.KEY_ALARMS, arr.toString()).commit()
  }

  @Synchronized
  fun removeAlarm(context: Context, alarmId: String) {
    val remaining = getAllAlarms(context).filter { it.id != alarmId }
    replaceAllAlarms(context, remaining)
  }

  @Synchronized
  fun appendEvent(context: Context, event: NativeAlarmEvent) {
    val prefs = prefsOrNull(context) ?: return
    val existing = readEventsInternal(prefs).toMutableList()
    existing.add(event)
    val capped = if (existing.size > MAX_QUEUED_EVENTS) {
      existing.takeLast(MAX_QUEUED_EVENTS)
    } else {
      existing
    }
    val arr = JSONArray()
    capped.forEach { arr.put(it.toJson()) }
    prefs.edit().putString(AlarmConstants.KEY_PENDING_EVENTS, arr.toString()).commit()
  }

  @Synchronized
  fun drainPendingEvents(context: Context): List<NativeAlarmEvent> {
    val prefs = prefsOrNull(context) ?: return emptyList()
    val drained = readEventsInternal(prefs)
    if (drained.isNotEmpty()) {
      prefs.edit().putString(AlarmConstants.KEY_PENDING_EVENTS, "[]").commit()
    }
    return drained
  }

  private fun readEventsInternal(prefs: SharedPreferences): List<NativeAlarmEvent> {
    val raw = prefs.getString(AlarmConstants.KEY_PENDING_EVENTS, null) ?: return emptyList()
    return try {
      val arr = JSONArray(raw)
      val out = mutableListOf<NativeAlarmEvent>()
      for (i in 0 until arr.length()) {
        val obj = arr.optJSONObject(i) ?: continue
        out.add(NativeAlarmEvent.fromJson(obj))
      }
      out
    } catch (_: Throwable) {
      emptyList()
    }
  }
}
