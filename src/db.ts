import mysql from 'mysql2/promise';
import fs from 'fs';
import path from 'path';

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  county: string;
  avatar?: string;
  farmName?: string;
  createdDate?: string;
  created_at?: string;
}

export interface Land {
  id: string;
  farmer_id: string;
  farmer_name?: string;
  land_name: string;
  latitude: number;
  longitude: number;
  area_size?: number; // Acres / Ha
  location_description?: string;
  coffee_variety?: string;
  county?: string;
  status?: 'Healthy' | 'Coffee Leaf Rust' | 'Spider Mites' | 'Under Surveillance';
  total_scans?: number;
  last_scan_date?: string;
  created_at?: string;
}

export interface ScanReview {
  id: string;
  scan_id: string;
  reviewer_name: string;
  reviewer_role: string;
  rating: number;
  field_status: 'Confirmed' | 'Treated' | 'Monitoring' | 'Needs Re-scan';
  comment: string;
  created_at: string;
}

export interface ScanRecord {
  id: string;
  scan_id?: string;
  land_id: string;
  land_name?: string;
  farmer_id: string;
  farmer_name?: string;
  userId?: string;
  userName?: string;
  userRole?: string;
  imageId?: string;
  imageUrl: string;
  image_path?: string;
  diseaseClass: string;
  disease_detected?: string;
  confidenceScore: number;
  confidence_score?: number;
  probabilities: Record<string, number>;
  predictionTimeMs: number;
  engine?: string;
  treatment: {
    recommendedTreatment?: string[];
    summary?: string;
    severity?: string;
    fungicideApplication?: string;
    culturalPractices?: string;
    scientificName?: string;
  };
  timestamp: string;
  scan_date?: string;
  location?: string;
  latitude?: number;
  longitude?: number;
  imageQuality?: string;
  resolution?: string;
  log_registered?: boolean;
  reviews?: ScanReview[];
  review_count?: number;
}

export interface AlertRecord {
  id: string;
  alert_id?: string;
  origin_scan_id: string;
  origin_land_id: string;
  origin_land_name: string;
  target_farmer_id: string;
  target_farmer_name?: string;
  target_land_id: string;
  target_land_name: string;
  disease_detected: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  distance_km: number;
  radius_km: number;
  alert_type: 'proximity_alert' | 'scan_reminder' | 'outbreak_warning';
  message: string;
  status: 'unread' | 'read' | 'dismissed';
  created_at: string;
}

export interface DbStatus {
  driver: 'MySQL' | 'Local JSON';
  connected: boolean;
  database: string;
  host?: string;
  port?: number | string;
  tableCounts: {
    users: number;
    lands: number;
    predictions: number;
    alerts: number;
    datasetItems: number;
    advisories: number;
  };
  error?: string;
}

let mysqlPool: mysql.Pool | null = null;
let activeDriver: 'MySQL' = 'MySQL';
let isDbInitialized = false;
let connectionError: string | undefined = undefined;

const JSON_DB_PATH = path.join(process.cwd(), 'cofai_db.json');

export interface AlertSettings {
  minInfectedLeaves: number;
  minScanAreaHa: number;
  alertRadiusKm: number;
  maxAlertsPerTrigger: number;
  rollingWindowDays: number;
  updatedBy?: string;
  updatedAt?: string;
}

export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  minInfectedLeaves: 5,
  minScanAreaHa: 0.5,
  alertRadiusKm: 10.0,
  maxAlertsPerTrigger: 25,
  rollingWindowDays: 7,
  updatedBy: 'System Default',
  updatedAt: '2026-11-24 00:00:00'
};

export interface AlertGateStatus {
  triggered: boolean;
  parcelInfectedCount: number;
  minInfectedLeaves: number;
  parcelAreaHa: number;
  minScanAreaHa: number;
  alertRadiusKm: number;
  maxAlertsPerTrigger: number;
  rollingWindowDays: number;
  reason: string;
}

// Interface for local storage fallback
interface LocalDbStore {
  users: User[];
  lands: Land[];
  predictions: ScanRecord[];
  scan_reviews?: ScanReview[];
  alerts: AlertRecord[];
  dataset_items: any[];
  advisories: any[];
  alert_settings?: AlertSettings;
}

export const SEED_USERS: User[] = [
  { 
    id: 'USR-8821', 
    name: 'Wanjiku Kamau', 
    email: 'wanjiku.kamau@kiambufarmers.co.ke', 
    phone: '+254 712 345 678', 
    role: 'Farmer', 
    county: 'Kiambu County', 
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80',
    farmName: 'Kiambu Block A4',
    createdDate: '2025-11-12',
    created_at: '2025-11-12 09:00:00'
  },
  { 
    id: 'USR-102', 
    name: 'Peter Kiprono', 
    email: 'peter.kiprono@cofai-agri.org', 
    phone: '+254 723 112 233', 
    role: 'Farmer', 
    county: 'Kericho County', 
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=250&q=80',
    farmName: 'Rift Valley Estate',
    createdDate: '2025-10-15',
    created_at: '2025-10-15 08:30:00'
  },
  { 
    id: 'USR-103', 
    name: 'Grace Muthoni', 
    email: 'grace.muthoni@nyericoffee.or.ke', 
    phone: '+254 734 556 789', 
    role: 'Farmer', 
    county: 'Nyeri County', 
    avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=250&q=80',
    farmName: 'Tetu Highland Gardens',
    createdDate: '2025-12-01',
    created_at: '2025-12-01 10:15:00'
  },
  { 
    id: 'USR-104', 
    name: 'Samuel Mwangi', 
    email: 'samuel.mwangi@centralagri.co.ke', 
    phone: '+254 745 889 900', 
    role: 'Farmer', 
    county: 'Kiambu County', 
    avatar: 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&w=250&q=80',
    farmName: 'Chania River Coffee Farm',
    createdDate: '2026-01-05',
    created_at: '2026-01-05 11:20:00'
  },
  { 
    id: 'USR-9010', 
    name: 'Dr. Joseph Omondi', 
    email: 'omondi@kalro.org', 
    phone: '+254 722 987 654', 
    role: 'Agricultural Officer', 
    county: 'Nyeri County', 
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80',
    farmName: 'KALRO Coffee Research Station',
    createdDate: '2025-09-01',
    created_at: '2025-09-01 07:00:00'
  },
  { 
    id: 'USR-0001', 
    name: 'System Admin', 
    email: 'admin@coffeediseasesystem.org', 
    phone: '+254 700 000 000', 
    role: 'Administrator', 
    county: 'Nairobi', 
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80',
    farmName: 'Headquarters',
    createdDate: '2025-01-01',
    created_at: '2025-01-01 00:00:00'
  }
];

