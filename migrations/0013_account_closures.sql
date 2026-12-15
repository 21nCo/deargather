CREATE TABLE `account_closure_files` (
	`closure_id` text NOT NULL,
	`path` text NOT NULL,
	`key` text NOT NULL,
	`bytes` integer NOT NULL,
	PRIMARY KEY(`closure_id`, `path`),
	FOREIGN KEY (`closure_id`) REFERENCES `account_closures`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `account_closure_links` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_account_closure_links_expires` ON `account_closure_links` (`expires_at`);--> statement-breakpoint
CREATE TABLE `account_closures` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`email` text NOT NULL,
	`state` text NOT NULL,
	`closed_at` integer,
	`expires_at` integer,
	`lease_id` text,
	`lease_until` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_account_closures_user` ON `account_closures` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_account_closures_email` ON `account_closures` (`email`);--> statement-breakpoint
CREATE INDEX `idx_account_closures_expires` ON `account_closures` (`expires_at`);