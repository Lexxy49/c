-- =======================================================
-- CofAI Coffee Disease & Pest Detection System
-- Supabase Migration: Initial Schema & RLS Policies
-- =======================================================

CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  auth_uid UUID UNIQUE,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT DEFAULT '',
  role TEXT NOT NULL DEFAULT 'Farmer' CHECK (role IN ('Farmer', 'Agricultural Officer', 'Administrator')),
  county TEXT NOT NULL DEFAULT 'Kiambu County',
  avatar TEXT DEFAULT '',
  farm_name TEXT DEFAULT '',
  created_date TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.lands (
  id TEXT PRIMARY KEY,
  farmer_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  farmer_name TEXT DEFAULT '',
  land_name TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  area_size DOUBLE PRECISION NOT NULL DEFAULT 0,
  location_description TEXT DEFAULT '',
  coffee_variety TEXT DEFAULT '',
  county TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Healthy',
  total_scans INTEGER NOT NULL DEFAULT 0,
  last_scan_date TEXT DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_lands_farmer_id ON public.lands(farmer_id);

CREATE TABLE IF NOT EXISTS public.predictions (
  id TEXT PRIMARY KEY,
  scan_id TEXT,
  land_id TEXT REFERENCES public.lands(id) ON DELETE SET NULL,
  land_name TEXT DEFAULT '',
  farmer_id TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  farmer_name TEXT DEFAULT '',
  user_id TEXT DEFAULT '',
  user_name TEXT DEFAULT '',
  user_role TEXT DEFAULT 'Farmer',
  image_id TEXT DEFAULT '',
  image_url TEXT DEFAULT '',
  image_path TEXT DEFAULT '',
  disease_class TEXT NOT NULL DEFAULT 'Healthy',
  disease_detected TEXT DEFAULT '',
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  probabilities JSONB NOT NULL DEFAULT '{}'::jsonb,
  prediction_time_ms INTEGER NOT NULL DEFAULT 0,
  engine TEXT DEFAULT '',
  treatment JSONB NOT NULL DEFAULT '{}'::jsonb,
  timestamp TEXT NOT NULL DEFAULT '',
  scan_date TEXT DEFAULT '',
  location TEXT DEFAULT '',
  latitude DOUBLE PRECISION DEFAULT 0,
  longitude DOUBLE PRECISION DEFAULT 0,
  image_quality TEXT DEFAULT 'Good',
  resolution TEXT DEFAULT '1920x1080',
  log_registered BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE INDEX IF NOT EXISTS idx_predictions_land_id ON public.predictions(land_id);
CREATE INDEX IF NOT EXISTS idx_predictions_farmer_id ON public.predictions(farmer_id);

CREATE TABLE IF NOT EXISTS public.scan_reviews (
  id TEXT PRIMARY KEY,
  scan_id TEXT NOT NULL REFERENCES public.predictions(id) ON DELETE CASCADE,
  reviewer_id TEXT DEFAULT '',
  reviewer_name TEXT NOT NULL,
  reviewer_role TEXT NOT NULL,
  rating INTEGER NOT NULL DEFAULT 5,
  field_status TEXT NOT NULL DEFAULT 'Confirmed',
  comment TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_scan_reviews_scan_id ON public.scan_reviews(scan_id);

CREATE TABLE IF NOT EXISTS public.alerts (
  id TEXT PRIMARY KEY,
  alert_id TEXT,
  origin_scan_id TEXT DEFAULT '',
  origin_land_id TEXT DEFAULT '',
  origin_land_name TEXT DEFAULT '',
  target_farmer_id TEXT REFERENCES public.users(id) ON DELETE CASCADE,
  target_farmer_name TEXT DEFAULT '',
  target_land_id TEXT REFERENCES public.lands(id) ON DELETE CASCADE,
  target_land_name TEXT DEFAULT '',
  disease_detected TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'High',
  distance_km DOUBLE PRECISION NOT NULL DEFAULT 0,
  radius_km DOUBLE PRECISION NOT NULL DEFAULT 10,
  alert_type TEXT NOT NULL DEFAULT 'proximity_alert',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unread',
  created_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_alerts_target_farmer ON public.alerts(target_farmer_id);
CREATE INDEX IF NOT EXISTS idx_alerts_target_land ON public.alerts(target_land_id);

CREATE TABLE IF NOT EXISTS public.dataset_items (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  disease_class TEXT NOT NULL,
  location TEXT DEFAULT '',
  source TEXT DEFAULT '',
  upload_date TEXT DEFAULT '',
  quality TEXT DEFAULT 'High',
  resolution TEXT DEFAULT '1920x1080',
  file_size TEXT DEFAULT '',
  farmer_name TEXT DEFAULT '',
  image_url TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.advisories (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  county TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'Medium',
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.alert_settings (
  id INTEGER PRIMARY KEY DEFAULT 1,
  min_infected_leaves INTEGER NOT NULL DEFAULT 5,
  min_scan_area_ha DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  alert_radius_km DOUBLE PRECISION NOT NULL DEFAULT 10.0,
  max_alerts_per_trigger INTEGER NOT NULL DEFAULT 25,
  rolling_window_days INTEGER NOT NULL DEFAULT 7,
  updated_by TEXT DEFAULT 'System Default',
  updated_at TEXT DEFAULT ''
);

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scan_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataset_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advisories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_settings ENABLE ROW LEVEL SECURITY;
