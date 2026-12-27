CREATE TABLE "budgets" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"month" text NOT NULL,
	"category_id" text,
	"amount" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "schedules" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"revision" text NOT NULL,
	"name" text NOT NULL,
	"amount" integer NOT NULL,
	"account_id" text NOT NULL,
	"category_id" text NOT NULL,
	"unit" text NOT NULL,
	"frequency" integer NOT NULL,
	"anchor" integer NOT NULL,
	"due" date NOT NULL,
	"until" date,
	"automatic" boolean NOT NULL,
	"subscription" boolean NOT NULL,
	"paused" boolean NOT NULL
);
--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "budget_owner_month" ON "budgets" USING btree ("user_id","month");--> statement-breakpoint
CREATE INDEX "schedule_owner" ON "schedules" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "schedule_due" ON "schedules" USING btree ("automatic","paused","due");