export const SEED_LANDS: Land[] = [
  {
    id: 'LND-101',
    farmer_id: 'USR-8821',
    land_name: 'Kiambu Block A4 (Lower River Valley)',
    latitude: -1.1714,
    longitude: 36.8356,
    area_size: 4.5,
    location_description: 'Kiambu Sub-County, Lower Slopes near Chania River',
    coffee_variety: 'SL28 & Ruiru 11',
    county: 'Kiambu County',
    status: 'Coffee Leaf Rust',
    total_scans: 4,
    last_scan_date: '2026-08-04 11:04:29',
    created_at: '2025-11-15 08:00:00'
  },
  {
    id: 'LND-102',
    farmer_id: 'USR-8821',
    land_name: 'Kiambu Block C2 (East Ridge)',
    latitude: -1.1620,
    longitude: 36.8480,
    area_size: 3.2,
    location_description: 'Kiambu East Ridge, Elevation 1,750m',
    coffee_variety: 'Batian Hybrid',
    county: 'Kiambu County',
    status: 'Healthy',
    total_scans: 2,
    last_scan_date: '2026-07-30 09:15:42',
    created_at: '2025-11-20 09:30:00'
  },
  {
    id: 'LND-103',
    farmer_id: 'USR-8821',
    land_name: 'Kiambu North Highlands Plot 7',
    latitude: -1.1550,
    longitude: 36.8290,
    area_size: 6.0,
    location_description: 'Northern Kiambu High Altitude Block',
    coffee_variety: 'SL34 Specialty',
    county: 'Kiambu County',
    status: 'Spider Mites',
    total_scans: 1,
    last_scan_date: '2026-07-29 11:45:00',
    created_at: '2025-12-01 10:00:00'
  },
  {
    id: 'LND-401',
    farmer_id: 'USR-104',
    land_name: 'Chania Valley Coffee Parcel 3',
    latitude: -1.1680,
    longitude: 36.8390,
    area_size: 3.5,
    location_description: 'Kiambu-Muranga border zone (0.8km from Block A4)',
    coffee_variety: 'Ruiru 11',
    county: 'Kiambu County',
    status: 'Under Surveillance',
    total_scans: 1,
    last_scan_date: '2026-08-01 14:00:00',
    created_at: '2026-01-08 09:00:00'
  },
  {
    id: 'LND-301',
    farmer_id: 'USR-103',
    land_name: 'Nyeri Hillside Sector 1',
    latitude: -0.4201,
    longitude: 36.9476,
    area_size: 2.8,
    location_description: 'Mount Kenya Foothills, Nyeri South',
    coffee_variety: 'SL28 Arabica',
    county: 'Nyeri County',
    status: 'Healthy',
    total_scans: 3,
    last_scan_date: '2026-08-02 16:20:00',
    created_at: '2025-12-05 14:00:00'
  },
  {
    id: 'LND-302',
    farmer_id: 'USR-103',
    land_name: 'Nyeri Highland Terrace Block B',
    latitude: -0.4120,
    longitude: 36.9550,
    area_size: 4.1,
    location_description: 'Tetu Sub-County, Nyeri North',
    coffee_variety: 'SL34 Arabica',
    county: 'Nyeri County',
    status: 'Coffee Leaf Rust',
    total_scans: 2,
    last_scan_date: '2026-08-03 10:15:00',
    created_at: '2025-12-10 11:30:00'
  },
  {
    id: 'LND-201',
    farmer_id: 'USR-102',
    land_name: 'Rift Valley Highlands Plot 1',
    latitude: -0.3689,
    longitude: 35.2863,
    area_size: 8.0,
    location_description: 'Kericho Green Belt, West Slope',
    coffee_variety: 'Ruiru 11',
    county: 'Kericho County',
    status: 'Spider Mites',
    total_scans: 2,
    last_scan_date: '2026-08-02 15:40:00',
    created_at: '2025-10-20 08:45:00'
  },
  {
    id: 'LND-202',
    farmer_id: 'USR-102',
    land_name: 'Kericho River Valley Orchard',
    latitude: -0.3750,
    longitude: 35.2950,
    area_size: 5.2,
    location_description: 'Chebulu River Basin, Kericho',
    coffee_variety: 'Batian',
    county: 'Kericho County',
    status: 'Healthy',
    total_scans: 1,
    last_scan_date: '2026-07-28 13:10:00',
    created_at: '2025-11-01 09:15:00'
  }
];

export const SEED_PREDICTIONS: ScanRecord[] = [
  {
    id: "PRD-34032",
    scan_id: "PRD-34032",
    land_id: "LND-101",
    land_name: "Kiambu Block A4 (Lower River Valley)",
    farmer_id: "USR-8821",
    farmer_name: "Wanjiku Kamau",
    userId: "USR-8821",
    userName: "Wanjiku Kamau",
    userRole: "Farmer",
    imageId: "img-001",
    imageUrl: "/Datasets/archive1/Coffee_Leaf_Rust/rust_specimen_1.jpg",
    image_path: "/Datasets/archive1/Coffee_Leaf_Rust/rust_specimen_1.jpg",
    diseaseClass: "Coffee Leaf Rust",
    disease_detected: "Coffee Leaf Rust",
    confidenceScore: 96.8,
    confidence_score: 96.8,
    probabilities: { "Coffee Leaf Rust": 96.8, "Healthy": 2.1, "Spider Mites": 1.1 },
    predictionTimeMs: 142,
    treatment: { 
      recommendedTreatment: ["Prune infected leaves", "Spray Copper Oxychloride 50 WP (500g/200L)"],
      summary: "Prune infected leaves. Spray Copper Oxychloride 50 WP (500g/200L).",
      severity: "High",
      fungicideApplication: "Copper Oxychloride 50 WP at 500g per 200L water tank.",
      culturalPractices: "Increase canopy airflow through suckering and weed management."
    },
    timestamp: "2026-08-04 11:04:29",
    scan_date: "2026-08-04 11:04:29",
    location: "Kiambu Block A4 (Lower River Valley)",
    latitude: -1.1714,
    longitude: 36.8356,
    imageQuality: "Good",
    resolution: "1920x1080"
  },
  {
    id: "PRD-21544",
    scan_id: "PRD-21544",
    land_id: "LND-103",
    land_name: "Kiambu North Highlands Plot 7",
    farmer_id: "USR-8821",
    farmer_name: "Wanjiku Kamau",
    userId: "USR-8821",
    userName: "Wanjiku Kamau",
    userRole: "Farmer",
    imageId: "img-002",
    imageUrl: "/Datasets/archive1/Spider_Mites/mite_specimen_1.jpg",
    image_path: "/Datasets/archive1/Spider_Mites/mite_specimen_1.jpg",
    diseaseClass: "Spider Mites",
    disease_detected: "Spider Mites",
    confidenceScore: 84.2,
    confidence_score: 84.2,
    probabilities: { "Spider Mites": 84.2, "Healthy": 10.5, "Coffee Leaf Rust": 5.3 },
    predictionTimeMs: 168,
    treatment: { 
      recommendedTreatment: ["Apply Neem Oil emulsion (10ml/L)", "Use Abamectin 1.8% EC"],
      summary: "Apply Neem Oil emulsion (10ml/L). Use Abamectin 1.8% EC if pest threshold > 20 per leaf.",
      severity: "Medium"
    },
    timestamp: "2026-08-04 11:00:30",
    scan_date: "2026-08-04 11:00:30",
    location: "Kiambu North Highlands Plot 7",
    latitude: -1.1550,
    longitude: 36.8290,
    imageQuality: "Good",
    resolution: "1920x1080"
  },
  {
    id: "PRD-9902",
    scan_id: "PRD-9902",
    land_id: "LND-102",
    land_name: "Kiambu Block C2 (East Ridge)",
    farmer_id: "USR-8821",
    farmer_name: "Wanjiku Kamau",
    userId: "USR-8821",
    userName: "Wanjiku Kamau",
    userRole: "Farmer",
    imageId: "img-003",
    imageUrl: "/Datasets/archive1/Healthy_Leaves/healthy_specimen_1.jpg",
    image_path: "/Datasets/archive1/Healthy_Leaves/healthy_specimen_1.jpg",
    diseaseClass: "Healthy",
    disease_detected: "Healthy",
    confidenceScore: 99.1,
    confidence_score: 99.1,
    probabilities: { "Healthy": 99.1, "Coffee Leaf Rust": 0.5, "Spider Mites": 0.4 },
    predictionTimeMs: 120,
    treatment: { 
      recommendedTreatment: ["Maintain balanced N-P-K fertilizer and routine canopy scouting"],
      summary: "Healthy foliage. Maintain balanced nutrition.",
      severity: "None"
    },
    timestamp: "2026-07-30 09:15:42",
    scan_date: "2026-07-30 09:15:42",
    location: "Kiambu Block C2 (East Ridge)",
    latitude: -1.1620,
    longitude: 36.8480,
    imageQuality: "High",
    resolution: "1920x1080"
  },
  {
    id: "PRD-9904",
    scan_id: "PRD-9904",
    land_id: "LND-302",
    land_name: "Nyeri Highland Terrace Block B",
    farmer_id: "USR-103",
    farmer_name: "Grace Muthoni",
    userId: "USR-103",
    userName: "Grace Muthoni",
    userRole: "Farmer",
    imageId: "img-004",
    imageUrl: "/Datasets/archive2/Coffee_Leaf_Rust/arc2_rust_1.jpg",
    image_path: "/Datasets/archive2/Coffee_Leaf_Rust/arc2_rust_1.jpg",
    diseaseClass: "Coffee Leaf Rust",
    disease_detected: "Coffee Leaf Rust",
    confidenceScore: 97.2,
    confidence_score: 97.2,
    probabilities: { "Coffee Leaf Rust": 97.2, "Healthy": 1.8, "Spider Mites": 1.0 },
    predictionTimeMs: 135,
    treatment: { 
      recommendedTreatment: ["Apply Systemic Triazole Fungicide", "Isolate infected bush block"],
      summary: "Apply Systemic Triazole Fungicide. High spore incidence.",
      severity: "High"
    },
    timestamp: "2026-08-03 10:15:00",
    scan_date: "2026-08-03 10:15:00",
    location: "Nyeri Highland Terrace Block B",
    latitude: -0.4120,
    longitude: 36.9550,
    imageQuality: "High",
    resolution: "1920x1080"
  },
  {
    id: "PRD-9905",
    scan_id: "PRD-9905",
    land_id: "LND-201",
    land_name: "Rift Valley Highlands Plot 1",
    farmer_id: "USR-102",
    farmer_name: "Peter Kiprono",
    userId: "USR-102",
    userName: "Peter Kiprono",
    userRole: "Farmer",
    imageId: "img-005",
    imageUrl: "/Datasets/archive2/Spider_Mites/arc2_mite_1.jpg",
    image_path: "/Datasets/archive2/Spider_Mites/arc2_mite_1.jpg",
    diseaseClass: "Spider Mites",
    disease_detected: "Spider Mites",
    confidenceScore: 94.5,
    confidence_score: 94.5,
    probabilities: { "Spider Mites": 94.5, "Healthy": 3.5, "Coffee Leaf Rust": 2.0 },
    predictionTimeMs: 148,
    treatment: { 
      recommendedTreatment: ["Spray sulfur dust emulsion", "Introduce predatory phytoseiid mites"],
      summary: "Spray sulfur dust emulsion. Spider mite infestation active.",
      severity: "High"
    },
    timestamp: "2026-08-02 15:40:00",
    scan_date: "2026-08-02 15:40:00",
    location: "Rift Valley Highlands Plot 1",
    latitude: -0.3689,
    longitude: 35.2863,
    imageQuality: "Good",
    resolution: "1920x1080"
  }
];

