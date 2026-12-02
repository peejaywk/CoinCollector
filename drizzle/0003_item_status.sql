CREATE TYPE "public"."item_status" AS ENUM('owned', 'sold', 'swapped', 'lost');--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "status" "item_status" DEFAULT 'owned' NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "status_date" date;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "sale_price" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "sale_currency" text;--> statement-breakpoint
CREATE INDEX "items_status" ON "items" USING btree ("status");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_status_date" CHECK (("items"."status" = 'owned') = ("items"."status_date" IS NULL));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_sale_only_when_sold" CHECK ("items"."status" = 'sold' OR ("items"."sale_price" IS NULL AND "items"."sale_currency" IS NULL));--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_sale_price_not_negative" CHECK ("items"."sale_price" IS NULL OR "items"."sale_price" >= 0);--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_sale_currency_code" CHECK ("items"."sale_currency" IS NULL OR "items"."sale_currency" ~ '^[A-Z]{3}$');