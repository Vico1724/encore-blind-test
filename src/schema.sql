CREATE TABLE IF NOT EXISTS `gates` (
  `scope` text PRIMARY KEY NOT NULL,
  `started` integer NOT NULL,
  `used` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `visits` (
  `id` text PRIMARY KEY NOT NULL,
  `nickname` text NOT NULL,
  `expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `visits_expires` ON `visits` (`expires`);
