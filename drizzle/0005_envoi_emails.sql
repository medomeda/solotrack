CREATE TABLE "consent_attestations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"statement_text" text NOT NULL,
	"statement_version" integer NOT NULL,
	"proof_reference" text NOT NULL,
	"scope_label" text NOT NULL,
	"contact_count" integer NOT NULL,
	CONSTRAINT "consent_attestations_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "consent_attestations_statement_ck" CHECK (char_length(btrim("consent_attestations"."statement_text")) between 1 and 2000),
	CONSTRAINT "consent_attestations_version_ck" CHECK ("consent_attestations"."statement_version" >= 1),
	CONSTRAINT "consent_attestations_proof_ck" CHECK (char_length(btrim("consent_attestations"."proof_reference")) between 1 and 500),
	CONSTRAINT "consent_attestations_scope_ck" CHECK (char_length(btrim("consent_attestations"."scope_label")) between 1 and 200),
	CONSTRAINT "consent_attestations_count_ck" CHECK ("consent_attestations"."contact_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "email_campaign_selection" (
	"workspace_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_campaign_selection_campaign_id_contact_id_pk" PRIMARY KEY("campaign_id","contact_id")
);
--> statement-breakpoint
CREATE TABLE "email_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"preview_text" text,
	"content" jsonb DEFAULT '{"version":1,"firstNameFallback":"","blocks":[]}'::jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"target_mode" text,
	"target_segment_id" uuid,
	"target_tag_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"target_label" text,
	"recipient_count" integer,
	"excluded_counts" jsonb,
	"brand_snapshot" jsonb,
	"scheduled_at" timestamp with time zone,
	"launched_at" timestamp with time zone,
	"launched_by" uuid,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_campaigns_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "email_campaigns_name_ck" CHECK (char_length(btrim("email_campaigns"."name")) between 1 and 120 and char_length("email_campaigns"."name") <= 120),
	CONSTRAINT "email_campaigns_subject_ck" CHECK (char_length("email_campaigns"."subject") <= 200 and "email_campaigns"."subject" !~ '[\r\n]'),
	CONSTRAINT "email_campaigns_preview_ck" CHECK ("email_campaigns"."preview_text" is null or char_length("email_campaigns"."preview_text") <= 150),
	CONSTRAINT "email_campaigns_content_object_ck" CHECK (jsonb_typeof("email_campaigns"."content") = 'object'),
	CONSTRAINT "email_campaigns_status_ck" CHECK ("email_campaigns"."status" in ('draft', 'scheduled', 'sending', 'sent', 'cancelled')),
	CONSTRAINT "email_campaigns_target_mode_ck" CHECK ("email_campaigns"."target_mode" is null or "email_campaigns"."target_mode" in ('segment', 'tags', 'selection', 'all')),
	CONSTRAINT "email_campaigns_target_tags_ck" CHECK (cardinality("email_campaigns"."target_tag_ids") <= 20),
	CONSTRAINT "email_campaigns_target_required_ck" CHECK ("email_campaigns"."status" = 'draft' or "email_campaigns"."target_mode" is not null),
	CONSTRAINT "email_campaigns_launched_ck" CHECK ("email_campaigns"."status" not in ('sending', 'sent') or "email_campaigns"."launched_at" is not null),
	CONSTRAINT "email_campaigns_cancelled_ck" CHECK ("email_campaigns"."status" <> 'cancelled' or "email_campaigns"."cancelled_at" is not null),
	CONSTRAINT "email_campaigns_counts_ck" CHECK ("email_campaigns"."recipient_count" is null or "email_campaigns"."recipient_count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "email_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"provider_event_id" text NOT NULL,
	"type" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"data" jsonb,
	CONSTRAINT "email_events_provider_event_uq" UNIQUE("provider_event_id"),
	CONSTRAINT "email_events_type_ck" CHECK ("email_events"."type" in ('delivered', 'bounced', 'complained', 'failed', 'clicked', 'opened')),
	CONSTRAINT "email_events_provider_event_ck" CHECK (char_length("email_events"."provider_event_id") between 1 and 200),
	CONSTRAINT "email_events_data_ck" CHECK ("email_events"."data" is null or jsonb_typeof("email_events"."data") = 'object')
);
--> statement-breakpoint
CREATE TABLE "email_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"campaign_id" uuid NOT NULL,
	"contact_id" uuid,
	"kind" text DEFAULT 'campaign' NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"dedupe_key" text NOT NULL,
	"to_email" text,
	"transport" text,
	"provider_message_id" text,
	"dispatch_batch_id" uuid,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now(),
	"locked_at" timestamp with time zone,
	"skip_reason" text,
	"last_error_code" text,
	"rendered" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"bounced_at" timestamp with time zone,
	"complained_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	"first_clicked_at" timestamp with time zone,
	"first_opened_at" timestamp with time zone,
	"unsubscribed_at" timestamp with time zone,
	CONSTRAINT "email_messages_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "email_messages_workspace_dedupe_uq" UNIQUE("workspace_id","dedupe_key"),
	CONSTRAINT "email_messages_kind_ck" CHECK ("email_messages"."kind" in ('campaign', 'test')),
	CONSTRAINT "email_messages_status_ck" CHECK ("email_messages"."status" in ('queued', 'sending', 'sent', 'delivered', 'bounced', 'complained', 'failed', 'excluded', 'skipped', 'cancelled')),
	CONSTRAINT "email_messages_transport_ck" CHECK ("email_messages"."transport" is null or "email_messages"."transport" in ('simulated', 'resend')),
	CONSTRAINT "email_messages_skip_reason_ck" CHECK ("email_messages"."skip_reason" is null or "email_messages"."skip_reason" in ('unknown_consent', 'unsubscribed', 'unreachable', 'invalid_email', 'campaign_cancelled')),
	CONSTRAINT "email_messages_skip_reason_status_ck" CHECK (("email_messages"."status" in ('excluded', 'skipped', 'cancelled')) = ("email_messages"."skip_reason" is not null)),
	CONSTRAINT "email_messages_kind_shape_ck" CHECK (("email_messages"."kind" = 'test') = ("email_messages"."contact_id" is null) and ("email_messages"."kind" = 'test') = ("email_messages"."to_email" is not null)),
	CONSTRAINT "email_messages_attempts_ck" CHECK ("email_messages"."attempts" between 0 and 3),
	CONSTRAINT "email_messages_dedupe_key_ck" CHECK (char_length("email_messages"."dedupe_key") between 1 and 200),
	CONSTRAINT "email_messages_sent_ck" CHECK ("email_messages"."status" not in ('sent', 'delivered', 'bounced', 'complained') or ("email_messages"."sent_at" is not null and "email_messages"."transport" is not null)),
	CONSTRAINT "email_messages_sending_ck" CHECK ("email_messages"."status" <> 'sending' or ("email_messages"."locked_at" is not null and "email_messages"."dispatch_batch_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "email_usage" (
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"period_start" date NOT NULL,
	"reserved_count" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_usage_workspace_id_kind_period_start_pk" PRIMARY KEY("workspace_id","kind","period_start"),
	CONSTRAINT "email_usage_kind_ck" CHECK ("email_usage"."kind" in ('day', 'month')),
	CONSTRAINT "email_usage_count_ck" CHECK ("email_usage"."reserved_count" >= 0),
	CONSTRAINT "email_usage_month_start_ck" CHECK ("email_usage"."kind" <> 'month' or extract(day from "email_usage"."period_start") = 1)
);
--> statement-breakpoint
CREATE TABLE "email_settings" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"sender_name" text,
	"reply_to_email" text,
	"legal_name" text,
	"legal_address" text,
	"daily_limit" integer DEFAULT 500 NOT NULL,
	"monthly_limit" integer DEFAULT 10000 NOT NULL,
	"track_opens" boolean DEFAULT false NOT NULL,
	"quiz_consent_reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_settings_sender_name_ck" CHECK ("email_settings"."sender_name" is null or (char_length(btrim("email_settings"."sender_name")) between 1 and 80 and "email_settings"."sender_name" !~ '[\r\n<>"]')),
	CONSTRAINT "email_settings_reply_to_ck" CHECK ("email_settings"."reply_to_email" is null or ("email_settings"."reply_to_email" = lower(btrim("email_settings"."reply_to_email")) and char_length("email_settings"."reply_to_email") between 3 and 254 and "email_settings"."reply_to_email" ~ '^[^@\s<>,\x3B]+@[^@\s<>,\x3B]+$')),
	CONSTRAINT "email_settings_legal_name_ck" CHECK ("email_settings"."legal_name" is null or char_length(btrim("email_settings"."legal_name")) between 1 and 200),
	CONSTRAINT "email_settings_legal_address_ck" CHECK ("email_settings"."legal_address" is null or char_length(btrim("email_settings"."legal_address")) between 1 and 400),
	CONSTRAINT "email_settings_limits_ck" CHECK ("email_settings"."daily_limit" between 1 and 100000 and "email_settings"."monthly_limit" >= "email_settings"."daily_limit")
);
--> statement-breakpoint
ALTER TABLE "interactions" DROP CONSTRAINT "interactions_type_ck";--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "consent_status" text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "consent_text_version" integer;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "consent_attestation_id" uuid;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "consent_withdrawn_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "consent_withdrawn_reason" text;--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "unreachable_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "consent_attestations" ADD CONSTRAINT "consent_attestations_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_attestations" ADD CONSTRAINT "consent_attestations_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_campaign_selection" ADD CONSTRAINT "email_campaign_selection_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_campaign_selection" ADD CONSTRAINT "email_campaign_selection_campaign_fk" FOREIGN KEY ("workspace_id","campaign_id") REFERENCES "public"."email_campaigns"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_campaign_selection" ADD CONSTRAINT "email_campaign_selection_contact_fk" FOREIGN KEY ("workspace_id","contact_id") REFERENCES "public"."contacts"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD CONSTRAINT "email_campaigns_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD CONSTRAINT "email_campaigns_launched_by_user_id_fk" FOREIGN KEY ("launched_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD CONSTRAINT "email_campaigns_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_events" ADD CONSTRAINT "email_events_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_events" ADD CONSTRAINT "email_events_message_fk" FOREIGN KEY ("workspace_id","message_id") REFERENCES "public"."email_messages"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_campaign_fk" FOREIGN KEY ("workspace_id","campaign_id") REFERENCES "public"."email_campaigns"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_contact_fk" FOREIGN KEY ("workspace_id","contact_id") REFERENCES "public"."contacts"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_usage" ADD CONSTRAINT "email_usage_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_settings" ADD CONSTRAINT "email_settings_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consent_attestations_workspace_created_at_idx" ON "consent_attestations" USING btree ("workspace_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "email_campaign_selection_workspace_contact_idx" ON "email_campaign_selection" USING btree ("workspace_id","contact_id");--> statement-breakpoint
CREATE INDEX "email_campaigns_workspace_status_updated_idx" ON "email_campaigns" USING btree ("workspace_id","status","updated_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "email_campaigns_workspace_created_at_idx" ON "email_campaigns" USING btree ("workspace_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "email_events_workspace_message_idx" ON "email_events" USING btree ("workspace_id","message_id");--> statement-breakpoint
CREATE INDEX "email_events_workspace_type_occurred_idx" ON "email_events" USING btree ("workspace_id","type","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "email_messages_provider_id_uq" ON "email_messages" USING btree ("provider_message_id") WHERE "email_messages"."provider_message_id" is not null;--> statement-breakpoint
CREATE INDEX "email_messages_due_idx" ON "email_messages" USING btree ("next_attempt_at") WHERE "email_messages"."status" = 'queued';--> statement-breakpoint
CREATE INDEX "email_messages_stuck_idx" ON "email_messages" USING btree ("locked_at") WHERE "email_messages"."status" = 'sending';--> statement-breakpoint
CREATE INDEX "email_messages_workspace_campaign_status_idx" ON "email_messages" USING btree ("workspace_id","campaign_id","status");--> statement-breakpoint
CREATE INDEX "email_messages_workspace_contact_idx" ON "email_messages" USING btree ("workspace_id","contact_id");--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_consent_attestation_fk" FOREIGN KEY ("workspace_id","consent_attestation_id") REFERENCES "public"."consent_attestations"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contacts_workspace_consent_status_idx" ON "contacts" USING btree ("workspace_id","consent_status");--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_consent_status_ck" CHECK ("contacts"."consent_status" in ('unknown', 'granted', 'withdrawn'));--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_consent_withdrawn_reason_ck" CHECK ("contacts"."consent_withdrawn_reason" is null or "contacts"."consent_withdrawn_reason" in ('link', 'one_click', 'complaint'));--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_consent_coherence_ck" CHECK ((("contacts"."consent_status" = 'withdrawn') = ("contacts"."consent_withdrawn_at" is not null)) and (("contacts"."consent_withdrawn_at" is null) = ("contacts"."consent_withdrawn_reason" is null)) and ("contacts"."consent_status" <> 'granted' or ("contacts"."consent_at" is not null and "contacts"."consent_source" is not null)));--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_consent_text_version_ck" CHECK ("contacts"."consent_text_version" is null or "contacts"."consent_text_version" >= 1);--> statement-breakpoint
ALTER TABLE "interactions" ADD CONSTRAINT "interactions_type_ck" CHECK ("interactions"."type" in ('contact_created', 'stage_changed', 'note', 'tag_added', 'tag_removed', 'email_sent', 'appointment_booked', 'purchase', 'quiz_completed', 'call', 'email_clicked', 'email_bounced', 'email_unsubscribed', 'email_resubscribed', 'consent_recorded', 'sequence_entered', 'sequence_exited'));