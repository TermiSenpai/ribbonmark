ALTER TABLE `chapters` ADD `pages` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `works` ADD `reading_direction` text DEFAULT 'ltr' NOT NULL;--> statement-breakpoint
UPDATE `works` SET `reading_direction` = 'rtl' WHERE `kind` = 'manga';--> statement-breakpoint
UPDATE `works` SET `reading_profile` = 'paged' WHERE `reading_profile` = 'flow' AND `kind` IN ('manga', 'comic', 'artbook', 'magazine');--> statement-breakpoint
UPDATE `works` SET `reading_profile` = 'strip' WHERE `reading_profile` = 'flow' AND `kind` = 'webtoon';--> statement-breakpoint
UPDATE `chapters` SET `indexed_revision` = 0;
