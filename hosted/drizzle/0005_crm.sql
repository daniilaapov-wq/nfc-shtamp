ALTER TABLE sales ADD COLUMN stage INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE sales ADD COLUMN reduction INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE sales ADD COLUMN comeback INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE sales ADD COLUMN changed INTEGER;
--> statement-breakpoint
UPDATE sales SET stage=5, changed=paid WHERE paid IS NOT NULL;
--> statement-breakpoint
CREATE INDEX sale_queue ON sales(stage,changed);
--> statement-breakpoint
CREATE TABLE profiles(client TEXT PRIMARY KEY REFERENCES customers(id),name TEXT NOT NULL,birthday TEXT NOT NULL,notes TEXT NOT NULL,percent INTEGER NOT NULL);
--> statement-breakpoint
ALTER TABLE campaigns ADD COLUMN audience TEXT NOT NULL DEFAULT 'all';
--> statement-breakpoint
CREATE TABLE rules(id INTEGER PRIMARY KEY,firstGift INTEGER NOT NULL,tenth INTEGER NOT NULL,bday INTEGER NOT NULL,winback INTEGER NOT NULL);
--> statement-breakpoint
INSERT INTO rules VALUES(1,0,0,0,0);
--> statement-breakpoint
CREATE INDEX visits_client ON visits(client,day);
