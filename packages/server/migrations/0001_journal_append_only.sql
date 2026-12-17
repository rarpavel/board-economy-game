-- #62: the journal is append-only (D82, ADR 0003 §4). UPDATE is rejected; DELETE stays for the retention job (#122).
CREATE FUNCTION "journal_reject_update"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'journal is append-only' USING ERRCODE = 'restrict_violation';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "journal_append_only" BEFORE UPDATE ON "journal" FOR EACH ROW EXECUTE FUNCTION "journal_reject_update"();
