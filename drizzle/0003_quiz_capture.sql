ALTER TABLE "quiz_submissions" ADD COLUMN "answer_ids" uuid[];--> statement-breakpoint
ALTER TABLE "quiz_submissions" ADD COLUMN "captured_at" timestamp with time zone;--> statement-breakpoint
-- Reprise (ADR 005) : avant cette migration, toute participation terminée avait capturé son contact (capture avant le résultat)
UPDATE "quiz_submissions" SET "captured_at" = "completed_at" WHERE "status" = 'completed' AND "captured_at" IS NULL;--> statement-breakpoint
CREATE INDEX "quiz_submissions_workspace_quiz_captured_at_idx" ON "quiz_submissions" USING btree ("workspace_id","quiz_id","captured_at") WHERE "quiz_submissions"."captured_at" is not null;--> statement-breakpoint
ALTER TABLE "quiz_submissions" ADD CONSTRAINT "quiz_submissions_captured_ck" CHECK ("quiz_submissions"."captured_at" is null or ("quiz_submissions"."status" = 'completed' and "quiz_submissions"."captured_at" >= "quiz_submissions"."completed_at"));--> statement-breakpoint
ALTER TABLE "quiz_submissions" ADD CONSTRAINT "quiz_submissions_answer_ids_ck" CHECK ("quiz_submissions"."answer_ids" is null or ("quiz_submissions"."status" = 'completed' and cardinality("quiz_submissions"."answer_ids") between 1 and 30));