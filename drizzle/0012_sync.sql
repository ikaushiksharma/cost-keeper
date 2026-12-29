CREATE TABLE "applied_ops" (
	"id" text PRIMARY KEY NOT NULL,
	"done" boolean DEFAULT false NOT NULL,
	"created" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "applied_op_created" ON "applied_ops" USING btree ("created");