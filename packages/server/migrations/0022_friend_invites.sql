ALTER TABLE "invites" ADD COLUMN "to_user" text;--> statement-breakpoint
ALTER TABLE "invites" ADD CONSTRAINT "invites_to_user_users_id_fk" FOREIGN KEY ("to_user") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invites_to_user" ON "invites" USING btree ("to_user");