export const SEED_ALERTS: AlertRecord[] = [
  {
    id: "ALT-501",
    alert_id: "ALT-501",
    origin_scan_id: "PRD-34032",
    origin_land_id: "LND-101",
    origin_land_name: "Kiambu Block A4 (Lower River Valley)",
    target_farmer_id: "USR-104",
    target_farmer_name: "Samuel Mwangi",
    target_land_id: "LND-401",
    target_land_name: "Chania Valley Coffee Parcel 3",
    disease_detected: "Coffee Leaf Rust",
    severity: "High",
    distance_km: 0.8,
    radius_km: 5.0,
    alert_type: "proximity_alert",
    message: "Coffee Leaf Rust has been detected near your registered land Chania Valley Coffee Parcel 3 (0.8 km away). Please inspect your coffee plants and perform a disease scan.",
    status: "unread",
    created_at: "2026-08-04 11:05:00"
  },
  {
    id: "ALT-502",
    alert_id: "ALT-502",
    origin_scan_id: "PRD-34032",
    origin_land_id: "LND-101",
    origin_land_name: "Kiambu Block A4 (Lower River Valley)",
    target_farmer_id: "USR-8821",
    target_farmer_name: "Wanjiku Kamau",
    target_land_id: "LND-102",
    target_land_name: "Kiambu Block C2 (East Ridge)",
    disease_detected: "Coffee Leaf Rust",
    severity: "High",
    distance_km: 1.7,
    radius_km: 5.0,
    alert_type: "proximity_alert",
    message: "Coffee Leaf Rust has been detected near your registered land Kiambu Block C2 (East Ridge) (1.7 km away). Please inspect your coffee plants and perform a disease scan.",
    status: "unread",
    created_at: "2026-08-04 11:05:00"
  },
  {
    id: "ALT-503",
    alert_id: "ALT-503",
    origin_scan_id: "PRD-9904",
    origin_land_id: "LND-302",
    origin_land_name: "Nyeri Highland Terrace Block B",
    target_farmer_id: "USR-103",
    target_farmer_name: "Grace Muthoni",
    target_land_id: "LND-301",
    target_land_name: "Nyeri Hillside Sector 1",
    disease_detected: "Coffee Leaf Rust",
    severity: "Critical",
    distance_km: 1.2,
    radius_km: 5.0,
    alert_type: "scan_reminder",
    message: "⚠️ Outbreak Reminder: Multiple Coffee Leaf Rust detections reported within 2.0 km of Nyeri Hillside Sector 1. Please perform an immediate preventative scan and fungicide check.",
    status: "unread",
    created_at: "2026-08-03 10:20:00"
  }
];

export const SEED_DATASET_ITEMS: any[] = [
  {
    id: "DS-001",
    title: "Healthy Arabica Upper Canopy Specimen #1",
    diseaseClass: "Healthy",
    location: "Kiambu County",
    source: "Dataset Archive 1",
    uploadDate: "2026-05-12",
    quality: "High Definition 300DPI",
    resolution: "1920x1080",
    fileSize: "2.8 MB",
    farmerName: "KALRO Research Repository",
    imageUrl: "/Datasets/archive1/Healthy_Leaves/healthy_specimen_1.jpg"
  },
  {
    id: "DS-002",
    title: "Hemileia Vastatrix Rust Lesion Specimen #1",
    diseaseClass: "Coffee Leaf Rust",
    location: "Nyeri County",
    source: "Dataset Archive 1",
    uploadDate: "2026-05-14",
    quality: "High Definition 300DPI",
    resolution: "1920x1080",
    fileSize: "3.1 MB",
    farmerName: "KALRO Research Repository",
    imageUrl: "/Datasets/archive1/Coffee_Leaf_Rust/rust_specimen_1.jpg"
  },
  {
    id: "DS-003",
    title: "Red Spider Mite Bronzing Foliage Specimen #1",
    diseaseClass: "Spider Mites",
    location: "Kericho County",
    source: "Dataset Archive 1",
    uploadDate: "2026-06-01",
    quality: "Standard Macro RGB",
    resolution: "1920x1080",
    fileSize: "2.4 MB",
    farmerName: "Entomology Department",
    imageUrl: "/Datasets/archive1/Spider_Mites/mite_specimen_1.jpg"
  },
  {
    id: "DS-004",
    title: "Coffee Leaf Rust Spore Cluster Specimen #2",
    diseaseClass: "Coffee Leaf Rust",
    location: "Kirinyaga County",
    source: "Dataset Archive 2",
    uploadDate: "2026-06-18",
    quality: "High Definition 300DPI",
    resolution: "1920x1080",
    fileSize: "2.9 MB",
    farmerName: "CRI Field Station",
    imageUrl: "/Datasets/archive2/Coffee_Leaf_Rust/arc2_rust_1.jpg"
  },
  {
    id: "DS-005",
    title: "Red Spider Mite Webbing Specimen #2",
    diseaseClass: "Spider Mites",
    location: "Kericho County",
    source: "Dataset Archive 2",
    uploadDate: "2026-06-20",
    quality: "Standard Macro RGB",
    resolution: "1920x1080",
    fileSize: "2.6 MB",
    farmerName: "Entomology Department",
    imageUrl: "/Datasets/archive2/Spider_Mites/arc2_mite_1.jpg"
  },
  {
    id: "DS-006",
    title: "Healthy Arabica Specimen #2",
    diseaseClass: "Healthy",
    location: "Murang'a County",
    source: "Dataset Archive 2",
    uploadDate: "2026-06-25",
    quality: "High Definition 300DPI",
    resolution: "1920x1080",
    fileSize: "2.7 MB",
    farmerName: "KALRO Research Repository",
    imageUrl: "/Datasets/archive2/Healthy_Leaves/arc2_healthy_1.jpg"
  }
];

