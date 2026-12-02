-- Hand-ordered (#390). drizzle-kit's generated version recreated pickup_days
-- first and pickup_recurring_rules second, relying on PRAGMA foreign_keys=OFF.
-- That pragma is a no-op inside the migrator's transaction, so dropping the old
-- pickup_recurring_rules ran an implicit DELETE that cascaded through
-- pickup_days.recurring_rule_id and wiped every recurring pick-up day. Instead:
-- snapshot pickup_days, rebuild pickup_recurring_rules (the cascade empties the
-- recurring rows), then rebuild pickup_days from the snapshot.
CREATE TABLE `__pickup_days_backup` AS SELECT * FROM `pickup_days`;--> statement-breakpoint
CREATE TABLE `__new_pickup_recurring_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`created_by_user_id` text NOT NULL,
	`weekday` integer NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pickup_recurring_rules_weekday_valid" CHECK("__new_pickup_recurring_rules"."weekday" BETWEEN 0 AND 6),
	CONSTRAINT "pickup_recurring_rules_date_range_valid" CHECK("__new_pickup_recurring_rules"."end_date" >= "__new_pickup_recurring_rules"."start_date"),
	CONSTRAINT "pickup_recurring_rules_time_range_valid" CHECK("__new_pickup_recurring_rules"."end_time" > "__new_pickup_recurring_rules"."start_time")
);
--> statement-breakpoint
INSERT INTO `__new_pickup_recurring_rules`("id", "created_by_user_id", "weekday", "start_time", "end_time", "start_date", "end_date", "created_at") SELECT "id", "created_by_user_id", "weekday", "start_time", "end_time", "start_date", "end_date", "created_at" FROM `pickup_recurring_rules`;--> statement-breakpoint
DROP TABLE `pickup_recurring_rules`;--> statement-breakpoint
ALTER TABLE `__new_pickup_recurring_rules` RENAME TO `pickup_recurring_rules`;--> statement-breakpoint
CREATE INDEX `pickup_recurring_rules_created_by_user_id_idx` ON `pickup_recurring_rules` (`created_by_user_id`);--> statement-breakpoint
CREATE TABLE `__new_pickup_days` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`where` text,
	`user_id` text NOT NULL,
	`kind` text DEFAULT 'single' NOT NULL,
	`recurring_rule_id` integer,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recurring_rule_id`) REFERENCES `pickup_recurring_rules`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "pickup_days_kind_recurring_rule_consistent" CHECK(("__new_pickup_days"."kind" = 'recurring') = ("__new_pickup_days"."recurring_rule_id" IS NOT NULL)),
	CONSTRAINT "pickup_days_time_range_valid" CHECK("__new_pickup_days"."end_time" > "__new_pickup_days"."start_time")
);
--> statement-breakpoint
INSERT INTO `__new_pickup_days`("id", "date", "start_time", "end_time", "where", "user_id", "kind", "recurring_rule_id", "created_at") SELECT "id", "date", "start_time", "end_time", "where", "user_id", "kind", "recurring_rule_id", "created_at" FROM `__pickup_days_backup`;--> statement-breakpoint
DROP TABLE `pickup_days`;--> statement-breakpoint
DROP TABLE `__pickup_days_backup`;--> statement-breakpoint
ALTER TABLE `__new_pickup_days` RENAME TO `pickup_days`;--> statement-breakpoint
CREATE INDEX `pickup_days_date_idx` ON `pickup_days` (`date`);--> statement-breakpoint
CREATE INDEX `pickup_days_user_id_idx` ON `pickup_days` (`user_id`);--> statement-breakpoint
CREATE INDEX `pickup_days_recurring_rule_id_idx` ON `pickup_days` (`recurring_rule_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `pickup_days_single_user_date_time_unique` ON `pickup_days` (`user_id`,`date`,`start_time`,`end_time`) WHERE "pickup_days"."kind" = 'single';
