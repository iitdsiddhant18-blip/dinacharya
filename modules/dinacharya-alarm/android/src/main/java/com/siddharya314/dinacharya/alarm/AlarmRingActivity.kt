package com.siddharya314.dinacharya.alarm

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.window.OnBackInvokedDispatcher
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class AlarmRingActivity : Activity() {
  private val clockHandler = Handler(Looper.getMainLooper())
  private val timeFormat = SimpleDateFormat("h:mm a", Locale.getDefault())

  private lateinit var badgeView: TextView
  private lateinit var clockView: TextView
  private lateinit var labelView: TextView
  private lateinit var snoozeInfoView: TextView
  private lateinit var awakeButton: Button
  private lateinit var snoozeButton: Button

  private var alarmId: String = ""
  private var alarmLabel: String = "Alarm"
  private var scheduledAt: Long = 0L
  private var snoozeCount: Int = 0
  private var snoozeMinutes: Int = 5
  private var maxSnoozes: Int = 3
  private var isPreview: Boolean = false

  private val clockTicker = object : Runnable {
    override fun run() {
      clockView.text = timeFormat.format(Date())
      clockHandler.postDelayed(this, 1000L)
    }
  }

  private val closedReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context?, intent: Intent?) {
      if (!isFinishing) {
        finish()
      }
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
      setShowWhenLocked(true)
      setTurnScreenOn(true)
    } else {
      @Suppress("DEPRECATION")
      window.addFlags(
        WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
          WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
      )
    }

    window.addFlags(
      WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
        WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON
    )

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      onBackInvokedDispatcher.registerOnBackInvokedCallback(
        OnBackInvokedDispatcher.PRIORITY_DEFAULT
      ) {
        // Prevent accidental back gesture from silencing an un-dismissed alarm
      }
    }

    buildUi()
    applyIntentData(intent)

    ContextCompat.registerReceiver(
      this,
      closedReceiver,
      IntentFilter(AlarmConstants.ACTION_ALARM_CLOSED),
      ContextCompat.RECEIVER_NOT_EXPORTED
    )

    clockHandler.post(clockTicker)
  }

  override fun onNewIntent(intent: Intent?) {
    super.onNewIntent(intent)
    if (intent != null) {
      setIntent(intent)
      applyIntentData(intent)
    }
  }

  private fun applyIntentData(intent: Intent) {
    alarmId = intent.getStringExtra(AlarmConstants.EXTRA_ALARM_ID) ?: ""
    alarmLabel = intent.getStringExtra(AlarmConstants.EXTRA_LABEL) ?: "Alarm"
    scheduledAt = intent.getLongExtra(AlarmConstants.EXTRA_SCHEDULED_AT, System.currentTimeMillis())
    snoozeCount = intent.getIntExtra(AlarmConstants.EXTRA_SNOOZE_COUNT, 0)
    snoozeMinutes = intent.getIntExtra(AlarmConstants.EXTRA_SNOOZE_MINUTES, 5).coerceIn(1, 30)
    maxSnoozes = intent.getIntExtra(AlarmConstants.EXTRA_MAX_SNOOZES, 3).coerceIn(0, 10)
    isPreview = intent.getBooleanExtra(AlarmConstants.EXTRA_IS_PREVIEW, false)

    badgeView.text = if (isPreview) "ALARM PREVIEW" else "DINACHARYA ALARM"
    labelView.text = alarmLabel
    clockView.text = timeFormat.format(Date())

    if (snoozeCount > 0) {
      snoozeInfoView.visibility = View.VISIBLE
      snoozeInfoView.text = "Snooze $snoozeCount of $maxSnoozes"
    } else {
      snoozeInfoView.visibility = View.GONE
    }

    if (snoozeCount < maxSnoozes) {
      snoozeButton.visibility = View.VISIBLE
      snoozeButton.text = "Snooze $snoozeMinutes min"
    } else {
      snoozeButton.visibility = View.GONE
    }
  }

  private fun buildUi() {
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setBackgroundColor(Color.parseColor("#171C15"))
      val horizPad = dpToPx(28)
      val vertPad = dpToPx(40)
      setPadding(horizPad, vertPad, horizPad, vertPad)
      layoutParams = LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.MATCH_PARENT
      )
    }

    badgeView = TextView(this).apply {
      setTextColor(Color.parseColor("#D5CBB8"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      letterSpacing = 0.15f
      gravity = Gravity.CENTER
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#2A3127"))
        cornerRadius = dpToPx(999).toFloat()
      }
      setPadding(dpToPx(16), dpToPx(8), dpToPx(16), dpToPx(8))
    }
    root.addView(
      badgeView,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      ).apply { bottomMargin = dpToPx(24) }
    )

    clockView = TextView(this).apply {
      setTextColor(Color.parseColor("#ECE9DD"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 68f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
    }
    root.addView(
      clockView,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      ).apply { bottomMargin = dpToPx(12) }
    )

    labelView = TextView(this).apply {
      setTextColor(Color.parseColor("#F5F3EC"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 24f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
    }
    root.addView(
      labelView,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      ).apply { bottomMargin = dpToPx(14) }
    )

    snoozeInfoView = TextView(this).apply {
      setTextColor(Color.parseColor("#FF9A76"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      gravity = Gravity.CENTER
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#2A3127"))
        cornerRadius = dpToPx(999).toFloat()
      }
      setPadding(dpToPx(14), dpToPx(6), dpToPx(14), dpToPx(6))
      visibility = View.GONE
    }
    root.addView(
      snoozeInfoView,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT,
        LinearLayout.LayoutParams.WRAP_CONTENT
      ).apply { bottomMargin = dpToPx(36) }
    )

    awakeButton = Button(this).apply {
      text = "I'm Awake"
      isAllCaps = false
      setTextColor(Color.parseColor("#FFFFFF"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#FF5D22"))
        cornerRadius = dpToPx(32).toFloat()
      }
      setOnClickListener {
        sendServiceAction(AlarmConstants.ACTION_DISMISS)
        finish()
      }
    }
    root.addView(
      awakeButton,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        dpToPx(64)
      ).apply {
        topMargin = dpToPx(16)
        bottomMargin = dpToPx(14)
      }
    )

    snoozeButton = Button(this).apply {
      text = "Snooze 5 min"
      isAllCaps = false
      setTextColor(Color.parseColor("#ECE9DD"))
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
      typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
      background = GradientDrawable().apply {
        setColor(Color.parseColor("#2A3127"))
        cornerRadius = dpToPx(28).toFloat()
      }
      setOnClickListener {
        sendServiceAction(AlarmConstants.ACTION_SNOOZE)
        finish()
      }
    }
    root.addView(
      snoozeButton,
      LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT,
        dpToPx(56)
      )
    )

    setContentView(root)
  }

  private fun sendServiceAction(actionName: String) {
    val serviceIntent = Intent(this, AlarmForegroundService::class.java).apply {
      action = actionName
      putExtra(AlarmConstants.EXTRA_ALARM_ID, alarmId)
      putExtra(AlarmConstants.EXTRA_LABEL, alarmLabel)
      putExtra(AlarmConstants.EXTRA_SCHEDULED_AT, scheduledAt)
      putExtra(AlarmConstants.EXTRA_SNOOZE_COUNT, snoozeCount)
      putExtra(AlarmConstants.EXTRA_SNOOZE_MINUTES, snoozeMinutes)
      putExtra(AlarmConstants.EXTRA_MAX_SNOOZES, maxSnoozes)
      putExtra(AlarmConstants.EXTRA_IS_PREVIEW, isPreview)
    }
    startService(serviceIntent)
  }

  @Suppress("DEPRECATION")
  override fun onBackPressed() {
    // Keep ring screen active until user explicitly taps I'm Awake or Snooze
  }

  override fun onDestroy() {
    clockHandler.removeCallbacks(clockTicker)
    try {
      unregisterReceiver(closedReceiver)
    } catch (_: Throwable) {
      // Already unregistered cleanly
    }
    super.onDestroy()
  }

  private fun dpToPx(dp: Int): Int {
    return (dp * resources.displayMetrics.density).toInt()
  }
}
