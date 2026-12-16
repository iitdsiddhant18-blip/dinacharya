CREATE TABLE `alarm_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`alarm_id` text,
	`alarm_label` text NOT NULL,
	`date_key` text NOT NULL,
	`scheduled_at` integer NOT NULL,
	`first_fired_at` integer,
	`snooze_count` integer DEFAULT 0 NOT NULL,
	`snooze_timestamps_json` text DEFAULT '[]' NOT NULL,
	`dismissed_at` integer,
	`wake_delay_minutes` integer,
	`status` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`alarm_id`) REFERENCES `alarms`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_alarm_logs_date_key` ON `alarm_logs` (`date_key`);--> statement-breakpoint
CREATE INDEX `idx_alarm_logs_alarm_scheduled` ON `alarm_logs` (`alarm_id`,`scheduled_at`);--> statement-breakpoint
CREATE TABLE `alarms` (
	`id` text PRIMARY KEY NOT NULL,
	`label` text DEFAULT 'Alarm' NOT NULL,
	`hour` integer NOT NULL,
	`minute` integer NOT NULL,
	`repeat_days_json` text DEFAULT '[]' NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`snooze_minutes` integer DEFAULT 5 NOT NULL,
	`max_snoozes` integer DEFAULT 3 NOT NULL,
	`vibrate` integer DEFAULT true NOT NULL,
	`sound_key` text DEFAULT 'default' NOT NULL,
	`next_trigger_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
