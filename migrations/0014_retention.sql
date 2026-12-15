CREATE TABLE `host_activity` (
	`user_id` text PRIMARY KEY NOT NULL,
	`last_sign_in_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `authfn_users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `invitations` ADD `retention_warning_for` integer;--> statement-breakpoint
ALTER TABLE `invitations` ADD `retention_warned_at` integer;--> statement-breakpoint
ALTER TABLE `invitations` ADD `retention_warning_claimed_at` integer;--> statement-breakpoint
-- Existing hosts: the latest session they started, else when the account was created.
INSERT OR IGNORE INTO `host_activity` (`user_id`, `last_sign_in_at`)
SELECT u.`id`, MAX(u.`created_at`, COALESCE((SELECT MAX(s.`created_at`) FROM `authfn_sessions` s WHERE s.`user_id` = u.`id`), 0)) FROM `authfn_users` u;
