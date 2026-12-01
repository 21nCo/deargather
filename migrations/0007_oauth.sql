CREATE TABLE `authfn_api_keys` (
	`created_at` integer NOT NULL,
	`expires_at` integer,
	`id` text PRIMARY KEY NOT NULL,
	`last_used_at` integer,
	`metadata` text,
	`name` text,
	`revoked_at` integer,
	`scopes` text,
	`secret_hash` text NOT NULL,
	`updated_at` integer NOT NULL,
	`user_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_authfn_api_keys_secret_hash` ON `authfn_api_keys` (`secret_hash`);--> statement-breakpoint
CREATE INDEX `idx_authfn_api_keys_user_id_created_at` ON `authfn_api_keys` (`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `oauth_clients` (
	`id` text PRIMARY KEY NOT NULL,
	`metadata` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `oauth_codes` (
	`code_hash` text PRIMARY KEY NOT NULL,
	`client_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`redirect_uri` text NOT NULL,
	`code_challenge` text NOT NULL,
	`client_name` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `authfn_users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `oauth_grants` (
	`id` text PRIMARY KEY NOT NULL,
	`owner_id` text NOT NULL,
	`client_id` text NOT NULL,
	`client_name` text NOT NULL,
	`refresh_key_id` text NOT NULL,
	`access_key_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`refreshed_at` integer NOT NULL,
	FOREIGN KEY (`owner_id`) REFERENCES `authfn_users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_oauth_grants_owner` ON `oauth_grants` (`owner_id`);