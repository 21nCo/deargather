CREATE TABLE `rsvps` (
	`id` text PRIMARY KEY NOT NULL,
	`invitation_id` text NOT NULL,
	`phone` text NOT NULL,
	`name` text NOT NULL,
	`events` text NOT NULL,
	`meal` text,
	`message` text,
	`edit_token_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`invitation_id`) REFERENCES `invitations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_rsvps_invitation_phone` ON `rsvps` (`invitation_id`,`phone`);--> statement-breakpoint
CREATE INDEX `idx_rsvps_invitation_updated` ON `rsvps` (`invitation_id`,`updated_at`);