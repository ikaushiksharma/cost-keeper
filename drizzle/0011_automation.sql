CREATE TABLE "merchant_rules" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"pattern" text NOT NULL,
	"exact" boolean NOT NULL,
	"category_id" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "telegram_users" ADD COLUMN "digest" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "telegram_users" ADD COLUMN "reminders" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "telegram_users" ADD COLUMN "last_notice" date;--> statement-breakpoint
ALTER TABLE "telegram_users" ADD COLUMN "pending" text;--> statement-breakpoint
ALTER TABLE "merchant_rules" ADD CONSTRAINT "merchant_rules_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "merchant_rule_owner" ON "merchant_rules" USING btree ("user_id");