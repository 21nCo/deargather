CREATE TABLE `media_files` (
	`key` text PRIMARY KEY NOT NULL,
	`invitation_id` text NOT NULL,
	`bytes` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_media_files_invitation` ON `media_files` (`invitation_id`,`created_at`);