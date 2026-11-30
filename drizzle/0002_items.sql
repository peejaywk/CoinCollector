CREATE TYPE "public"."finish" AS ENUM('business_strike', 'proof', 'specimen');--> statement-breakpoint
CREATE TYPE "public"."grade" AS ENUM('G', 'VG', 'F', 'VF', 'EF', 'AU', 'UNC');--> statement-breakpoint
CREATE TABLE "items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"issue_id" uuid NOT NULL,
	"grade" "grade" NOT NULL,
	"finish" "finish" NOT NULL,
	"slab_company" text,
	"slab_grade" text,
	"slab_number" text,
	"location_id" uuid,
	"position" text,
	"acquired_on" date,
	"acquisition_source" text,
	"price" numeric(12, 2),
	"currency" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "items_slab_grade_complete" CHECK (("items"."slab_company" IS NULL AND "items"."slab_grade" IS NULL AND "items"."slab_number" IS NULL)
        OR ("items"."slab_company" IS NOT NULL AND "items"."slab_grade" IS NOT NULL)),
	CONSTRAINT "items_position_needs_location" CHECK ("items"."position" IS NULL OR "items"."location_id" IS NOT NULL),
	CONSTRAINT "items_price_not_negative" CHECK ("items"."price" IS NULL OR "items"."price" >= 0),
	CONSTRAINT "items_currency_code" CHECK ("items"."currency" IS NULL OR "items"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_issue_id_issues_id_fk" FOREIGN KEY ("issue_id") REFERENCES "public"."issues"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "items_issue_id" ON "items" USING btree ("issue_id");--> statement-breakpoint
CREATE INDEX "items_location_id" ON "items" USING btree ("location_id");