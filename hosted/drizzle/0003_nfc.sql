CREATE TABLE dock (id INTEGER PRIMARY KEY, digest TEXT NOT NULL, seen INTEGER);
--> statement-breakpoint
CREATE TABLE tags (uid TEXT PRIMARY KEY, name TEXT NOT NULL, blocked INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE scans (id TEXT PRIMARY KEY, uid TEXT NOT NULL, created INTEGER NOT NULL, result TEXT NOT NULL, client TEXT REFERENCES customers(id), receipt TEXT);
--> statement-breakpoint
CREATE INDEX scans_by_uid ON scans(uid,created);
