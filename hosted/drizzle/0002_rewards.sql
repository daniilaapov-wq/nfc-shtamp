ALTER TABLE customers ADD COLUMN registered INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE visits(client TEXT NOT NULL REFERENCES customers(id), day INTEGER NOT NULL, PRIMARY KEY(day,client));
--> statement-breakpoint
CREATE TABLE campaigns(id TEXT PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,code TEXT UNIQUE,amount INTEGER NOT NULL,ends INTEGER NOT NULL,active INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE ledger(operation TEXT PRIMARY KEY,client TEXT NOT NULL REFERENCES customers(id),delta INTEGER NOT NULL,note TEXT NOT NULL,created INTEGER NOT NULL,campaign TEXT REFERENCES campaigns(id),UNIQUE(client,campaign));
--> statement-breakpoint
CREATE INDEX ledger_client ON ledger(client,created);
