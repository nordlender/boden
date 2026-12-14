PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_orders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_code` text NOT NULL,
	`user_id` text NOT NULL,
	`status` text DEFAULT 'requested' NOT NULL,
	`from_date` text NOT NULL,
	`to_date` text NOT NULL,
	`note` text,
	`contact_name` text DEFAULT '' NOT NULL,
	`contact_email` text DEFAULT '' NOT NULL,
	`contact_mobile` text,
	`has_unpaid_fees` integer,
	`user_is_member` integer,
	`confirmed_by_user_id` text,
	`returned_by_user_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`accepted_at` integer,
	`activated_at` integer,
	`returned_at` integer,
	`rejected_at` integer,
	`rejected_reason` text,
	`cancelled_at` integer,
	`disclaimer_accepted_at` integer,
	`pickup_time` text NOT NULL,
	`return_time` text NOT NULL,
	`pickup_day_id` integer,
	`return_day_id` integer,
	`cart_id` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`confirmed_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`returned_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pickup_day_id`) REFERENCES `pickup_days`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`return_day_id`) REFERENCES `pickup_days`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "order_date_range_valid" CHECK("__new_orders"."to_date" >= "__new_orders"."from_date"),
	CONSTRAINT "orders_time_format" CHECK(("__new_orders"."pickup_time" GLOB '[01][0-9]:[0-5][0-9]' OR "__new_orders"."pickup_time" GLOB '2[0-3]:[0-5][0-9]') AND ("__new_orders"."return_time" GLOB '[01][0-9]:[0-5][0-9]' OR "__new_orders"."return_time" GLOB '2[0-3]:[0-5][0-9]')),
	CONSTRAINT "orders_return_after_pickup" CHECK("__new_orders"."to_date" > "__new_orders"."from_date" OR "__new_orders"."return_time" > "__new_orders"."pickup_time")
);
--> statement-breakpoint
-- Hand-edited: the new pickup_time/return_time columns don't exist in the old
-- table yet, so existing dev orders get placeholder times (no production db).
INSERT INTO `__new_orders`("id", "order_code", "user_id", "status", "from_date", "to_date", "note", "contact_name", "contact_email", "contact_mobile", "has_unpaid_fees", "user_is_member", "confirmed_by_user_id", "returned_by_user_id", "created_at", "accepted_at", "activated_at", "returned_at", "rejected_at", "rejected_reason", "cancelled_at", "disclaimer_accepted_at", "pickup_time", "return_time", "cart_id") SELECT "id", "order_code", "user_id", "status", "from_date", "to_date", "note", "contact_name", "contact_email", "contact_mobile", "has_unpaid_fees", "user_is_member", "confirmed_by_user_id", "returned_by_user_id", "created_at", "accepted_at", "activated_at", "returned_at", "rejected_at", "rejected_reason", "cancelled_at", "disclaimer_accepted_at", '18:00', '18:15', "cart_id" FROM `orders`;--> statement-breakpoint
-- Hand-edited: drizzle's migrator runs inside a transaction, where the
-- PRAGMA foreign_keys=OFF above is a no-op, so dropping `orders` cascades to
-- `order_items` (ON DELETE cascade). Keep a copy of the lines across the
-- rebuild and put them back once the new `orders` has the same ids. The
-- DELETE makes the restore work either way: run with foreign keys really off
-- (e.g. the sqlite3 CLI), the drop leaves `order_items` untouched and the
-- copy would otherwise collide with the rows still there.
CREATE TABLE `__order_items_backup` AS SELECT * FROM `order_items`;--> statement-breakpoint
DROP TABLE `orders`;--> statement-breakpoint
ALTER TABLE `__new_orders` RENAME TO `orders`;--> statement-breakpoint
DELETE FROM `order_items`;--> statement-breakpoint
INSERT INTO `order_items` SELECT * FROM `__order_items_backup`;--> statement-breakpoint
DROP TABLE `__order_items_backup`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `orders_order_code_unique` ON `orders` (`order_code`);--> statement-breakpoint
CREATE INDEX `orders_user_id_idx` ON `orders` (`user_id`);--> statement-breakpoint
CREATE INDEX `orders_status_idx` ON `orders` (`status`);--> statement-breakpoint
CREATE INDEX `orders_pickup_day_id_idx` ON `orders` (`pickup_day_id`);--> statement-breakpoint
CREATE INDEX `orders_return_day_id_idx` ON `orders` (`return_day_id`);--> statement-breakpoint
CREATE INDEX `orders_date_range_idx` ON `orders` (`from_date`,`to_date`);--> statement-breakpoint
CREATE UNIQUE INDEX `orders_cart_id_unique` ON `orders` (`cart_id`);