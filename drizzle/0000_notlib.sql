CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`salt` text NOT NULL,
	`verifier` text NOT NULL,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `account_email` ON `accounts` (`email`);--> statement-breakpoint
CREATE TABLE `auth_attempts` (
	`bucket` text PRIMARY KEY NOT NULL,
	`hits` integer NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `attempt_expiry` ON `auth_attempts` (`expires`);--> statement-breakpoint
CREATE TABLE `books` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`title` text NOT NULL,
	`author` text DEFAULT '' NOT NULL,
	`format` text NOT NULL,
	`object_key` text NOT NULL,
	`bytes` integer NOT NULL,
	`pages` integer NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`paper` text DEFAULT 'warm' NOT NULL,
	`created` integer NOT NULL,
	`opened` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`owner`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `books_owner` ON `books` (`owner`,`opened`);--> statement-breakpoint
CREATE TABLE `page_notes` (
	`book` text NOT NULL,
	`page` integer NOT NULL,
	`kind` text NOT NULL,
	`body` text NOT NULL,
	`revision` integer NOT NULL,
	`updated` integer NOT NULL,
	PRIMARY KEY(`book`, `page`, `kind`),
	FOREIGN KEY (`book`) REFERENCES `books`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`token` text PRIMARY KEY NOT NULL,
	`account` text NOT NULL,
	`expires` integer NOT NULL,
	FOREIGN KEY (`account`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `session_expiry` ON `sessions` (`expires`);