export const SEED_ADVISORIES: any[] = [
  {
    id: "ADV-01",
    title: "Leaf Rust Warning for Kiambu County",
    county: "Kiambu County",
    severity: "High",
    message: "High humidity levels detected in Kiambu. Recommend copper fungicide preventive application across coffee blocks.",
    created_at: "2026-08-01 08:00:00"
  },
  {
    id: "ADV-02",
    title: "Spider Mite Advisory Kericho Region",
    county: "Kericho County",
    severity: "Medium",
    message: "Dry spell forecast in Kericho may increase spider mite prevalence. Inspect lower canopy foliage twice weekly.",
    created_at: "2026-08-02 10:30:00"
  }
];

// Helper: Haversine distance in kilometers
export function calculateHaversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

function readLocalJsonDb(): LocalDbStore {
  if (!fs.existsSync(JSON_DB_PATH)) {
    const initialStore: LocalDbStore = {
      users: [...SEED_USERS],
      lands: [...SEED_LANDS],
      predictions: [...SEED_PREDICTIONS],
      alerts: [...SEED_ALERTS],
      dataset_items: [...SEED_DATASET_ITEMS],
      advisories: [...SEED_ADVISORIES],
      alert_settings: { ...DEFAULT_ALERT_SETTINGS }
    };
    fs.writeFileSync(JSON_DB_PATH, JSON.stringify(initialStore, null, 2));
    return initialStore;
  }
  try {
    const data = fs.readFileSync(JSON_DB_PATH, 'utf-8');
    const parsed = JSON.parse(data);
    const store: LocalDbStore = {
      users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : [...SEED_USERS],
      lands: Array.isArray(parsed.lands) && parsed.lands.length > 0 ? parsed.lands : [...SEED_LANDS],
      predictions: Array.isArray(parsed.predictions) && parsed.predictions.length > 0 ? parsed.predictions : [...SEED_PREDICTIONS],
      scan_reviews: Array.isArray(parsed.scan_reviews) ? parsed.scan_reviews : [],
      alerts: Array.isArray(parsed.alerts) && parsed.alerts.length > 0 ? parsed.alerts : [...SEED_ALERTS],
      dataset_items: Array.isArray(parsed.dataset_items) && parsed.dataset_items.length > 0 ? parsed.dataset_items : [...SEED_DATASET_ITEMS],
      advisories: Array.isArray(parsed.advisories) && parsed.advisories.length > 0 ? parsed.advisories : [...SEED_ADVISORIES],
      alert_settings: normalizeAlertSettings(parsed.alert_settings || parsed.alertSettings)
    };

    // If lands or alerts were empty in previous version, ensure seeded
    if (!parsed.lands || parsed.lands.length === 0 || !parsed.alerts || parsed.alerts.length === 0) {
      fs.writeFileSync(JSON_DB_PATH, JSON.stringify(store, null, 2));
    }
    return store;
  } catch (err) {
    const fallbackStore: LocalDbStore = {
      users: [...SEED_USERS],
      lands: [...SEED_LANDS],
      predictions: [...SEED_PREDICTIONS],
      alerts: [...SEED_ALERTS],
      dataset_items: [...SEED_DATASET_ITEMS],
      advisories: [...SEED_ADVISORIES],
      alert_settings: { ...DEFAULT_ALERT_SETTINGS }
    };
    fs.writeFileSync(JSON_DB_PATH, JSON.stringify(fallbackStore, null, 2));
    return fallbackStore;
  }
}

function writeLocalJsonDb(store: LocalDbStore): void {
  try {
    fs.writeFileSync(JSON_DB_PATH, JSON.stringify(store, null, 2));
  } catch (err) {
    console.error('[Database] Error writing to local JSON database:', err);
  }
}

export async function initDatabase(): Promise<void> {
  if (isDbInitialized) return;

  const mysqlHost = process.env.MYSQL_HOST || process.env.DB_HOST;
  const mysqlUser = process.env.MYSQL_USER || process.env.DB_USER;
  const mysqlPassword = process.env.MYSQL_PASSWORD || process.env.DB_PASSWORD;
  const mysqlDatabase = process.env.MYSQL_DATABASE || process.env.DB_NAME || 'cofai_db';
  const mysqlPort = parseInt(process.env.MYSQL_PORT || process.env.DB_PORT || '3306', 10);

  if (mysqlHost) {
    try {
      console.log(`[Database] Attempting MySQL connection to ${mysqlHost}:${mysqlPort}...`);
      
      const tempConn = await mysql.createConnection({
        host: mysqlHost,
        port: mysqlPort,
        user: mysqlUser,
        password: mysqlPassword,
        connectTimeout: 3000
      });
      await tempConn.query(`CREATE DATABASE IF NOT EXISTS \`${mysqlDatabase}\`;`);
      await tempConn.end();

      mysqlPool = mysql.createPool({
        host: mysqlHost,
        port: mysqlPort,
        user: mysqlUser,
        password: mysqlPassword,
        database: mysqlDatabase,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 0,
        connectTimeout: 3000
      });

      const conn = await mysqlPool.getConnection();
      conn.release();

      activeDriver = 'MySQL';
      console.log(`[Database] Successfully connected to MySQL database "${mysqlDatabase}"!`);

      await initMysqlTables(mysqlPool);
      isDbInitialized = true;
      return;
    } catch (err: any) {
      console.warn(`[Database] MySQL host unreachable (${err.message}). Using persistent JSON database storage...`);
      connectionError = `MySQL Connection Attempt: ${err.message}`;
    }
  }

  activeDriver = 'MySQL';
  readLocalJsonDb();
  isDbInitialized = true;
  console.log('[Database] Using persistent local JSON storage; MySQL is not connected.');
}

