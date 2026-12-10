CREATE TYPE "public"."import_row_result" AS ENUM('imported', 'skipped', 'failed');--> statement-breakpoint
CREATE TYPE "public"."import_status" AS ENUM('draft', 'completed', 'completed_with_errors', 'discarded');--> statement-breakpoint
CREATE TABLE "project_import_rows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"result" "import_row_result" NOT NULL,
	"message" text,
	"project_id" uuid,
	"company_id" uuid,
	"tasks_created" integer DEFAULT 0 NOT NULL,
	"original" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"file_name" text NOT NULL,
	"file_size" integer NOT NULL,
	"file_hash" text NOT NULL,
	"format" text NOT NULL,
	"status" "import_status" DEFAULT 'draft' NOT NULL,
	"sheets" jsonb NOT NULL,
	"sheet_index" integer DEFAULT 0 NOT NULL,
	"header_row" integer DEFAULT 0 NOT NULL,
	"mapping" jsonb NOT NULL,
	"edits" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ai_note" text,
	"rows_found" integer DEFAULT 0 NOT NULL,
	"rows_imported" integer DEFAULT 0 NOT NULL,
	"rows_skipped" integer DEFAULT 0 NOT NULL,
	"rows_failed" integer DEFAULT 0 NOT NULL,
	"clients_created" integer DEFAULT 0 NOT NULL,
	"tasks_created" integer DEFAULT 0 NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "project_import_rows" ADD CONSTRAINT "project_import_rows_import_id_project_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."project_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_import_rows" ADD CONSTRAINT "project_import_rows_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_import_rows" ADD CONSTRAINT "project_import_rows_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_imports" ADD CONSTRAINT "project_imports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_import_rows_import_idx" ON "project_import_rows" USING btree ("import_id");--> statement-breakpoint
CREATE INDEX "project_import_rows_project_idx" ON "project_import_rows" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_imports_created_idx" ON "project_imports" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "project_imports_hash_idx" ON "project_imports" USING btree ("file_hash");