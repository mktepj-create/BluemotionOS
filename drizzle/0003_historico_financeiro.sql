CREATE TYPE "public"."history_import_status" AS ENUM('completed', 'undone');--> statement-breakpoint
CREATE TYPE "public"."history_issue_status" AS ENUM('pending', 'checked', 'fixed', 'ignored');--> statement-breakpoint
CREATE TYPE "public"."history_partner" AS ENUM('agnaldo', 'cristiano', 'nao_identificado');--> statement-breakpoint
CREATE TABLE "history_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"code" text NOT NULL,
	"competence" date NOT NULL,
	"description" text NOT NULL,
	"category" text NOT NULL,
	"project_id" uuid,
	"total_cents" bigint,
	"expense_cents" bigint DEFAULT 0 NOT NULL,
	"fixed_payment_agnaldo_cents" bigint,
	"agnaldo_cents" bigint,
	"deductions_cents" bigint,
	"column_h_cents" bigint,
	"column_h_label" text,
	"without_value" boolean DEFAULT false NOT NULL,
	"formulas" jsonb,
	"notes" text,
	"source" text
);
--> statement-breakpoint
CREATE TABLE "history_billings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"code" text NOT NULL,
	"project_id" uuid,
	"project_code" text,
	"competence" date NOT NULL,
	"kind" text NOT NULL,
	"invoice_number" text,
	"installment" text,
	"client_original" text,
	"due_date" date,
	"due_date_text" text,
	"paid_on" date,
	"receipt_status" text NOT NULL,
	"receipt_status_original" text,
	"amount_cents" bigint,
	"deductions_cents" bigint,
	"gross_profit_cents" bigint,
	"agnaldo_cents" bigint,
	"cristiano_cents" bigint,
	"column_h_cents" bigint,
	"column_h_label" text,
	"formulas" jsonb,
	"notes" text,
	"source" text
);
--> statement-breakpoint
CREATE TABLE "history_cost_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"code" text NOT NULL,
	"table_code" text NOT NULL,
	"table_title" text NOT NULL,
	"project_id" uuid,
	"project_codes" text,
	"billing_codes" text,
	"competence" date NOT NULL,
	"item_type" text NOT NULL,
	"item" text,
	"cost_category" text,
	"amount_cents" bigint,
	"value_text" text,
	"supplier" text,
	"paid_by_partner" boolean DEFAULT false NOT NULL,
	"original_note" text,
	"counted_in_billing" boolean DEFAULT false NOT NULL,
	"formula" text,
	"source" text
);
--> statement-breakpoint
CREATE TABLE "history_imports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" text NOT NULL,
	"bundle_hash" text NOT NULL,
	"files" jsonb NOT NULL,
	"status" "history_import_status" DEFAULT 'completed' NOT NULL,
	"counts" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_at" timestamp with time zone,
	"undone_by" uuid
);
--> statement-breakpoint
CREATE TABLE "history_issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"code" text NOT NULL,
	"severity" text NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"project_codes" text,
	"amount_cents" bigint,
	"source" text,
	"status" "history_issue_status" DEFAULT 'pending' NOT NULL,
	"resolution_note" text,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "history_partner_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"competence" date NOT NULL,
	"partner" "history_partner" NOT NULL,
	"entry_type" text NOT NULL,
	"description" text,
	"amount_cents" bigint,
	"note" text,
	"source" text
);
--> statement-breakpoint
CREATE TABLE "history_reference_rows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_id" uuid NOT NULL,
	"dataset" text NOT NULL,
	"row_number" integer NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_history" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"import_id" uuid NOT NULL,
	"legacy_code" text NOT NULL,
	"category" text,
	"contract_type" text,
	"history_status" text,
	"invoice_numbers" text,
	"suppliers" text,
	"dates_criterion" text,
	"notes" text,
	"source" text,
	"original" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "legacy_code" text;--> statement-breakpoint
ALTER TABLE "history_adjustments" ADD CONSTRAINT "history_adjustments_import_id_history_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."history_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_adjustments" ADD CONSTRAINT "history_adjustments_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_billings" ADD CONSTRAINT "history_billings_import_id_history_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."history_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_billings" ADD CONSTRAINT "history_billings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_cost_items" ADD CONSTRAINT "history_cost_items_import_id_history_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."history_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_cost_items" ADD CONSTRAINT "history_cost_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_imports" ADD CONSTRAINT "history_imports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_imports" ADD CONSTRAINT "history_imports_undone_by_users_id_fk" FOREIGN KEY ("undone_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_issues" ADD CONSTRAINT "history_issues_import_id_history_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."history_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_issues" ADD CONSTRAINT "history_issues_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_partner_entries" ADD CONSTRAINT "history_partner_entries_import_id_history_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."history_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "history_reference_rows" ADD CONSTRAINT "history_reference_rows_import_id_history_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."history_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_history" ADD CONSTRAINT "project_history_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_history" ADD CONSTRAINT "project_history_import_id_history_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."history_imports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "history_adjustments_code_uq" ON "history_adjustments" USING btree ("import_id","code");--> statement-breakpoint
CREATE INDEX "history_adjustments_competence_idx" ON "history_adjustments" USING btree ("competence");--> statement-breakpoint
CREATE UNIQUE INDEX "history_billings_code_uq" ON "history_billings" USING btree ("import_id","code");--> statement-breakpoint
CREATE INDEX "history_billings_project_idx" ON "history_billings" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "history_billings_competence_idx" ON "history_billings" USING btree ("competence");--> statement-breakpoint
CREATE UNIQUE INDEX "history_cost_items_code_uq" ON "history_cost_items" USING btree ("import_id","code");--> statement-breakpoint
CREATE INDEX "history_cost_items_project_idx" ON "history_cost_items" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "history_imports_hash_idx" ON "history_imports" USING btree ("bundle_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "history_issues_code_uq" ON "history_issues" USING btree ("import_id","code");--> statement-breakpoint
CREATE INDEX "history_partner_entries_idx" ON "history_partner_entries" USING btree ("partner","competence");--> statement-breakpoint
CREATE INDEX "history_reference_rows_idx" ON "history_reference_rows" USING btree ("import_id","dataset");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_legacy_code_uq" ON "projects" USING btree ("legacy_code") WHERE "projects"."legacy_code" is not null and "projects"."deleted_at" is null;