async function initMysqlTables(pool: mysql.Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id VARCHAR(64) PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      email VARCHAR(255) UNIQUE NOT NULL,
      phone VARCHAR(64),
      role VARCHAR(64) NOT NULL,
      county VARCHAR(128) NOT NULL,
      avatar TEXT,
      farmName VARCHAR(255),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS lands (
      id VARCHAR(64) PRIMARY KEY,
      farmer_id VARCHAR(64) NOT NULL,
      land_name VARCHAR(255) NOT NULL,
      latitude DOUBLE NOT NULL,
      longitude DOUBLE NOT NULL,
      area_size DOUBLE DEFAULT 0,
      location_description TEXT,
      coffee_variety VARCHAR(128),
      county VARCHAR(128),
      status VARCHAR(64) DEFAULT 'Healthy',
      total_scans INT DEFAULT 0,
      last_scan_date VARCHAR(64),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_farmer (farmer_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS predictions (
      id VARCHAR(64) PRIMARY KEY,
      land_id VARCHAR(64),
      farmer_id VARCHAR(64),
      imageId VARCHAR(64),
      imageUrl TEXT,
      diseaseClass VARCHAR(128),
      confidenceScore DOUBLE,
      probabilities TEXT,
      predictionTimeMs INT,
      treatment TEXT,
      timestamp VARCHAR(64),
      userId VARCHAR(64),
      userName VARCHAR(255),
      userRole VARCHAR(64),
      location VARCHAR(255),
      latitude DOUBLE,
      longitude DOUBLE,
      imageQuality VARCHAR(64),
      resolution VARCHAR(64),
      INDEX idx_land (land_id),
      INDEX idx_user (userId)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS alerts (
      id VARCHAR(64) PRIMARY KEY,
      origin_scan_id VARCHAR(64),
      origin_land_id VARCHAR(64),
      origin_land_name VARCHAR(255),
      target_farmer_id VARCHAR(64),
      target_farmer_name VARCHAR(255),
      target_land_id VARCHAR(64),
      target_land_name VARCHAR(255),
      disease_detected VARCHAR(128),
      severity VARCHAR(64),
      distance_km DOUBLE,
      radius_km DOUBLE,
      alert_type VARCHAR(64),
      message TEXT,
      status VARCHAR(64) DEFAULT 'unread',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_target_farmer (target_farmer_id),
      INDEX idx_target_land (target_land_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS dataset_items (
      id VARCHAR(64) PRIMARY KEY,
      title VARCHAR(255),
      diseaseClass VARCHAR(128),
      source VARCHAR(128),
      uploadDate VARCHAR(64),
      quality VARCHAR(64),
      resolution VARCHAR(64),
      fileSize VARCHAR(64),
      farmerName VARCHAR(255),
      location VARCHAR(255),
      imageUrl TEXT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS advisories (
      id VARCHAR(64) PRIMARY KEY,
      title VARCHAR(255),
      county VARCHAR(128),
      severity VARCHAR(64),
      message TEXT,
      created_at VARCHAR(64)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS scan_reviews (
      id VARCHAR(64) PRIMARY KEY,
      scan_id VARCHAR(64) NOT NULL,
      reviewer_name VARCHAR(255),
      reviewer_role VARCHAR(64),
      rating INT DEFAULT 5,
      field_status VARCHAR(64) DEFAULT 'Confirmed',
      comment TEXT,
      created_at VARCHAR(64),
      INDEX idx_scan (scan_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
}

// -------------------------------------------------------------
// USER CRUD OPERATIONS
// -------------------------------------------------------------

export async function getUserByEmail(email: string): Promise<User | null> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      const [rows] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT * FROM users WHERE email = ?', [email]);
      return rows.length > 0 ? (rows[0] as User) : null;
    } catch (e) {}
  }
  const store = readLocalJsonDb();
  return store.users.find(u => u.email?.toLowerCase() === email?.toLowerCase()) || null;
}

export async function getUserById(id: string): Promise<User | null> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      const [rows] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT * FROM users WHERE id = ?', [id]);
      return rows.length > 0 ? (rows[0] as User) : null;
    } catch (e) {}
  }
  const store = readLocalJsonDb();
  return store.users.find(u => u.id === id) || null;
}

export async function saveUser(user: Partial<User> & { id: string; name: string; email: string; role: string; county: string }): Promise<void> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      await mysqlPool.query(
        'INSERT INTO users (id, name, email, phone, role, county, avatar, farmName) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE name=?, phone=?, role=?, county=?, avatar=?, farmName=?',
        [user.id, user.name, user.email, user.phone || '', user.role, user.county, user.avatar || '', user.farmName || '', user.name, user.phone || '', user.role, user.county, user.avatar || '', user.farmName || '']
      );
      return;
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  const existingIdx = store.users.findIndex(u => u.email?.toLowerCase() === user.email?.toLowerCase() || u.id === user.id);
  if (existingIdx >= 0) {
    store.users[existingIdx] = { ...store.users[existingIdx], ...user } as User;
  } else {
    store.users.push(user as User);
  }
  writeLocalJsonDb(store);
}

export async function getAllUsers(): Promise<User[]> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      const [rows] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT * FROM users ORDER BY created_at DESC');
      return rows as User[];
    } catch (e) {}
  }
  const store = readLocalJsonDb();
  return store.users;
}

// -------------------------------------------------------------
// LAND CRUD OPERATIONS (1 Farmer -> M Lands)
// -------------------------------------------------------------

export async function getLands(farmerId?: string): Promise<Land[]> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      let query = 'SELECT * FROM lands';
      const params: any[] = [];
      if (farmerId) {
        query += ' WHERE farmer_id = ?';
        params.push(farmerId);
      }
      query += ' ORDER BY created_at DESC';
      const [rows] = await mysqlPool.query<mysql.RowDataPacket[]>(query, params);
      return rows as Land[];
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  if (farmerId) {
    return store.lands.filter(l => l.farmer_id === farmerId);
  }
  return store.lands;
}

export async function getLandById(id: string): Promise<Land | null> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      const [rows] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT * FROM lands WHERE id = ?', [id]);
      return rows.length > 0 ? (rows[0] as Land) : null;
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  return store.lands.find(l => l.id === id) || null;
}

export async function saveLand(land: Land): Promise<Land> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      await mysqlPool.query(
        `INSERT INTO lands (id, farmer_id, land_name, latitude, longitude, area_size, location_description, coffee_variety, county, status, total_scans, last_scan_date)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE land_name=?, latitude=?, longitude=?, area_size=?, location_description=?, coffee_variety=?, county=?, status=?, total_scans=?, last_scan_date=?`,
        [
          land.id, land.farmer_id, land.land_name, land.latitude, land.longitude, land.area_size || 0, land.location_description || '', land.coffee_variety || '', land.county || '', land.status || 'Healthy', land.total_scans || 0, land.last_scan_date || '',
          land.land_name, land.latitude, land.longitude, land.area_size || 0, land.location_description || '', land.coffee_variety || '', land.county || '', land.status || 'Healthy', land.total_scans || 0, land.last_scan_date || ''
        ]
      );
      return land;
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  const existingIdx = store.lands.findIndex(l => l.id === land.id);
  if (existingIdx >= 0) {
    store.lands[existingIdx] = { ...store.lands[existingIdx], ...land };
  } else {
    store.lands.unshift(land);
  }
  writeLocalJsonDb(store);
  return land;
}

export async function deleteLand(id: string): Promise<boolean> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      await mysqlPool.query('DELETE FROM lands WHERE id = ?', [id]);
      return true;
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  const initialLen = store.lands.length;
  store.lands = store.lands.filter(l => l.id !== id);
  writeLocalJsonDb(store);
  return store.lands.length < initialLen;
}

// -------------------------------------------------------------
// SCANS / PREDICTIONS CRUD OPERATIONS (1 Land -> M Scans)
// -------------------------------------------------------------

export async function getScanReviews(scanId?: string): Promise<ScanReview[]> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      const query = scanId
        ? 'SELECT * FROM scan_reviews WHERE scan_id = ? ORDER BY created_at DESC'
        : 'SELECT * FROM scan_reviews ORDER BY created_at DESC';
      const params = scanId ? [scanId] : [];
      const [rows] = await mysqlPool.query<mysql.RowDataPacket[]>(query, params);
      return rows as ScanReview[];
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  const list = Array.isArray(store.scan_reviews) ? store.scan_reviews : [];
  return scanId ? list.filter(r => r.scan_id === scanId) : list;
}

