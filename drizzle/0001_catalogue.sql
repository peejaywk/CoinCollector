CREATE TYPE "public"."origin" AS ENUM('numista', 'hand_entered');--> statement-breakpoint
CREATE TABLE "issues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"type_id" uuid NOT NULL,
	"origin" "origin" NOT NULL,
	"numista_issue_id" integer,
	"year" integer,
	"year_from" integer,
	"year_to" integer,
	"mint_mark" text,
	"mintage" bigint,
	"comment" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "issues_dated_or_undated" CHECK (("issues"."year" IS NOT NULL AND "issues"."year_from" IS NULL AND "issues"."year_to" IS NULL)
        OR ("issues"."year" IS NULL AND "issues"."year_from" IS NOT NULL AND "issues"."year_to" IS NOT NULL
          AND "issues"."year_from" <= "issues"."year_to")),
	CONSTRAINT "issues_mintage_not_negative" CHECK ("issues"."mintage" IS NULL OR "issues"."mintage" >= 0)
);
--> statement-breakpoint
CREATE TABLE "types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"origin" "origin" NOT NULL,
	"numista_id" integer,
	"issuer" text NOT NULL,
	"title" text NOT NULL,
	"denomination" text,
	"year_from" integer,
	"year_to" integer,
	"composition" text,
	"weight_grams" double precision,
	"diameter_mm" double precision,
	"thickness_mm" double precision,
	"shape" text,
	"notes" text,
	"obverse_image_url" text,
	"obverse_thumbnail_url" text,
	"obverse_copyright" text,
	"obverse_copyright_url" text,
	"obverse_licence_name" text,
	"obverse_licence_url" text,
	"reverse_image_url" text,
	"reverse_thumbnail_url" text,
	"reverse_copyright" text,
	"reverse_copyright_url" text,
	"reverse_licence_name" text,
	"reverse_licence_url" text,
	"last_refreshed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "types_year_range" CHECK ("types"."year_from" IS NULL OR "types"."year_to" IS NULL OR "types"."year_from" <= "types"."year_to")
);
--> statement-breakpoint
ALTER TABLE "issues" ADD CONSTRAINT "issues_type_id_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issues_type_id" ON "issues" USING btree ("type_id");--> statement-breakpoint
CREATE UNIQUE INDEX "issues_numista_issue_id_unique" ON "issues" USING btree ("numista_issue_id");--> statement-breakpoint
CREATE UNIQUE INDEX "types_numista_id_unique" ON "types" USING btree ("numista_id");--> statement-breakpoint
CREATE INDEX "types_issuer" ON "types" USING btree ("issuer");