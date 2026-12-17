PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS venues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  address TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS venue_sections (
  id TEXT PRIMARY KEY,
  venue_id TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#6366f1',
  sort_order INTEGER NOT NULL DEFAULT 0,
  default_price REAL NOT NULL DEFAULT 75
);

CREATE TABLE IF NOT EXISTS venue_seats (
  id TEXT PRIMARY KEY,
  venue_id TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  section_id TEXT NOT NULL REFERENCES venue_sections(id) ON DELETE CASCADE,
  row_label TEXT NOT NULL,
  seat_number INTEGER NOT NULL,
  label TEXT NOT NULL,
  is_accessible INTEGER NOT NULL DEFAULT 0,
  is_blocked INTEGER NOT NULL DEFAULT 0,
  UNIQUE(section_id, row_label, seat_number)
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  venue_id TEXT NOT NULL REFERENCES venues(id),
  title TEXT NOT NULL,
  genre TEXT NOT NULL CHECK(genre IN ('Concert', 'Comedy', 'Sports')),
  city TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT,
  starts_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'UPCOMING' CHECK(status IN ('UPCOMING', 'CANCELLED', 'COMPLETED')),
  waiting_room_enabled INTEGER NOT NULL DEFAULT 0,
  max_tickets_per_user INTEGER NOT NULL DEFAULT 6,
  hold_duration_seconds INTEGER NOT NULL DEFAULT 480,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS event_section_pricing (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  section_id TEXT NOT NULL REFERENCES venue_sections(id) ON DELETE CASCADE,
  category_name TEXT NOT NULL,
  price REAL NOT NULL,
  UNIQUE(event_id, section_id)
);

CREATE TABLE IF NOT EXISTS event_seat_overrides (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  seat_id TEXT NOT NULL REFERENCES venue_seats(id) ON DELETE CASCADE,
  is_blocked INTEGER NOT NULL DEFAULT 0,
  is_accessible INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, seat_id)
);

CREATE TABLE IF NOT EXISTS seat_holds (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  seat_id TEXT NOT NULL REFERENCES venue_seats(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  user_email TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  UNIQUE(event_id, seat_id)
);

CREATE TABLE IF NOT EXISTS waiting_room_entries (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'WAITING' CHECK(status IN ('WAITING', 'ADMITTED', 'EXPIRED')),
  queue_number INTEGER NOT NULL,
  joined_at TEXT NOT NULL,
  admitted_at TEXT,
  UNIQUE(event_id, user_id)
);

CREATE TABLE IF NOT EXISTS promo_codes (
  code TEXT PRIMARY KEY,
  discount_type TEXT NOT NULL CHECK(discount_type IN ('PERCENT', 'FLAT')),
  discount_value REAL NOT NULL,
  min_subtotal REAL NOT NULL DEFAULT 0,
  max_uses INTEGER NOT NULL DEFAULT 100,
  used_count INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  expires_at TEXT
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_email TEXT NOT NULL,
  subtotal REAL NOT NULL,
  service_fee REAL NOT NULL,
  discount_amount REAL NOT NULL DEFAULT 0,
  total_amount REAL NOT NULL,
  promo_code TEXT,
  accessibility_declared INTEGER NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'PAID' CHECK(payment_status IN ('PAID', 'REFUNDED')),
  payment_reference TEXT NOT NULL,
  created_at TEXT NOT NULL,
  refunded_at TEXT
);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id),
  seat_id TEXT NOT NULL REFERENCES venue_seats(id),
  section_name TEXT NOT NULL,
  category_name TEXT NOT NULL,
  seat_label TEXT NOT NULL,
  price REAL NOT NULL,
  is_accessible INTEGER NOT NULL DEFAULT 0,
  owner_email TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  qr_token TEXT NOT NULL UNIQUE,
  qr_version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'VALID' CHECK(status IN ('VALID', 'USED', 'REFUNDED')),
  scanned_at TEXT,
  scanned_gate TEXT,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_active_ticket_seat
  ON tickets(event_id, seat_id)
  WHERE status != 'REFUNDED';

CREATE TABLE IF NOT EXISTS ticket_transfers (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  from_email TEXT NOT NULL,
  to_email TEXT NOT NULL,
  old_qr_token TEXT NOT NULL UNIQUE,
  new_qr_token TEXT NOT NULL,
  transferred_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gate_scans (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  ticket_id TEXT,
  qr_token TEXT NOT NULL,
  gate_name TEXT NOT NULL,
  result TEXT NOT NULL,
  scanned_at TEXT NOT NULL,
  synced_from_offline INTEGER NOT NULL DEFAULT 0
);
