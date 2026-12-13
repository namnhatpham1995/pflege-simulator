CREATE TABLE `vital_entry_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`patient_id` text NOT NULL,
	`submission_id` text NOT NULL,
	`version` integer NOT NULL,
	`category` text NOT NULL,
	`observed_date` text NOT NULL,
	`observed_time` text NOT NULL,
	`values_json` text NOT NULL,
	`pulse_rhythm` text,
	`pulse_site` text,
	`pulse_site_detail` text,
	`handzeichen` text,
	`actor_type` text NOT NULL,
	`actor_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`patient_id`) REFERENCES `patients`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "vital_entry_revisions_version_check" CHECK("vital_entry_revisions"."version" >= 1),
	CONSTRAINT "vital_entry_revisions_actor_type_check" CHECK("vital_entry_revisions"."actor_type" in ('group', 'teacher'))
);
--> statement-breakpoint
CREATE INDEX `vital_entry_revisions_patient` ON `vital_entry_revisions` (`patient_id`,`submission_id`,`version`);--> statement-breakpoint
CREATE UNIQUE INDEX `vital_entry_revisions_submission_version_unique` ON `vital_entry_revisions` (`submission_id`,`version`);