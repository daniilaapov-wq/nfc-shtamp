CREATE TABLE bonus_log (operation TEXT PRIMARY KEY, nonce TEXT NOT NULL, client TEXT NOT NULL REFERENCES customers(id), actor TEXT NOT NULL REFERENCES customers(id), action TEXT NOT NULL, created INTEGER NOT NULL, paid INTEGER NOT NULL, given INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX bonus_by_client ON bonus_log(client,created);
