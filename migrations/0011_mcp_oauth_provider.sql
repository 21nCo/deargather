-- MCP OAuth moves to @authfn/oauth-provider. Existing OAuth connections are revoked, not migrated
-- (owner decision, DGR-5): every access and refresh token DearGather issued to a connected app is
-- revoked, its pending codes deleted, and the old client, code and grant tables dropped. Connected
-- apps get 401 on their next call, register again and the host approves them again. Personal
-- agent tokens (API keys of kind "token") are untouched.
UPDATE `authfn_api_keys` SET `revoked_at` = CAST(strftime('%s', 'now') AS INTEGER) * 1000
	WHERE json_extract(`metadata`, '$.kind') IN ('access', 'refresh') AND `revoked_at` IS NULL;--> statement-breakpoint
DELETE FROM `oauth_codes`;--> statement-breakpoint
DELETE FROM `oauth_grants`;--> statement-breakpoint
DELETE FROM `oauth_clients`;--> statement-breakpoint
CREATE TABLE `authfn_oauth_provider_clients` (
	`created_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`redirect_uris` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `authfn_oauth_provider_codes` (
	`claim_id` text,
	`client_id` text NOT NULL,
	`code_challenge` text NOT NULL,
	`code_hash` text NOT NULL,
	`consumed_at` integer,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`grant_id` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`redirect_uri` text NOT NULL,
	`resource` text NOT NULL,
	`scopes` text NOT NULL,
	`user_id` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_authfn_oauth_provider_codes_code_hash` ON `authfn_oauth_provider_codes` (`code_hash`);--> statement-breakpoint
CREATE TABLE `authfn_oauth_provider_consents` (
	`client_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`generation` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`resource` text NOT NULL,
	`scopes` text NOT NULL,
	`user_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_authfn_oauth_provider_consents_user_id` ON `authfn_oauth_provider_consents` (`user_id`);--> statement-breakpoint
CREATE TABLE `authfn_oauth_provider_device_codes` (
	`claim_id` text,
	`client_id` text NOT NULL,
	`consumed_at` integer,
	`created_at` integer NOT NULL,
	`decided_at` integer,
	`decision` text,
	`decision_claim_id` text,
	`device_code_hash` text NOT NULL,
	`expires_at` integer NOT NULL,
	`grant_id` text,
	`id` text PRIMARY KEY NOT NULL,
	`interval` integer NOT NULL,
	`poll_claim` text NOT NULL,
	`prune_key` text NOT NULL,
	`resource` text NOT NULL,
	`scopes` text NOT NULL,
	`user_code_hash` text NOT NULL,
	`user_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_authfn_oauth_provider_device_codes_device_code_hash` ON `authfn_oauth_provider_device_codes` (`device_code_hash`);--> statement-breakpoint
CREATE INDEX `idx_authfn_oauth_provider_device_codes_prune_key` ON `authfn_oauth_provider_device_codes` (`prune_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_authfn_oauth_provider_device_codes_user_code_hash` ON `authfn_oauth_provider_device_codes` (`user_code_hash`);--> statement-breakpoint
CREATE TABLE `authfn_oauth_provider_disconnects` (
	`client_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`generation` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`resource` text NOT NULL,
	`updated_at` integer NOT NULL,
	`user_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_authfn_oauth_provider_disconnects_user_id` ON `authfn_oauth_provider_disconnects` (`user_id`);--> statement-breakpoint
CREATE TABLE `authfn_oauth_provider_document_clients` (
	`claim_id` text NOT NULL,
	`fetched_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`redirect_uris` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `authfn_oauth_provider_grants` (
	`claim_id` text,
	`client_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`resource` text NOT NULL,
	`revoked_at` integer,
	`revoked_reason` text,
	`scopes` text NOT NULL,
	`updated_at` integer NOT NULL,
	`user_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_authfn_oauth_provider_grants_user_id` ON `authfn_oauth_provider_grants` (`user_id`);--> statement-breakpoint
CREATE TABLE `authfn_oauth_provider_registration_events` (
	`created_at` integer NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`ip_key` text NOT NULL,
	`kind` text NOT NULL,
	`window_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_authfn_oauth_provider_registration_events_window` ON `authfn_oauth_provider_registration_events` (`kind`,`window_id`);--> statement-breakpoint
CREATE TABLE `authfn_oauth_provider_tokens` (
	`claim_id` text,
	`client_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`grant_id` text NOT NULL,
	`id` text PRIMARY KEY NOT NULL,
	`issuing_claim_id` text NOT NULL,
	`kind` text NOT NULL,
	`resource` text NOT NULL,
	`revoked_at` integer,
	`rotated_at` integer,
	`scopes` text NOT NULL,
	`source_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`user_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_authfn_oauth_provider_tokens_grant_id` ON `authfn_oauth_provider_tokens` (`grant_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `idx_authfn_oauth_provider_tokens_token_hash` ON `authfn_oauth_provider_tokens` (`token_hash`);--> statement-breakpoint
DROP TABLE `oauth_clients`;--> statement-breakpoint
DROP TABLE `oauth_codes`;--> statement-breakpoint
DROP TABLE `oauth_grants`;