export async function addScanReview(scanId: string, input: Partial<ScanReview>): Promise<ScanReview> {
  await initDatabase();
  const validStatuses = ['Confirmed', 'Treated', 'Monitoring', 'Needs Re-scan'] as const;
  const rawStatus = String(input.field_status || 'Confirmed');
  const fieldStatus = (validStatuses.includes(rawStatus as any) ? rawStatus : 'Confirmed') as ScanReview['field_status'];

  const review: ScanReview = {
    id: `REV-${Math.floor(10000 + Math.random() * 90000)}`,
    scan_id: scanId,
    reviewer_name: (input.reviewer_name || 'Field Scout').trim().slice(0, 120),
    reviewer_role: (input.reviewer_role || 'Farmer').trim().slice(0, 64),
    rating: Math.max(1, Math.min(5, Math.round(Number(input.rating || 5)))),
    field_status: fieldStatus,
    comment: (input.comment || '').trim().slice(0, 1000),
    created_at: new Date().toISOString().replace('T', ' ').substring(0, 19)
  };

  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      await mysqlPool.query(
        `INSERT INTO scan_reviews (id, scan_id, reviewer_name, reviewer_role, rating, field_status, comment, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [review.id, review.scan_id, review.reviewer_name, review.reviewer_role, review.rating, review.field_status, review.comment, review.created_at]
      );
      return review;
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  if (!Array.isArray(store.scan_reviews)) {
    store.scan_reviews = [];
  }
  store.scan_reviews.unshift(review);

  const pred = store.predictions.find(p => p.id === scanId || p.scan_id === scanId);
  if (pred) {
    if (!Array.isArray(pred.reviews)) pred.reviews = [];
    pred.reviews.unshift(review);
    pred.review_count = pred.reviews.length;
  }

  writeLocalJsonDb(store);
  return review;
}

export async function getPredictions(landId?: string, farmerId?: string): Promise<ScanRecord[]> {
  await initDatabase();
  const allReviews = await getScanReviews();
  const reviewsByScan = new Map<string, ScanReview[]>();
  allReviews.forEach(rev => {
    const existing = reviewsByScan.get(rev.scan_id) || [];
    existing.push(rev);
    reviewsByScan.set(rev.scan_id, existing);
  });

  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      let query = 'SELECT * FROM predictions';
      const params: any[] = [];
      const conditions: string[] = [];
      if (landId) {
        conditions.push('land_id = ?');
        params.push(landId);
      }
      if (farmerId) {
        conditions.push('(farmer_id = ? OR userId = ?)');
        params.push(farmerId, farmerId);
      }
      if (conditions.length > 0) {
        query += ' WHERE ' + conditions.join(' AND ');
      }
      query += ' ORDER BY timestamp DESC';
      const [rows] = await mysqlPool.query<mysql.RowDataPacket[]>(query, params);
      return (rows as any[]).map(r => {
        const revs = reviewsByScan.get(r.id) || [];
        return {
          ...r,
          scan_id: r.id,
          disease_detected: r.diseaseClass,
          confidence_score: r.confidenceScore,
          scan_date: r.timestamp,
          probabilities: typeof r.probabilities === 'string' ? JSON.parse(r.probabilities) : r.probabilities,
          treatment: typeof r.treatment === 'string' ? JSON.parse(r.treatment) : r.treatment,
          log_registered: true,
          reviews: revs,
          review_count: revs.length
        };
      });
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  let results = store.predictions;
  if (landId) {
    results = results.filter(p => p.land_id === landId);
  }
  if (farmerId) {
    results = results.filter(p => p.farmer_id === farmerId || p.userId === farmerId);
  }
  return results.map(p => {
    const combined = reviewsByScan.get(p.id) || p.reviews || [];
    return {
      ...p,
      scan_id: p.id,
      disease_detected: p.diseaseClass,
      confidence_score: p.confidenceScore,
      scan_date: p.timestamp,
      log_registered: true,
      reviews: combined,
      review_count: combined.length
    };
  });
}

export async function savePrediction(record: ScanRecord): Promise<void> {
  await initDatabase();

  // Normalize fields & guarantee log registration metadata
  record.scan_id = record.id;
  record.disease_detected = record.diseaseClass;
  record.confidence_score = record.confidenceScore;
  record.scan_date = record.timestamp;
  record.log_registered = true;
  if (!Array.isArray(record.reviews)) record.reviews = [];
  record.review_count = record.reviews.length;

  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      const probStr = typeof record.probabilities === 'object' ? JSON.stringify(record.probabilities) : record.probabilities;
      const treatStr = typeof record.treatment === 'object' ? JSON.stringify(record.treatment) : record.treatment;

      await mysqlPool.query(
        `INSERT INTO predictions (id, land_id, farmer_id, imageId, imageUrl, diseaseClass, confidenceScore, probabilities, predictionTimeMs, treatment, timestamp, userId, userName, userRole, location, latitude, longitude, imageQuality, resolution)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          record.id, record.land_id || '', record.farmer_id || record.userId || '', record.imageId || '', record.imageUrl || record.image_path || '',
          record.diseaseClass || record.disease_detected || '', record.confidenceScore || 0, probStr, record.predictionTimeMs || 0, treatStr,
          record.timestamp || record.scan_date || '', record.userId || record.farmer_id || '', record.userName || record.farmer_name || '',
          record.userRole || 'Farmer', record.location || record.land_name || '', record.latitude || 0, record.longitude || 0,
          record.imageQuality || 'Good', record.resolution || '1920x1080'
        ]
      );

      // Update the land total_scans and status
      if (record.land_id) {
        const isDisease = record.diseaseClass && record.diseaseClass !== 'Healthy' && record.diseaseClass !== 'Unknown/Invalid';
        const newStatus = isDisease ? record.diseaseClass : 'Healthy';
        await mysqlPool.query(
          `UPDATE lands SET total_scans = total_scans + 1, last_scan_date = ?, status = ? WHERE id = ?`,
          [record.timestamp, newStatus, record.land_id]
        );
      }
      return;
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  store.predictions.unshift(record);

  // Update land status in json store
  if (record.land_id) {
    const targetLand = store.lands.find(l => l.id === record.land_id);
    if (targetLand) {
      targetLand.total_scans = (targetLand.total_scans || 0) + 1;
      targetLand.last_scan_date = record.timestamp;
      const isDisease = record.diseaseClass && record.diseaseClass !== 'Healthy' && record.diseaseClass !== 'Unknown/Invalid';
      if (isDisease) {
        targetLand.status = record.diseaseClass as any;
      } else if (record.diseaseClass === 'Healthy') {
        targetLand.status = 'Healthy';
      }
    }
  }

  writeLocalJsonDb(store);
}

// -------------------------------------------------------------
// ALERTS ENGINE & CRUD (Location-based Regional Alerts)
// -------------------------------------------------------------

