CREATE TABLE sms_requests(id TEXT PRIMARY KEY, phone TEXT NOT NULL, purpose TEXT NOT NULL, source TEXT NOT NULL, created INTEGER NOT NULL, proof TEXT, attempts INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE INDEX sms_time ON sms_requests(created);
--> statement-breakpoint
CREATE INDEX sms_number ON sms_requests(phone,created);
