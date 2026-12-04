-- Sets are now called kits: `sets` -> `kits`, `set_items` -> `kit_components`
-- (its `set_id` -> `kit_id`). The tables are rebuilt rather than ALTERed so
-- the CHECK constraint and every index carry the new names too. Rows keep
-- their ids. set_items is dropped before sets, so no foreign key ever points
-- at a missing row.
CREATE TABLE `kits` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`label` text,
	`image_url` text,
	`archived` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `kits` (`id`, `product_id`, `slug`, `name`, `label`, `image_url`, `archived`, `created_at`)
	SELECT `id`, `product_id`, `slug`, `name`, `label`, `image_url`, `archived`, `created_at` FROM `sets`;
--> statement-breakpoint
CREATE TABLE `kit_components` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kit_id` integer NOT NULL,
	`item_id` integer NOT NULL,
	`quantity` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`kit_id`) REFERENCES `kits`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "kit_components_quantity_positive" CHECK("kit_components"."quantity" > 0)
);
--> statement-breakpoint
INSERT INTO `kit_components` (`id`, `kit_id`, `item_id`, `quantity`)
	SELECT `id`, `set_id`, `item_id`, `quantity` FROM `set_items`;
--> statement-breakpoint
DROP TABLE `set_items`;
--> statement-breakpoint
DROP TABLE `sets`;
--> statement-breakpoint
CREATE UNIQUE INDEX `kits_slug_unique` ON `kits` (`slug`);
--> statement-breakpoint
CREATE INDEX `kits_product_id_idx` ON `kits` (`product_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `kit_components_kit_item_unique` ON `kit_components` (`kit_id`,`item_id`);
--> statement-breakpoint
CREATE INDEX `kit_components_kit_id_idx` ON `kit_components` (`kit_id`);
--> statement-breakpoint
CREATE INDEX `kit_components_item_id_idx` ON `kit_components` (`item_id`);