function clampNumber(val: any, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function normalizeAlertSettings(raw: any): AlertSettings {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    minInfectedLeaves: Math.round(clampNumber(src.minInfectedLeaves ?? src.min_infected_leaves, DEFAULT_ALERT_SETTINGS.minInfectedLeaves, 1, 100)),
    minScanAreaHa: Number(clampNumber(src.minScanAreaHa ?? src.min_scan_area_ha, DEFAULT_ALERT_SETTINGS.minScanAreaHa, 0.1, 50).toFixed(2)),
    alertRadiusKm: Number(clampNumber(src.alertRadiusKm ?? src.alert_radius_km, DEFAULT_ALERT_SETTINGS.alertRadiusKm, 1, 50).toFixed(1)),
    maxAlertsPerTrigger: Math.round(clampNumber(src.maxAlertsPerTrigger ?? src.max_alerts_per_trigger, DEFAULT_ALERT_SETTINGS.maxAlertsPerTrigger, 1, 200)),
    rollingWindowDays: Math.round(clampNumber(src.rollingWindowDays ?? src.rolling_window_days, DEFAULT_ALERT_SETTINGS.rollingWindowDays, 1, 30)),
    updatedBy: typeof src.updatedBy === 'string' && src.updatedBy.trim() ? src.updatedBy.trim() : DEFAULT_ALERT_SETTINGS.updatedBy,
    updatedAt: typeof src.updatedAt === 'string' && src.updatedAt.trim() ? src.updatedAt.trim() : DEFAULT_ALERT_SETTINGS.updatedAt
  };
}

export async function getAlertSettings(): Promise<AlertSettings> {
  await initDatabase();
  const store = readLocalJsonDb();
  return normalizeAlertSettings(store.alert_settings);
}

export async function saveAlertSettings(updates: Partial<AlertSettings>): Promise<AlertSettings> {
  await initDatabase();
  const store = readLocalJsonDb();
  const current = normalizeAlertSettings(store.alert_settings);
  const next = normalizeAlertSettings({
    ...current,
    ...updates,
    updatedBy: updates.updatedBy || 'Agricultural Officer',
    updatedAt: new Date().toISOString().replace('T', ' ').slice(0, 19)
  });
  store.alert_settings = next;
  writeLocalJsonDb(store);
  return next;
}

export async function getAlertGateStatus(originScan: ScanRecord): Promise<AlertGateStatus> {
  const settings = await getAlertSettings();
  const disease = originScan.diseaseClass || originScan.disease_detected || '';
  const allLands = await getLands();
  const originLand = allLands.find(l => l.id === originScan.land_id);
  const parcelAreaHa = Number(originLand?.area_size ?? 1.0);

  if (!disease || disease === 'Healthy' || disease === 'Unknown/Invalid' || disease === 'Invalid') {
    return {
      triggered: false,
      parcelInfectedCount: 0,
      minInfectedLeaves: settings.minInfectedLeaves,
      parcelAreaHa,
      minScanAreaHa: settings.minScanAreaHa,
      alertRadiusKm: settings.alertRadiusKm,
      maxAlertsPerTrigger: settings.maxAlertsPerTrigger,
      rollingWindowDays: settings.rollingWindowDays,
      reason: 'Healthy or invalid scan does not trigger disease alerts.'
    };
  }

  const cutoffMs = Date.now() - settings.rollingWindowDays * 24 * 60 * 60 * 1000;
  const predictions = await getPredictions();
  const matchingScans = predictions.filter(p => {
    if (p.land_id !== originScan.land_id) return false;
    const pDisease = p.diseaseClass || p.disease_detected || '';
    if (pDisease !== 'Coffee Leaf Rust' && pDisease !== 'Spider Mites') return false;
    const tsStr = p.timestamp || p.scan_date || '';
    const parsedMs = tsStr ? Date.parse(tsStr.replace(' ', 'T')) : NaN;
    if (!Number.isNaN(parsedMs)) {
      return parsedMs >= cutoffMs;
    }
    return true;
  });

  const hasCurrent = matchingScans.some(p => p.id === originScan.id);
  const parcelInfectedCount = matchingScans.length + (hasCurrent ? 0 : 1);

  if (parcelAreaHa < settings.minScanAreaHa) {
    return {
      triggered: false,
      parcelInfectedCount,
      minInfectedLeaves: settings.minInfectedLeaves,
      parcelAreaHa,
      minScanAreaHa: settings.minScanAreaHa,
      alertRadiusKm: settings.alertRadiusKm,
      maxAlertsPerTrigger: settings.maxAlertsPerTrigger,
      rollingWindowDays: settings.rollingWindowDays,
      reason: `Parcel area (${parcelAreaHa} Ha) is below the Officer minimum scan area (${settings.minScanAreaHa} Ha).`
    };
  }

  if (parcelInfectedCount < settings.minInfectedLeaves) {
    return {
      triggered: false,
      parcelInfectedCount,
      minInfectedLeaves: settings.minInfectedLeaves,
      parcelAreaHa,
      minScanAreaHa: settings.minScanAreaHa,
      alertRadiusKm: settings.alertRadiusKm,
      maxAlertsPerTrigger: settings.maxAlertsPerTrigger,
      rollingWindowDays: settings.rollingWindowDays,
      reason: `Logged ${parcelInfectedCount} of ${settings.minInfectedLeaves} infected leaf scans needed in the last ${settings.rollingWindowDays} days before neighbor alerts dispatch.`
    };
  }

  return {
    triggered: true,
    parcelInfectedCount,
    minInfectedLeaves: settings.minInfectedLeaves,
    parcelAreaHa,
    minScanAreaHa: settings.minScanAreaHa,
    alertRadiusKm: settings.alertRadiusKm,
    maxAlertsPerTrigger: settings.maxAlertsPerTrigger,
    rollingWindowDays: settings.rollingWindowDays,
    reason: `Threshold met (${parcelInfectedCount}/${settings.minInfectedLeaves} infected leaves across ${parcelAreaHa} Ha).`
  };
}

export async function generateRegionalDiseaseAlerts(
  originScan: ScanRecord,
  radiusKm?: number
): Promise<AlertRecord[]> {
  await initDatabase();

  // If scan is Healthy or invalid, no disease alert to broadcast
  const disease = originScan.diseaseClass || originScan.disease_detected;
  if (!disease || disease === 'Healthy' || disease === 'Unknown/Invalid' || disease === 'Invalid') {
    return [];
  }

  const gate = await getAlertGateStatus(originScan);
  if (!gate.triggered) {
    return [];
  }

  const effectiveRadius = typeof radiusKm === 'number' && Number.isFinite(radiusKm) ? radiusKm : gate.alertRadiusKm;
  const allLands = await getLands();
  const originLand = allLands.find(l => l.id === originScan.land_id);
  
  const originLat = originScan.latitude || (originLand ? originLand.latitude : 0);
  const originLon = originScan.longitude || (originLand ? originLand.longitude : 0);

  if (!originLat || !originLon) {
    return [];
  }

  const generatedAlerts: AlertRecord[] = [];
  const originLandName = originLand?.land_name || originScan.land_name || 'Nearby Land';

  // Check recent scans in the region to see if there is a multi-detection outbreak cluster
  const recentRegionalScans = (await getPredictions()).filter(p => {
    const pDisease = p.diseaseClass || p.disease_detected;
    if (!pDisease || pDisease === 'Healthy' || pDisease === 'Unknown/Invalid') return false;
    if (p.id === originScan.id) return false;
    const dist = calculateHaversineDistance(originLat, originLon, p.latitude || 0, p.longitude || 0);
    return dist <= effectiveRadius;
  });

  const isOutbreakCluster = recentRegionalScans.length >= 1; // 2+ total detections in radius
  const alertSeverity: 'Critical' | 'High' | 'Medium' = isOutbreakCluster ? 'Critical' : 'High';
  const alertType: 'scan_reminder' | 'proximity_alert' = isOutbreakCluster ? 'scan_reminder' : 'proximity_alert';

  const candidates = allLands
    .filter(targetLand => targetLand.id !== originScan.land_id)
    .map(targetLand => ({
      targetLand,
      dist: calculateHaversineDistance(originLat, originLon, targetLand.latitude, targetLand.longitude)
    }))
    .filter(item => item.dist <= effectiveRadius)
    .sort((a, b) => a.dist - b.dist)
    .slice(0, gate.maxAlertsPerTrigger);

  for (const { targetLand, dist } of candidates) {
    const targetFarmer = await getUserById(targetLand.farmer_id);

    let message = '';
    if (isOutbreakCluster) {
      message = `⚠️ Regional Outbreak Alert: Multiple ${disease} detections (${gate.parcelInfectedCount} infected leaves on ${originLandName}) reported within ${dist.toFixed(1)} km of your registered land "${targetLand.land_name}". High risk of spore spread—please perform an immediate canopy leaf scan.`;
    } else {
      message = `${disease} threshold exceeded (${gate.parcelInfectedCount} infected leaves on ${originLandName}) within ${dist.toFixed(1)} km of your registered land "${targetLand.land_name}". Please inspect your coffee plants and perform a disease scan.`;
    }

    const alertRecord: AlertRecord = {
      id: `ALT-${Date.now().toString().slice(-5)}-${Math.floor(Math.random() * 900 + 100)}`,
      origin_scan_id: originScan.id,
      origin_land_id: originScan.land_id,
      origin_land_name: originLandName,
      target_farmer_id: targetLand.farmer_id,
      target_farmer_name: targetFarmer?.name || 'Coffee Farmer',
      target_land_id: targetLand.id,
      target_land_name: targetLand.land_name,
      disease_detected: disease,
      severity: alertSeverity,
      distance_km: dist,
      radius_km: effectiveRadius,
      alert_type: alertType,
      message,
      status: 'unread',
      created_at: new Date().toISOString().replace('T', ' ').slice(0, 19)
    };
    alertRecord.alert_id = alertRecord.id;

    await saveAlert(alertRecord);
    generatedAlerts.push(alertRecord);
  }

  return generatedAlerts;
}

