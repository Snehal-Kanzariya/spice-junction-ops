import type Database from "better-sqlite3";

/**
 * Ordered, append-only list of schema migrations.
 *
 * The database records how many have run in `PRAGMA user_version`, so each
 * migration runs exactly once. Later modules (orders, billing, ...) add new
 * entries to the END of this list; never edit one that has already shipped.
 */
export interface Migration {
  name: string;
  up: (db: Database.Database) => void;
}

export const migrations: Migration[] = [
  {
    name: "001_table_management",
    up: (db) => {
      db.exec(`
        CREATE TABLE sections (
          id          TEXT PRIMARY KEY,           -- 'indoor' | 'patio' | 'private'
          name        TEXT NOT NULL,
          sort_order  INTEGER NOT NULL
        );

        -- An active merge of two or more tables for one large party.
        CREATE TABLE table_groups (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          party_size  INTEGER NOT NULL,
          opened_at   TEXT NOT NULL,
          closed_at   TEXT,                       -- NULL while the group is active
          created_at  TEXT NOT NULL
        );

        CREATE TABLE dining_tables (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          number      INTEGER NOT NULL UNIQUE,
          section_id  TEXT NOT NULL REFERENCES sections(id),
          capacity    INTEGER NOT NULL CHECK (capacity > 0),
          status      TEXT NOT NULL DEFAULT 'free'
                      CHECK (status IN ('free', 'occupied', 'reserved', 'cleaning')),
          party_size  INTEGER,                    -- set while occupied
          opened_at   TEXT,                       -- set while occupied
          group_id    INTEGER REFERENCES table_groups(id),
          updated_at  TEXT NOT NULL
        );
        CREATE INDEX idx_dining_tables_section ON dining_tables(section_id);
        CREATE INDEX idx_dining_tables_group ON dining_tables(group_id);

        -- Audit trail of every table state change (useful for later reporting).
        CREATE TABLE table_events (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          table_id    INTEGER NOT NULL REFERENCES dining_tables(id),
          event       TEXT NOT NULL,
          details     TEXT,
          created_at  TEXT NOT NULL
        );
        CREATE INDEX idx_table_events_table ON table_events(table_id);
      `);
    },
  },
  {
    name: "002_billing_pos",
    up: (db) => {
      // All money is stored as whole paise (1 rupee = 100 paise) to avoid rounding drift.
      db.exec(`
        CREATE TABLE menu_categories (
          id          TEXT PRIMARY KEY,
          name        TEXT NOT NULL,
          sort_order  INTEGER NOT NULL
        );

        CREATE TABLE menu_items (
          id           INTEGER PRIMARY KEY AUTOINCREMENT,
          category_id  TEXT NOT NULL REFERENCES menu_categories(id),
          name         TEXT NOT NULL,
          price        INTEGER NOT NULL CHECK (price >= 0),
          is_veg       INTEGER NOT NULL DEFAULT 1,
          active       INTEGER NOT NULL DEFAULT 1,
          sort_order   INTEGER NOT NULL
        );

        CREATE TABLE coupons (
          code         TEXT PRIMARY KEY,
          description  TEXT NOT NULL,
          kind         TEXT NOT NULL CHECK (kind IN ('percent', 'flat')),
          value        REAL NOT NULL,             -- percent, or paise for flat
          min_order    INTEGER NOT NULL DEFAULT 0,
          active       INTEGER NOT NULL DEFAULT 1
        );

        -- One open order per table per seating. Merged tables keep their own
        -- orders; the bill combines them.
        CREATE TABLE orders (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          table_id    INTEGER NOT NULL REFERENCES dining_tables(id),
          status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'paid', 'cancelled')),
          bill_id     INTEGER,
          created_at  TEXT NOT NULL,
          closed_at   TEXT
        );
        CREATE INDEX idx_orders_table ON orders(table_id, status);

        -- Kitchen order tickets: one per table each time items are sent.
        CREATE TABLE kots (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id    INTEGER NOT NULL REFERENCES orders(id),
          table_id    INTEGER NOT NULL REFERENCES dining_tables(id),
          created_at  TEXT NOT NULL
        );

        CREATE TABLE order_items (
          id            INTEGER PRIMARY KEY AUTOINCREMENT,
          order_id      INTEGER NOT NULL REFERENCES orders(id),
          menu_item_id  INTEGER NOT NULL REFERENCES menu_items(id),
          name          TEXT NOT NULL,            -- copied so old bills never change
          unit_price    INTEGER NOT NULL,
          quantity      INTEGER NOT NULL CHECK (quantity > 0),
          status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent')),
          kot_id        INTEGER REFERENCES kots(id),
          created_at    TEXT NOT NULL,
          sent_at       TEXT
        );
        CREATE INDEX idx_order_items_order ON order_items(order_id);

        CREATE TABLE bills (
          id              INTEGER PRIMARY KEY AUTOINCREMENT,
          bill_no         TEXT UNIQUE,
          status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'paid', 'cancelled')),
          lead_table_id   INTEGER NOT NULL REFERENCES dining_tables(id),
          table_numbers   TEXT NOT NULL,
          section_name    TEXT NOT NULL,
          discount_type   TEXT NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none', 'flat', 'percent', 'coupon')),
          discount_value  REAL NOT NULL DEFAULT 0,
          coupon_code     TEXT,
          split_mode      TEXT NOT NULL DEFAULT 'none' CHECK (split_mode IN ('none', 'even', 'items')),
          split_guests    INTEGER NOT NULL DEFAULT 1,
          subtotal        INTEGER,
          discount_amount INTEGER,
          cgst            INTEGER,
          sgst            INTEGER,
          round_off       INTEGER,
          grand_total     INTEGER,
          created_at      TEXT NOT NULL,
          updated_at      TEXT NOT NULL,
          paid_at         TEXT
        );

        -- Which tables a bill covers (more than one for merged tables).
        CREATE TABLE bill_tables (
          bill_id   INTEGER NOT NULL REFERENCES bills(id),
          table_id  INTEGER NOT NULL REFERENCES dining_tables(id),
          PRIMARY KEY (bill_id, table_id)
        );

        -- Frozen copy of the bill's lines, written when the bill is paid.
        CREATE TABLE bill_lines (
          id             INTEGER PRIMARY KEY AUTOINCREMENT,
          bill_id        INTEGER NOT NULL REFERENCES bills(id),
          order_item_id  INTEGER NOT NULL,
          table_number   INTEGER NOT NULL,
          name           TEXT NOT NULL,
          quantity       INTEGER NOT NULL,
          unit_price     INTEGER NOT NULL
        );

        -- Split by items: which guest pays for each single unit of an order line.
        CREATE TABLE bill_assignments (
          bill_id        INTEGER NOT NULL REFERENCES bills(id),
          order_item_id  INTEGER NOT NULL,
          unit_index     INTEGER NOT NULL,
          guest_no       INTEGER NOT NULL,
          PRIMARY KEY (bill_id, order_item_id, unit_index)
        );

        CREATE TABLE bill_payments (
          id          INTEGER PRIMARY KEY AUTOINCREMENT,
          bill_id     INTEGER NOT NULL REFERENCES bills(id),
          guest_no    INTEGER NOT NULL,           -- 1 when the bill is not split
          method      TEXT NOT NULL CHECK (method IN ('cash', 'card', 'upi')),
          amount      INTEGER NOT NULL,
          created_at  TEXT NOT NULL
        );
      `);
      seedMenu(db);
    },
  },
  {
    name: "003_reporting_fields",
    up: (db) => {
      // Reports need the guest count and seating time of each settled bill.
      db.exec(`
        ALTER TABLE bills ADD COLUMN covers INTEGER;
        ALTER TABLE bills ADD COLUMN seated_at TEXT;
        CREATE INDEX idx_bills_paid_at ON bills(status, paid_at);
      `);
      backfillSeating(db);
    },
  },
];

