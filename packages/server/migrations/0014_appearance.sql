-- #112: user_appearance (new table: safe with the release still running).
CREATE TABLE "user_appearance" (
	"user_id" text PRIMARY KEY NOT NULL,
	"frame_id" text,
	"title_id" text,
	"pawn_color_id" text,
	"dice_id" text,
	"pawn_set_id" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_appearance" ADD CONSTRAINT "user_appearance_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;