export async function getAlerts(targetFarmerId?: string, landId?: string, status?: string): Promise<AlertRecord[]> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      let query = 'SELECT * FROM alerts';
      const params: any[] = [];
      const conditions: string[] = [];

      if (targetFarmerId) {
        conditions.push('target_farmer_id = ?');
        params.push(targetFarmerId);
      }
      if (landId) {
        conditions.push('target_land_id = ?');
        params.push(landId);
      }
      if (status) {
        conditions.push('status = ?');
        params.push(status);
      }

      if (conditions.length > 0) {
        query += ' WHERE ' + conditions.join(' AND ');
      }
      query += ' ORDER BY created_at DESC';

      const [rows] = await mysqlPool.query<mysql.RowDataPacket[]>(query, params);
      return rows as AlertRecord[];
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  let results = store.alerts;
  if (targetFarmerId) {
    results = results.filter(a => a.target_farmer_id === targetFarmerId);
  }
  if (landId) {
    results = results.filter(a => a.target_land_id === landId);
  }
  if (status) {
    results = results.filter(a => a.status === status);
  }
  return results;
}

export async function getAlertById(alertId: string): Promise<AlertRecord | null> {
  const alerts = await getAlerts();
  return alerts.find(alert => alert.id === alertId || alert.alert_id === alertId) || null;
}

export async function saveAlert(alert: AlertRecord): Promise<void> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      await mysqlPool.query(
        `INSERT INTO alerts (id, origin_scan_id, origin_land_id, origin_land_name, target_farmer_id, target_farmer_name, target_land_id, target_land_name, disease_detected, severity, distance_km, radius_km, alert_type, message, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE status=?, message=?`,
        [
          alert.id, alert.origin_scan_id, alert.origin_land_id, alert.origin_land_name, alert.target_farmer_id, alert.target_farmer_name || '', alert.target_land_id, alert.target_land_name, alert.disease_detected, alert.severity, alert.distance_km, alert.radius_km, alert.alert_type, alert.message, alert.status || 'unread', alert.created_at,
          alert.status || 'unread', alert.message
        ]
      );
      return;
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  const existingIdx = store.alerts.findIndex(a => a.id === alert.id);
  if (existingIdx >= 0) {
    store.alerts[existingIdx] = { ...store.alerts[existingIdx], ...alert };
  } else {
    store.alerts.unshift(alert);
  }
  writeLocalJsonDb(store);
}

export async function markAlertStatus(alertId: string, status: 'read' | 'dismissed'): Promise<boolean> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      await mysqlPool.query('UPDATE alerts SET status = ? WHERE id = ?', [status, alertId]);
      return true;
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  const target = store.alerts.find(a => a.id === alertId);
  if (target) {
    target.status = status;
    writeLocalJsonDb(store);
    return true;
  }
  return false;
}

// -------------------------------------------------------------
// DATASET & ADVISORIES
// -------------------------------------------------------------

export async function getDatasetItems(): Promise<any[]> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      const [rows] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT * FROM dataset_items');
      return rows as any[];
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  return store.dataset_items;
}

export async function saveDatasetItem(item: any): Promise<void> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      await mysqlPool.query(
        `INSERT INTO dataset_items (id, title, diseaseClass, source, uploadDate, quality, resolution, fileSize, farmerName, location, imageUrl)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [item.id, item.title, item.diseaseClass, item.source, item.uploadDate, item.quality, item.resolution, item.fileSize, item.farmerName, item.location, item.imageUrl]
      );
      return;
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  store.dataset_items.unshift(item);
  writeLocalJsonDb(store);
}

export async function deleteDatasetItem(id: string): Promise<void> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      await mysqlPool.query('DELETE FROM dataset_items WHERE id = ?', [id]);
      return;
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  store.dataset_items = store.dataset_items.filter(i => i.id !== id);
  writeLocalJsonDb(store);
}

export async function getAdvisories(): Promise<any[]> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      const [rows] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT * FROM advisories ORDER BY created_at DESC');
      return rows as any[];
    } catch (e) {}
  }
  const store = readLocalJsonDb();
  return store.advisories;
}

export async function saveAdvisory(advisory: any): Promise<void> {
  await initDatabase();
  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      await mysqlPool.query(
        `INSERT INTO advisories (id, title, county, severity, message, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
        [advisory.id, advisory.title, advisory.county, advisory.severity, advisory.message, advisory.created_at]
      );
      return;
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  store.advisories.unshift(advisory);
  writeLocalJsonDb(store);
}

export async function getDbStatus(): Promise<DbStatus> {
  await initDatabase();
  const dbName = process.env.MYSQL_DATABASE || process.env.DB_NAME || 'cofai_db';
  const hostName = process.env.MYSQL_HOST || process.env.DB_HOST || 'localhost';
  const portNum = parseInt(process.env.MYSQL_PORT || process.env.DB_PORT || '3306', 10);

  if (activeDriver === 'MySQL' && mysqlPool) {
    try {
      const [u] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) as c FROM users');
      const [l] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) as c FROM lands');
      const [p] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) as c FROM predictions');
      const [al] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) as c FROM alerts');
      const [d] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) as c FROM dataset_items');
      const [a] = await mysqlPool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) as c FROM advisories');

      return {
        driver: 'MySQL',
        connected: true,
        database: dbName,
        host: hostName,
        port: portNum,
        tableCounts: {
          users: u[0].c,
          lands: l[0].c,
          predictions: p[0].c,
          alerts: al[0].c,
          datasetItems: d[0].c,
          advisories: a[0].c
        }
      };
    } catch (e) {}
  }

  const store = readLocalJsonDb();
  return {
    driver: 'Local JSON',
    connected: false,
    database: dbName,
    host: undefined,
    port: undefined,
    tableCounts: {
      users: store.users.length,
      lands: store.lands.length,
      predictions: store.predictions.length,
      alerts: store.alerts.length,
      datasetItems: store.dataset_items.length,
      advisories: store.advisories.length
    }
  };
}
