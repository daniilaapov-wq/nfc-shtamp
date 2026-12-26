CREATE TABLE loyalty (id INTEGER PRIMARY KEY, config TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE sales(id TEXT PRIMARY KEY,client TEXT NOT NULL REFERENCES customers(id),created INTEGER NOT NULL,items TEXT NOT NULL,total INTEGER NOT NULL,discount INTEGER NOT NULL,earn INTEGER NOT NULL,paid INTEGER,nonce TEXT);
--> statement-breakpoint
CREATE INDEX customer_sales ON sales(client,paid);
--> statement-breakpoint
CREATE INDEX sales_time ON sales(created);
