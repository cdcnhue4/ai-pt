CREATE UNIQUE INDEX "set_logs_session_exercise_set_idx" ON "set_logs" USING btree ("session_id","exercise_id","set_number");--> statement-breakpoint
CREATE INDEX "set_logs_exercise_idx" ON "set_logs" USING btree ("exercise_id");--> statement-breakpoint
CREATE INDEX "workout_sessions_user_started_idx" ON "workout_sessions" USING btree ("user_id","started_at");