/**
 * Fills covers and seating time for bills paid before migration 003, using the
 * table activity log (the last "opened" or "merged" entry for the bill's lead
 * table before it was paid).
 */
function backfillSeating(db: Database.Database) {
  const bills = db
    .prepare("SELECT id, lead_table_id, paid_at FROM bills WHERE status = 'paid' AND covers IS NULL")
    .all() as { id: number; lead_table_id: number; paid_at: string }[];
  const findEvent = db.prepare(
    `SELECT details, created_at FROM table_events
      WHERE table_id = ? AND event IN ('opened', 'merged') AND created_at <= ?
      ORDER BY created_at DESC, id DESC LIMIT 1`
  );
  const findFirstOpen = db.prepare(
    `SELECT MIN(last_open) AS t FROM (
       SELECT MAX(created_at) AS last_open FROM table_events
        WHERE table_id IN (SELECT table_id FROM bill_tables WHERE bill_id = ?) AND event = 'opened' AND created_at <= ?
        GROUP BY table_id)`
  );
  const update = db.prepare("UPDATE bills SET covers = ?, seated_at = ? WHERE id = ?");
  for (const b of bills) {
    const ev = findEvent.get(b.lead_table_id, b.paid_at) as { details: string | null; created_at: string } | undefined;
    if (!ev) continue;
    const m = /party of (\d+)/.exec(ev.details ?? "");
    const firstOpen = (findFirstOpen.get(b.id, b.paid_at) as { t: string | null }).t;
    // A merged group's seating began when its first table was opened.
    const seatedAt = firstOpen && firstOpen < ev.created_at ? firstOpen : ev.created_at;
    update.run(m ? Number(m[1]) : null, seatedAt, b.id);
  }
}

