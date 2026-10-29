CREATE TABLE "segments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"filters" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "segments_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "segments_name_ck" CHECK (char_length(btrim("segments"."name")) between 1 and 60 and char_length("segments"."name") <= 60),
	CONSTRAINT "segments_filters_object_ck" CHECK (jsonb_typeof("segments"."filters") = 'object')
);
--> statement-breakpoint
ALTER TABLE "interactions" DROP CONSTRAINT "interactions_type_ck";--> statement-breakpoint
ALTER TABLE "segments" ADD CONSTRAINT "segments_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segments" ADD CONSTRAINT "segments_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "segments_workspace_name_lower_uq" ON "segments" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
CREATE INDEX "segments_workspace_created_at_idx" ON "segments" USING btree ("workspace_id","created_at" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "interactions" ADD CONSTRAINT "interactions_type_ck" CHECK ("interactions"."type" in ('contact_created', 'stage_changed', 'note', 'tag_added', 'tag_removed', 'email_sent', 'appointment_booked', 'purchase', 'quiz_completed', 'call'));