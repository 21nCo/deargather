-- Rolling back the DGR-5 release recreated DearGather's pre-provider OAuth tables (oauth_clients,
-- oauth_codes, oauth_grants) empty, after 0011 had dropped them. This drops them again, but only
-- while they are empty: if the older code stored a connection in them meanwhile, the check below
-- fails with "CHECK constraint failed: old_oauth_tables_empty" before anything is dropped, so those
-- connections are revoked deliberately (as 0011 did) before the tables go.
-- Where 0011 dropped them and nothing recreated them, they are created empty first, so the check
-- and the drops run the same way on every database.
-- Order on a database where 0011 is already applied and a Worker from before 0011 still serves
-- (production after the rollback): deploy the new Worker first, then apply this migration. The
-- older Worker reads oauth_grants for the connected-apps page, which fails once the table is gone.
CREATE TABLE IF NOT EXISTS `oauth_clients` (`id` text PRIMARY KEY NOT NULL);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `oauth_codes` (`code_hash` text PRIMARY KEY NOT NULL);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `oauth_grants` (`id` text PRIMARY KEY NOT NULL);--> statement-breakpoint
CREATE TABLE `old_oauth_tables_check` (
	`rows` integer NOT NULL,
	CONSTRAINT `old_oauth_tables_empty` CHECK (`rows` = 0)
);--> statement-breakpoint
INSERT INTO `old_oauth_tables_check` (`rows`)
	SELECT (SELECT count(*) FROM `oauth_clients`) + (SELECT count(*) FROM `oauth_codes`) + (SELECT count(*) FROM `oauth_grants`);--> statement-breakpoint
DROP TABLE `old_oauth_tables_check`;--> statement-breakpoint
DROP TABLE `oauth_grants`;--> statement-breakpoint
DROP TABLE `oauth_codes`;--> statement-breakpoint
DROP TABLE `oauth_clients`;
