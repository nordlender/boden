ALTER TABLE `pickup_days` ADD `created_by_user_id` text REFERENCES users(id);--> statement-breakpoint
CREATE INDEX `pickup_days_created_by_user_id_idx` ON `pickup_days` (`created_by_user_id`);