CREATE TABLE customers (id TEXT PRIMARY KEY, phone TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, digest TEXT NOT NULL, purchased INTEGER NOT NULL DEFAULT 0, issued INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, customer TEXT NOT NULL REFERENCES customers(id), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE stamps (token TEXT PRIMARY KEY, customer TEXT NOT NULL REFERENCES customers(id), amount INTEGER NOT NULL, expires INTEGER NOT NULL, used INTEGER);
