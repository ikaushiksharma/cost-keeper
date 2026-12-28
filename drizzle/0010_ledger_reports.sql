CREATE TABLE "reimbursements" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"person" text NOT NULL,
	"amount" integer NOT NULL,
	"original_id" text,
	"settlement_id" text,
	"created" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "opening" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "type" text DEFAULT 'Bank' NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "linked_id" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "returned" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "reimbursements" ADD CONSTRAINT "reimbursements_original_id_transactions_id_fk" FOREIGN KEY ("original_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reimbursements" ADD CONSTRAINT "reimbursements_settlement_id_transactions_id_fk" FOREIGN KEY ("settlement_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reimbursement_owner" ON "reimbursements" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_linked_id_transactions_id_fk" FOREIGN KEY ("linked_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_link_idx" ON "transactions" USING btree ("linked_id");--> statement-breakpoint
CREATE INDEX "transactions_account_date_idx" ON "transactions" USING btree ("account_id","date");
--> statement-breakpoint
-- Release the reserved return amount when a credit is undone, including bulk deletes.
CREATE FUNCTION release_return() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE transactions SET returned = returned - OLD.amount WHERE id = OLD.linked_id;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER release_return_after_delete AFTER DELETE ON transactions
FOR EACH ROW WHEN (OLD.source IN ('refund','reimbursement') AND OLD.linked_id IS NOT NULL)
EXECUTE FUNCTION release_return();
