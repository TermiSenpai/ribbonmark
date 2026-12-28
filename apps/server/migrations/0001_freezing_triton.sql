ALTER TABLE `chapters` ADD `narrator` text;--> statement-breakpoint
ALTER TABLE `chapters` ADD `import_version` integer DEFAULT 0 NOT NULL;