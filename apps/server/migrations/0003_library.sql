CREATE TABLE `chapter_media` (
	`chapter_id` text NOT NULL,
	`position` integer NOT NULL,
	`block_id` text NOT NULL,
	`kind` text NOT NULL,
	`asset_id` text NOT NULL,
	`poster_id` text,
	`title` text NOT NULL,
	`width` integer,
	`height` integer,
	`progress` real NOT NULL,
	`spoiler` integer NOT NULL,
	PRIMARY KEY(`chapter_id`, `position`),
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `list_works` (
	`list_id` text NOT NULL,
	`work_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`list_id`, `work_id`),
	FOREIGN KEY (`list_id`) REFERENCES `lists`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `lists` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`rules` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `lists_by_user` ON `lists` (`user_id`);--> statement-breakpoint
CREATE TABLE `preferences` (
	`user_id` text PRIMARY KEY NOT NULL,
	`values` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `search_blocks` (
	`id` integer PRIMARY KEY NOT NULL,
	`chapter_id` text NOT NULL,
	`block_id` text NOT NULL,
	`type` text NOT NULL,
	`progress` real NOT NULL,
	`title` text NOT NULL,
	`text` text NOT NULL,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `search_blocks_by_chapter` ON `search_blocks` (`chapter_id`);--> statement-breakpoint
CREATE TABLE `work_states` (
	`user_id` text NOT NULL,
	`work_id` text NOT NULL,
	`state` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `work_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `chapters` ADD `indexed_revision` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `works` ADD `original_title` text;--> statement-breakpoint
ALTER TABLE `works` ADD `series` text;--> statement-breakpoint
ALTER TABLE `works` ADD `series_number` real;--> statement-breakpoint
ALTER TABLE `works` ADD `year` integer;--> statement-breakpoint
ALTER TABLE `works` ADD `age_rating` text;--> statement-breakpoint
CREATE VIRTUAL TABLE `search_index` USING fts5(`title`, `text`, content='search_blocks', content_rowid='id', tokenize='unicode61 remove_diacritics 2');--> statement-breakpoint
CREATE TRIGGER `search_blocks_insert` AFTER INSERT ON `search_blocks` BEGIN
	INSERT INTO `search_index`(`rowid`, `title`, `text`) VALUES (new.`id`, new.`title`, new.`text`);
END;--> statement-breakpoint
CREATE TRIGGER `search_blocks_delete` AFTER DELETE ON `search_blocks` BEGIN
	INSERT INTO `search_index`(`search_index`, `rowid`, `title`, `text`) VALUES ('delete', old.`id`, old.`title`, old.`text`);
END;
