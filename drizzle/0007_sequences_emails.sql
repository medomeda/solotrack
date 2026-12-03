CREATE TABLE "email_sequence_enrollments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"sequence_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"exit_reason" text,
	"next_step_id" uuid,
	"anchor_at" timestamp with time zone NOT NULL,
	"next_due_at" timestamp with time zone,
	"enrolled_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"exited_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_sequence_enrollments_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "email_sequence_enrollments_once_uq" UNIQUE("workspace_id","sequence_id","contact_id"),
	CONSTRAINT "email_sequence_enrollments_status_ck" CHECK ("email_sequence_enrollments"."status" in ('active', 'completed', 'exited')),
	CONSTRAINT "email_sequence_enrollments_exit_reason_ck" CHECK ("email_sequence_enrollments"."exit_reason" is null or "email_sequence_enrollments"."exit_reason" in ('unsubscribed', 'unreachable', 'unknown_consent', 'invalid_email')),
	CONSTRAINT "email_sequence_enrollments_exit_ck" CHECK (("email_sequence_enrollments"."status" = 'exited') = ("email_sequence_enrollments"."exit_reason" is not null) and ("email_sequence_enrollments"."status" <> 'exited' or "email_sequence_enrollments"."exited_at" is not null)),
	CONSTRAINT "email_sequence_enrollments_completed_ck" CHECK ("email_sequence_enrollments"."status" <> 'completed' or "email_sequence_enrollments"."completed_at" is not null),
	CONSTRAINT "email_sequence_enrollments_next_ck" CHECK (("email_sequence_enrollments"."next_step_id" is null) = ("email_sequence_enrollments"."next_due_at" is null) and ("email_sequence_enrollments"."status" = 'active' or "email_sequence_enrollments"."next_step_id" is null))
);
--> statement-breakpoint
CREATE TABLE "email_sequence_step_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"step_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"preview_text" text,
	"content" jsonb DEFAULT '{"version":1,"firstNameFallback":"","blocks":[]}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_sequence_step_versions_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "email_sequence_step_versions_step_revision_uq" UNIQUE("workspace_id","step_id","revision"),
	CONSTRAINT "email_sequence_step_versions_revision_ck" CHECK ("email_sequence_step_versions"."revision" >= 1),
	CONSTRAINT "email_sequence_step_versions_subject_ck" CHECK (char_length("email_sequence_step_versions"."subject") <= 200 and "email_sequence_step_versions"."subject" !~ '[\r\n]'),
	CONSTRAINT "email_sequence_step_versions_preview_ck" CHECK ("email_sequence_step_versions"."preview_text" is null or char_length("email_sequence_step_versions"."preview_text") <= 150),
	CONSTRAINT "email_sequence_step_versions_content_object_ck" CHECK (jsonb_typeof("email_sequence_step_versions"."content") = 'object')
);
--> statement-breakpoint
CREATE TABLE "email_sequence_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"sequence_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"delay_days" integer DEFAULT 0 NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"preview_text" text,
	"content" jsonb DEFAULT '{"version":1,"firstNameFallback":"","blocks":[]}'::jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_sequence_steps_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "email_sequence_steps_position_ck" CHECK ("email_sequence_steps"."position" >= 0),
	CONSTRAINT "email_sequence_steps_delay_days_ck" CHECK ("email_sequence_steps"."delay_days" between 0 and 365),
	CONSTRAINT "email_sequence_steps_subject_ck" CHECK (char_length("email_sequence_steps"."subject") <= 200 and "email_sequence_steps"."subject" !~ '[\r\n]'),
	CONSTRAINT "email_sequence_steps_preview_ck" CHECK ("email_sequence_steps"."preview_text" is null or char_length("email_sequence_steps"."preview_text") <= 150),
	CONSTRAINT "email_sequence_steps_content_object_ck" CHECK (jsonb_typeof("email_sequence_steps"."content") = 'object'),
	CONSTRAINT "email_sequence_steps_revision_ck" CHECK ("email_sequence_steps"."revision" >= 1)
);
--> statement-breakpoint
CREATE TABLE "email_sequences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"paused_reason" text,
	"trigger_type" text,
	"trigger_tag_id" uuid,
	"trigger_quiz_id" uuid,
	"send_hour" smallint DEFAULT 9 NOT NULL,
	"first_activated_at" timestamp with time zone,
	"activated_at" timestamp with time zone,
	"paused_at" timestamp with time zone,
	"activated_by" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_sequences_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "email_sequences_name_ck" CHECK (char_length(btrim("email_sequences"."name")) between 1 and 120 and char_length("email_sequences"."name") <= 120),
	CONSTRAINT "email_sequences_status_ck" CHECK ("email_sequences"."status" in ('draft', 'active', 'paused')),
	CONSTRAINT "email_sequences_paused_reason_ck" CHECK ("email_sequences"."paused_reason" is null or "email_sequences"."paused_reason" in ('manual', 'trigger_deleted')),
	CONSTRAINT "email_sequences_trigger_type_ck" CHECK ("email_sequences"."trigger_type" is null or "email_sequences"."trigger_type" in ('tag_added', 'quiz_completed')),
	CONSTRAINT "email_sequences_send_hour_ck" CHECK ("email_sequences"."send_hour" between 6 and 21),
	CONSTRAINT "email_sequences_trigger_ck" CHECK (("email_sequences"."trigger_type" is null and "email_sequences"."trigger_tag_id" is null and "email_sequences"."trigger_quiz_id" is null) or ("email_sequences"."trigger_type" = 'tag_added' and "email_sequences"."trigger_tag_id" is not null and "email_sequences"."trigger_quiz_id" is null) or ("email_sequences"."trigger_type" = 'quiz_completed' and "email_sequences"."trigger_quiz_id" is not null and "email_sequences"."trigger_tag_id" is null)),
	CONSTRAINT "email_sequences_trigger_required_ck" CHECK ("email_sequences"."status" = 'draft' or "email_sequences"."trigger_type" is not null),
	CONSTRAINT "email_sequences_paused_ck" CHECK (("email_sequences"."status" = 'paused') = ("email_sequences"."paused_reason" is not null) and ("email_sequences"."status" <> 'paused' or "email_sequences"."paused_at" is not null)),
	CONSTRAINT "email_sequences_activated_ck" CHECK (("email_sequences"."status" <> 'active' or "email_sequences"."activated_at" is not null) and ("email_sequences"."status" = 'draft' or "email_sequences"."first_activated_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "email_messages" DROP CONSTRAINT "email_messages_kind_ck";--> statement-breakpoint
ALTER TABLE "email_messages" DROP CONSTRAINT "email_messages_skip_reason_ck";--> statement-breakpoint
ALTER TABLE "email_messages" ALTER COLUMN "campaign_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN "sequence_id" uuid;--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN "sequence_step_id" uuid;--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN "sequence_step_version_id" uuid;--> statement-breakpoint
ALTER TABLE "email_messages" ADD COLUMN "enrollment_id" uuid;--> statement-breakpoint
ALTER TABLE "email_sequence_enrollments" ADD CONSTRAINT "email_sequence_enrollments_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sequence_enrollments" ADD CONSTRAINT "email_sequence_enrollments_sequence_fk" FOREIGN KEY ("workspace_id","sequence_id") REFERENCES "public"."email_sequences"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sequence_enrollments" ADD CONSTRAINT "email_sequence_enrollments_contact_fk" FOREIGN KEY ("workspace_id","contact_id") REFERENCES "public"."contacts"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sequence_enrollments" ADD CONSTRAINT "email_sequence_enrollments_next_step_fk" FOREIGN KEY ("workspace_id","next_step_id") REFERENCES "public"."email_sequence_steps"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sequence_step_versions" ADD CONSTRAINT "email_sequence_step_versions_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sequence_step_versions" ADD CONSTRAINT "email_sequence_step_versions_step_fk" FOREIGN KEY ("workspace_id","step_id") REFERENCES "public"."email_sequence_steps"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sequence_steps" ADD CONSTRAINT "email_sequence_steps_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sequence_steps" ADD CONSTRAINT "email_sequence_steps_sequence_fk" FOREIGN KEY ("workspace_id","sequence_id") REFERENCES "public"."email_sequences"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sequences" ADD CONSTRAINT "email_sequences_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sequences" ADD CONSTRAINT "email_sequences_activated_by_user_id_fk" FOREIGN KEY ("activated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_sequences" ADD CONSTRAINT "email_sequences_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_sequence_enrollments_due_idx" ON "email_sequence_enrollments" USING btree ("next_due_at") WHERE "email_sequence_enrollments"."status" = 'active' and "email_sequence_enrollments"."next_due_at" is not null;--> statement-breakpoint
CREATE INDEX "email_sequence_enrollments_workspace_contact_active_idx" ON "email_sequence_enrollments" USING btree ("workspace_id","contact_id") WHERE "email_sequence_enrollments"."status" = 'active';--> statement-breakpoint
CREATE INDEX "email_sequence_enrollments_workspace_sequence_status_idx" ON "email_sequence_enrollments" USING btree ("workspace_id","sequence_id","status");--> statement-breakpoint
CREATE INDEX "email_sequence_steps_workspace_sequence_position_idx" ON "email_sequence_steps" USING btree ("workspace_id","sequence_id","position");--> statement-breakpoint
CREATE INDEX "email_sequences_workspace_updated_idx" ON "email_sequences" USING btree ("workspace_id","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "email_sequences_active_trigger_idx" ON "email_sequences" USING btree ("workspace_id","trigger_type") WHERE "email_sequences"."status" = 'active';--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_sequence_fk" FOREIGN KEY ("workspace_id","sequence_id") REFERENCES "public"."email_sequences"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_sequence_step_fk" FOREIGN KEY ("workspace_id","sequence_step_id") REFERENCES "public"."email_sequence_steps"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_sequence_step_version_fk" FOREIGN KEY ("workspace_id","sequence_step_version_id") REFERENCES "public"."email_sequence_step_versions"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_enrollment_fk" FOREIGN KEY ("workspace_id","enrollment_id") REFERENCES "public"."email_sequence_enrollments"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_messages_workspace_sequence_step_status_idx" ON "email_messages" USING btree ("workspace_id","sequence_id","sequence_step_id","status") WHERE "email_messages"."sequence_id" is not null;--> statement-breakpoint
CREATE INDEX "email_messages_workspace_enrollment_pending_idx" ON "email_messages" USING btree ("workspace_id","enrollment_id") WHERE "email_messages"."enrollment_id" is not null and "email_messages"."status" in ('queued', 'sending');--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_parent_ck" CHECK (num_nonnulls("email_messages"."campaign_id", "email_messages"."sequence_id") = 1 and ("email_messages"."kind" <> 'campaign' or "email_messages"."campaign_id" is not null));--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_sequence_shape_ck" CHECK (("email_messages"."kind" = 'sequence') = ("email_messages"."enrollment_id" is not null) and ("email_messages"."sequence_id" is null) = ("email_messages"."sequence_step_id" is null) and ("email_messages"."sequence_step_version_id" is null or "email_messages"."sequence_step_id" is not null) and ("email_messages"."kind" <> 'sequence' or "email_messages"."status" in ('queued', 'skipped', 'cancelled') or "email_messages"."sequence_step_version_id" is not null));--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_kind_ck" CHECK ("email_messages"."kind" in ('campaign', 'test', 'sequence'));--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_skip_reason_ck" CHECK ("email_messages"."skip_reason" is null or "email_messages"."skip_reason" in ('unknown_consent', 'unsubscribed', 'unreachable', 'invalid_email', 'campaign_cancelled', 'too_late', 'step_removed'));