// Sample menu and coupons, inserted once by migration 002.
function seedMenu(db: Database.Database) {
  const categories: [string, string][] = [
    ["starters", "Starters"],
    ["mains", "Main Course"],
    ["breads", "Breads"],
    ["rice", "Rice & Biryani"],
    ["beverages", "Beverages"],
    ["desserts", "Desserts"],
  ];
  // [category, name, price in rupees, veg]
  const items: [string, string, number, boolean][] = [
    ["starters", "Paneer Tikka", 280, true],
    ["starters", "Veg Samosa (2 pcs)", 120, true],
    ["starters", "Hara Bhara Kebab", 240, true],
    ["starters", "Chicken 65", 320, false],
    ["mains", "Paneer Butter Masala", 320, true],
    ["mains", "Dal Makhani", 260, true],
    ["mains", "Butter Chicken", 380, false],
    ["mains", "Mutton Rogan Josh", 450, false],
    ["breads", "Tandoori Roti", 35, true],
    ["breads", "Butter Naan", 60, true],
    ["breads", "Garlic Naan", 75, true],
    ["breads", "Laccha Paratha", 70, true],
    ["rice", "Jeera Rice", 160, true],
    ["rice", "Veg Dum Biryani", 280, true],
    ["rice", "Chicken Dum Biryani", 340, false],
    ["beverages", "Masala Chai", 50, true],
    ["beverages", "Sweet Lassi", 90, true],
    ["beverages", "Fresh Lime Soda", 80, true],
    ["desserts", "Gulab Jamun (2 pcs)", 110, true],
    ["desserts", "Rasmalai", 140, true],
    ["desserts", "Kulfi Falooda", 160, true],
  ];
  const coupons: [string, string, "percent" | "flat", number, number][] = [
    ["WELCOME10", "10% off the bill", "percent", 10, 0],
    ["FLAT100", "Rs. 100 off on orders above Rs. 500", "flat", 10000, 50000],
    ["FEAST15", "15% off on orders above Rs. 2,000", "percent", 15, 200000],
  ];

  const insCat = db.prepare("INSERT INTO menu_categories (id, name, sort_order) VALUES (?, ?, ?)");
  categories.forEach(([id, name], i) => insCat.run(id, name, i + 1));
  const insItem = db.prepare(
    "INSERT INTO menu_items (category_id, name, price, is_veg, sort_order) VALUES (?, ?, ?, ?, ?)"
  );
  items.forEach(([cat, name, rupees, veg], i) => insItem.run(cat, name, rupees * 100, veg ? 1 : 0, i + 1));
  const insCoupon = db.prepare(
    "INSERT INTO coupons (code, description, kind, value, min_order) VALUES (?, ?, ?, ?, ?)"
  );
  coupons.forEach((c) => insCoupon.run(...c));
}

export function runMigrations(db: Database.Database) {
  const current = db.pragma("user_version", { simple: true }) as number;
  for (let i = current; i < migrations.length; i++) {
    const m = migrations[i];
    db.transaction(() => {
      m.up(db);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
}
