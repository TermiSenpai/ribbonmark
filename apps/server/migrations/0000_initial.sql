CREATE TABLE `assets` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`sha256` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`width` integer,
	`height` integer,
	`animated` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `assets_work_content` ON `assets` (`work_id`,`sha256`);--> statement-breakpoint
CREATE TABLE `chapter_revisions` (
	`chapter_id` text NOT NULL,
	`revision` integer NOT NULL,
	`document` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`chapter_id`, `revision`),
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `chapters` (
	`id` text PRIMARY KEY NOT NULL,
	`work_id` text NOT NULL,
	`number` text NOT NULL,
	`sort` real NOT NULL,
	`title` text,
	`source_file` text,
	`source_size` integer,
	`source_modified_ms` real,
	`source_media` text NOT NULL,
	`warnings` text NOT NULL,
	`revision` integer NOT NULL,
	`words` integer NOT NULL,
	`initial` integer NOT NULL,
	`created_at` integer NOT NULL,
	`removed_at` integer,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `chapters_by_work` ON `chapters` (`work_id`,`sort`);--> statement-breakpoint
CREATE TABLE `linked_folders` (
	`work_id` text PRIMARY KEY NOT NULL,
	`path` text NOT NULL,
	`available` integer NOT NULL,
	`warnings` text NOT NULL,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `linked_folders_path_unique` ON `linked_folders` (`path`);--> statement-breakpoint
CREATE TABLE `reader_settings` (
	`user_id` text NOT NULL,
	`scope` text NOT NULL,
	`values` text NOT NULL,
	PRIMARY KEY(`user_id`, `scope`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `reading_positions` (
	`user_id` text NOT NULL,
	`chapter_id` text NOT NULL,
	`locator` text NOT NULL,
	`read_at` integer NOT NULL,
	`finished_at` integer,
	PRIMARY KEY(`user_id`, `chapter_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`chapter_id`) REFERENCES `chapters`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `source_files` (
	`work_id` text NOT NULL,
	`path` text NOT NULL,
	`size` integer NOT NULL,
	`modified_ms` real NOT NULL,
	`asset_id` text NOT NULL,
	PRIMARY KEY(`work_id`, `path`),
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`asset_id`) REFERENCES `assets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `works` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`authors` text NOT NULL,
	`language` text NOT NULL,
	`kind` text NOT NULL,
	`reading_profile` text NOT NULL,
	`status` text NOT NULL,
	`synopsis` text NOT NULL,
	`genres` text NOT NULL,
	`tags` text NOT NULL,
	`content_warnings` text NOT NULL,
	`cover_asset_id` text,
	`created_at` integer NOT NULL
);
