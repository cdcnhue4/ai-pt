CREATE TYPE "public"."activity_level" AS ENUM('sedentary', 'light', 'moderate', 'active', 'very_active');--> statement-breakpoint
CREATE TYPE "public"."cooking_time" AS ENUM('none', 'quick', 'medium', 'long');--> statement-breakpoint
CREATE TYPE "public"."diet_type" AS ENUM('none', 'vegetarian', 'vegan', 'pescatarian');--> statement-breakpoint
CREATE TYPE "public"."eating_pattern" AS ENUM('home', 'out', 'mixed');--> statement-breakpoint
CREATE TYPE "public"."meal_type" AS ENUM('breakfast', 'lunch', 'dinner', 'snack');--> statement-breakpoint
CREATE TYPE "public"."nutrition_goal" AS ENUM('gain_muscle', 'lose_fat', 'maintain', 'general_health');--> statement-breakpoint
CREATE TYPE "public"."target_mode" AS ENUM('auto', 'custom');--> statement-breakpoint
CREATE TABLE "food_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"logged_on" date NOT NULL,
	"meal" "meal_type" NOT NULL,
	"food_id" text NOT NULL,
	"food_name" text NOT NULL,
	"grams" real NOT NULL,
	"serving_label" text NOT NULL,
	"serving_qty" real NOT NULL,
	"kcal" real NOT NULL,
	"protein" real NOT NULL,
	"carbs" real NOT NULL,
	"fat" real NOT NULL,
	"confidence" text NOT NULL,
	"plan_item_id" uuid,
	"client_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "food_logs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "foods" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name_vi" text NOT NULL,
	"aliases" text[] DEFAULT '{}' NOT NULL,
	"category" text NOT NULL,
	"description" text,
	"kcal" real NOT NULL,
	"protein" real NOT NULL,
	"carbs" real NOT NULL,
	"fat" real NOT NULL,
	"fiber" real,
	"sugar" real,
	"sodium_mg" real,
	"servings" jsonb NOT NULL,
	"recipe" jsonb,
	"ingredient_ids" text[] DEFAULT '{}' NOT NULL,
	"allergens" text[] DEFAULT '{}' NOT NULL,
	"animals" text[] DEFAULT '{}' NOT NULL,
	"meal_types" text[] DEFAULT '{}' NOT NULL,
	"context" text DEFAULT 'both' NOT NULL,
	"prep_minutes" smallint DEFAULT 0 NOT NULL,
	"price_vnd" integer,
	"price_note" text,
	"prep_steps" text[],
	"assumptions" text,
	"source_name" text NOT NULL,
	"source_ref" text,
	"source_url" text,
	"confidence" text NOT NULL,
	"search_text" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "foods" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "meal_plan_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"meal_plan_id" uuid NOT NULL,
	"meal" "meal_type" NOT NULL,
	"position" smallint NOT NULL,
	"food_id" text NOT NULL,
	"grams" real NOT NULL,
	"serving_label" text NOT NULL,
	"serving_qty" real NOT NULL,
	"reason" text,
	"alternatives" text[] DEFAULT '{}' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meal_plan_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "meal_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"plan_date" date NOT NULL,
	"source" text NOT NULL,
	"ai_model" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meal_plans" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "nutrition_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"goal" "nutrition_goal" NOT NULL,
	"activity_level" "activity_level" NOT NULL,
	"daily_budget_vnd" integer,
	"eating_pattern" "eating_pattern" NOT NULL,
	"meals_per_day" smallint NOT NULL,
	"cooking_time" "cooking_time" NOT NULL,
	"diet_type" "diet_type" DEFAULT 'none' NOT NULL,
	"allergies" text[] DEFAULT '{}' NOT NULL,
	"allergy_notes" text,
	"restrictions" text[] DEFAULT '{}' NOT NULL,
	"likes" text[] DEFAULT '{}' NOT NULL,
	"dislikes" text[] DEFAULT '{}' NOT NULL,
	"health_flags" text[] DEFAULT '{}' NOT NULL,
	"target_mode" "target_mode" DEFAULT 'auto' NOT NULL,
	"target_kcal" smallint,
	"target_protein" smallint,
	"target_carbs" smallint,
	"target_fat" smallint,
	"custom_basis_kcal" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "nutrition_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_food_id_foods_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."foods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "food_logs" ADD CONSTRAINT "food_logs_plan_item_id_meal_plan_items_id_fk" FOREIGN KEY ("plan_item_id") REFERENCES "public"."meal_plan_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_plan_items" ADD CONSTRAINT "meal_plan_items_meal_plan_id_meal_plans_id_fk" FOREIGN KEY ("meal_plan_id") REFERENCES "public"."meal_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_plan_items" ADD CONSTRAINT "meal_plan_items_food_id_foods_id_fk" FOREIGN KEY ("food_id") REFERENCES "public"."foods"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meal_plans" ADD CONSTRAINT "meal_plans_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nutrition_profiles" ADD CONSTRAINT "nutrition_profiles_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "food_logs_user_day_idx" ON "food_logs" USING btree ("user_id","logged_on");--> statement-breakpoint
CREATE UNIQUE INDEX "food_logs_plan_item_idx" ON "food_logs" USING btree ("plan_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "food_logs_user_client_idx" ON "food_logs" USING btree ("user_id","client_id");--> statement-breakpoint
CREATE INDEX "foods_category_idx" ON "foods" USING btree ("category");--> statement-breakpoint
CREATE INDEX "meal_plan_items_plan_idx" ON "meal_plan_items" USING btree ("meal_plan_id");--> statement-breakpoint
CREATE UNIQUE INDEX "meal_plans_user_date_idx" ON "meal_plans" USING btree ("user_id","plan_date");