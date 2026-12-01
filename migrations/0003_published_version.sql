ALTER TABLE `invitations` ADD `published_version` integer;--> statement-breakpoint
-- Invitations published before this column existed: publishing set updated_at = published_at,
-- so a draft not edited since then is exactly the published version.
UPDATE `invitations` SET `published_version` = `updated_at` WHERE `published_at` IS NOT NULL AND `updated_at` <= `published_at`;
