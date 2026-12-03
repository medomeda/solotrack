CREATE TABLE "email_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"preview_text" text,
	"content" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_templates_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "email_templates_name_ck" CHECK (char_length(btrim("email_templates"."name")) between 1 and 120 and char_length("email_templates"."name") <= 120),
	CONSTRAINT "email_templates_subject_ck" CHECK (char_length("email_templates"."subject") <= 200 and "email_templates"."subject" !~ '[\r\n]'),
	CONSTRAINT "email_templates_preview_ck" CHECK ("email_templates"."preview_text" is null or char_length("email_templates"."preview_text") <= 150),
	CONSTRAINT "email_templates_content_object_ck" CHECK (jsonb_typeof("email_templates"."content") = 'object')
);
--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD COLUMN "template_id" uuid;--> statement-breakpoint
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_templates" ADD CONSTRAINT "email_templates_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "email_templates_workspace_name_lower_uq" ON "email_templates" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
ALTER TABLE "email_campaigns" ADD CONSTRAINT "email_campaigns_template_fk" FOREIGN KEY ("workspace_id","template_id") REFERENCES "public"."email_templates"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_campaigns_workspace_template_idx" ON "email_campaigns" USING btree ("workspace_id","template_id") WHERE "email_campaigns"."template_id" is not null;