CREATE TABLE "brand_profiles" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"color" text DEFAULT 'bleu' NOT NULL,
	"logo" "bytea",
	"logo_mime_type" text,
	"logo_updated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "brand_profiles_display_name_ck" CHECK (char_length(btrim("brand_profiles"."display_name")) between 1 and 80 and char_length("brand_profiles"."display_name") <= 80),
	CONSTRAINT "brand_profiles_color_ck" CHECK ("brand_profiles"."color" in ('brique', 'orange', 'ocre', 'olive', 'menthe', 'ardoise', 'bleu', 'prune')),
	CONSTRAINT "brand_profiles_logo_mime_ck" CHECK ("brand_profiles"."logo_mime_type" in ('image/png', 'image/jpeg', 'image/webp')),
	CONSTRAINT "brand_profiles_logo_size_ck" CHECK (octet_length("brand_profiles"."logo") <= 262144),
	CONSTRAINT "brand_profiles_logo_consistency_ck" CHECK (("brand_profiles"."logo" is null) = ("brand_profiles"."logo_mime_type" is null) and ("brand_profiles"."logo" is null) = ("brand_profiles"."logo_updated_at" is null))
);
--> statement-breakpoint
CREATE TABLE "public_rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hits" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "public_rate_limits_hits_ck" CHECK ("public_rate_limits"."hits" >= 1),
	CONSTRAINT "public_rate_limits_key_ck" CHECK (char_length("public_rate_limits"."key") <= 200)
);
--> statement-breakpoint
CREATE TABLE "quiz_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"quiz_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"session_id" text NOT NULL,
	"status" text DEFAULT 'started' NOT NULL,
	"profile_id" uuid,
	"heard_from" text,
	"utm_source" text,
	"utm_medium" text,
	"utm_campaign" text,
	"utm_term" text,
	"utm_content" text,
	"referrer_host" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "quiz_submissions_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "quiz_submissions_status_ck" CHECK ("quiz_submissions"."status" in ('started', 'completed')),
	CONSTRAINT "quiz_submissions_completed_ck" CHECK (("quiz_submissions"."status" = 'completed') = ("quiz_submissions"."completed_at" is not null) and ("quiz_submissions"."status" = 'started' or "quiz_submissions"."profile_id" is not null)),
	CONSTRAINT "quiz_submissions_session_id_ck" CHECK ("quiz_submissions"."session_id" ~ '^[A-Za-z0-9_-]{16,64}$'),
	CONSTRAINT "quiz_submissions_traffic_length_ck" CHECK (coalesce(char_length("quiz_submissions"."utm_source"), 0) <= 100 and coalesce(char_length("quiz_submissions"."utm_medium"), 0) <= 100 and coalesce(char_length("quiz_submissions"."utm_campaign"), 0) <= 100 and coalesce(char_length("quiz_submissions"."utm_term"), 0) <= 100 and coalesce(char_length("quiz_submissions"."utm_content"), 0) <= 100 and coalesce(char_length("quiz_submissions"."referrer_host"), 0) <= 100 and coalesce(char_length("quiz_submissions"."heard_from"), 0) <= 100)
);
--> statement-breakpoint
CREATE TABLE "quiz_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"quiz_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"title" text NOT NULL,
	"content" jsonb NOT NULL,
	"consent_version" integer NOT NULL,
	"published_by" uuid,
	CONSTRAINT "quiz_versions_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "quiz_versions_workspace_quiz_id_uq" UNIQUE("workspace_id","quiz_id","id"),
	CONSTRAINT "quiz_versions_quiz_number_uq" UNIQUE("quiz_id","version_number"),
	CONSTRAINT "quiz_versions_number_ck" CHECK ("quiz_versions"."version_number" >= 1),
	CONSTRAINT "quiz_versions_consent_version_ck" CHECK ("quiz_versions"."consent_version" >= 1),
	CONSTRAINT "quiz_versions_content_object_ck" CHECK (jsonb_typeof("quiz_versions"."content") = 'object')
);
--> statement-breakpoint
CREATE TABLE "quiz_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"quiz_id" uuid NOT NULL,
	"session_id" text NOT NULL,
	"utm_source" text,
	"utm_medium" text,
	"utm_campaign" text,
	"utm_term" text,
	"utm_content" text,
	"referrer_host" text,
	CONSTRAINT "quiz_visits_session_id_ck" CHECK ("quiz_visits"."session_id" ~ '^[A-Za-z0-9_-]{16,64}$'),
	CONSTRAINT "quiz_visits_traffic_length_ck" CHECK (coalesce(char_length("quiz_visits"."utm_source"), 0) <= 100 and coalesce(char_length("quiz_visits"."utm_medium"), 0) <= 100 and coalesce(char_length("quiz_visits"."utm_campaign"), 0) <= 100 and coalesce(char_length("quiz_visits"."utm_term"), 0) <= 100 and coalesce(char_length("quiz_visits"."utm_content"), 0) <= 100 and coalesce(char_length("quiz_visits"."referrer_host"), 0) <= 100)
);
--> statement-breakpoint
CREATE TABLE "quizzes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"content" jsonb NOT NULL,
	"has_unpublished_changes" boolean DEFAULT false NOT NULL,
	"source_id" uuid,
	"first_published_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	CONSTRAINT "quizzes_workspace_id_uq" UNIQUE("workspace_id","id"),
	CONSTRAINT "quizzes_slug_ck" CHECK ("quizzes"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length("quizzes"."slug") between 3 and 80),
	CONSTRAINT "quizzes_title_ck" CHECK (char_length("quizzes"."title") <= 120),
	CONSTRAINT "quizzes_status_ck" CHECK ("quizzes"."status" in ('draft', 'published', 'archived')),
	CONSTRAINT "quizzes_content_object_ck" CHECK (jsonb_typeof("quizzes"."content") = 'object'),
	CONSTRAINT "quizzes_archived_ck" CHECK (("quizzes"."status" = 'archived') = ("quizzes"."archived_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "brand_profiles" ADD CONSTRAINT "brand_profiles_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_submissions" ADD CONSTRAINT "quiz_submissions_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_submissions" ADD CONSTRAINT "quiz_submissions_quiz_fk" FOREIGN KEY ("workspace_id","quiz_id") REFERENCES "public"."quizzes"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_submissions" ADD CONSTRAINT "quiz_submissions_version_fk" FOREIGN KEY ("workspace_id","quiz_id","version_id") REFERENCES "public"."quiz_versions"("workspace_id","quiz_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_versions" ADD CONSTRAINT "quiz_versions_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_versions" ADD CONSTRAINT "quiz_versions_published_by_user_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_versions" ADD CONSTRAINT "quiz_versions_quiz_fk" FOREIGN KEY ("workspace_id","quiz_id") REFERENCES "public"."quizzes"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_visits" ADD CONSTRAINT "quiz_visits_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quiz_visits" ADD CONSTRAINT "quiz_visits_quiz_fk" FOREIGN KEY ("workspace_id","quiz_id") REFERENCES "public"."quizzes"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_workspace_id_organization_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_source_fk" FOREIGN KEY ("workspace_id","source_id") REFERENCES "public"."sources"("workspace_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "public_rate_limits_window_idx" ON "public_rate_limits" USING btree ("window_started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "quiz_submissions_open_session_uq" ON "quiz_submissions" USING btree ("quiz_id","session_id") WHERE "quiz_submissions"."status" = 'started';--> statement-breakpoint
CREATE INDEX "quiz_submissions_workspace_quiz_started_at_idx" ON "quiz_submissions" USING btree ("workspace_id","quiz_id","started_at");--> statement-breakpoint
CREATE INDEX "quiz_submissions_workspace_quiz_completed_at_idx" ON "quiz_submissions" USING btree ("workspace_id","quiz_id","completed_at") WHERE "quiz_submissions"."status" = 'completed';--> statement-breakpoint
CREATE UNIQUE INDEX "quiz_visits_quiz_session_uq" ON "quiz_visits" USING btree ("quiz_id","session_id");--> statement-breakpoint
CREATE INDEX "quiz_visits_workspace_quiz_created_at_idx" ON "quiz_visits" USING btree ("workspace_id","quiz_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "quizzes_slug_uq" ON "quizzes" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "quizzes_workspace_status_updated_at_idx" ON "quizzes" USING btree ("workspace_id","status","updated_at" DESC NULLS LAST);