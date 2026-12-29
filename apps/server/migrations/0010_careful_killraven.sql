CREATE TABLE `extension_repositories` (
	`id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`list` text NOT NULL,
	`checked_at` integer NOT NULL,
	`error` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `extension_repositories_url_unique` ON `extension_repositories` (`url`);--> statement-breakpoint
CREATE TABLE `extensions` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`sha256` text NOT NULL,
	`description` text NOT NULL,
	`origin` text NOT NULL,
	`repository_id` text,
	`enabled` integer NOT NULL,
	`settings` text NOT NULL,
	`check_every` integer DEFAULT 1440 NOT NULL,
	`installed_at` integer NOT NULL,
	FOREIGN KEY (`repository_id`) REFERENCES `extension_repositories`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `followed_works` (
	`work_id` text PRIMARY KEY NOT NULL,
	`extension_id` text NOT NULL,
	`remote_id` text NOT NULL,
	`user_id` text,
	`known` text NOT NULL,
	`checked_at` integer NOT NULL,
	`error` text,
	FOREIGN KEY (`work_id`) REFERENCES `works`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`extension_id`) REFERENCES `extensions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `reading_apps` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`key_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`last_used_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `reading_apps_key_hash_unique` ON `reading_apps` (`key_hash`);--> statement-breakpoint
CREATE INDEX `reading_apps_by_user` ON `reading_apps` (`user_id`);--> statement-breakpoint
ALTER TABLE `imports` ADD `source` text;