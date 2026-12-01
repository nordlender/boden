CREATE TABLE `order_sets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`set_id` integer NOT NULL,
	`quantity` integer NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`set_id`) REFERENCES `sets`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "order_sets_quantity_positive" CHECK("order_sets"."quantity" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `order_sets_order_set_unique` ON `order_sets` (`order_id`,`set_id`);--> statement-breakpoint
CREATE INDEX `order_sets_set_id_idx` ON `order_sets` (`set_id`);--> statement-breakpoint
DROP INDEX `order_items_order_item_unique`;--> statement-breakpoint
ALTER TABLE `order_items` ADD `order_set_id` integer REFERENCES order_sets(id) ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX `order_items_order_set_item_unique` ON `order_items` (`order_set_id`,`item_id`) WHERE "order_items"."order_set_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `order_items_order_item_unique` ON `order_items` (`order_id`,`item_id`) WHERE "order_items"."order_set_id" IS NULL;