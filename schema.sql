-- =======================================================
-- CofAI Coffee Disease & Pest Detection System
-- MySQL Workbench Database Initialization Script
-- =======================================================

-- 1. Create Database
CREATE DATABASE IF NOT EXISTS `cofai_db` 
  DEFAULT CHARACTER SET utf8mb4 
  COLLATE utf8mb4_unicode_ci;

USE `cofai_db`;

-- -------------------------------------------------------
-- Table 2: `users`
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(255) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `role` VARCHAR(64) NOT NULL DEFAULT 'Farmer',
  `county` VARCHAR(128) NOT NULL,
  `farmName` VARCHAR(255) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------
-- Table 3: `predictions`
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS `predictions` (
  `id` VARCHAR(64) NOT NULL,
  `imageId` VARCHAR(64) DEFAULT NULL,
  `imageUrl` TEXT DEFAULT NULL,
  `diseaseClass` VARCHAR(128) DEFAULT NULL,
  `confidenceScore` DOUBLE DEFAULT '0',
  `probabilities` JSON DEFAULT NULL,
  `predictionTimeMs` INT DEFAULT '0',
  `treatment` JSON DEFAULT NULL,
  `timestamp` VARCHAR(64) DEFAULT NULL,
  `userId` VARCHAR(64) DEFAULT NULL,
  `userName` VARCHAR(255) DEFAULT NULL,
  `userRole` VARCHAR(64) DEFAULT NULL,
  `location` VARCHAR(255) DEFAULT NULL,
  `imageQuality` VARCHAR(64) DEFAULT NULL,
  `resolution` VARCHAR(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_predictions_user` (`userId`),
  KEY `idx_predictions_disease` (`diseaseClass`),
  CONSTRAINT `fk_predictions_user` FOREIGN KEY (`userId`) REFERENCES `users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------
-- Table 4: `dataset_items`
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS `dataset_items` (
  `id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) DEFAULT NULL,
  `diseaseClass` VARCHAR(128) DEFAULT NULL,
  `source` VARCHAR(128) DEFAULT NULL,
  `uploadDate` VARCHAR(64) DEFAULT NULL,
  `quality` VARCHAR(64) DEFAULT NULL,
  `resolution` VARCHAR(64) DEFAULT NULL,
  `fileSize` VARCHAR(64) DEFAULT NULL,
  `farmerName` VARCHAR(255) DEFAULT NULL,
  `location` VARCHAR(255) DEFAULT NULL,
  `imageUrl` TEXT DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_dataset_disease` (`diseaseClass`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------
-- Table 5: `advisories`
-- -------------------------------------------------------
CREATE TABLE IF NOT EXISTS `advisories` (
  `id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) DEFAULT NULL,
  `county` VARCHAR(128) DEFAULT NULL,
  `severity` VARCHAR(64) DEFAULT NULL,
  `message` TEXT DEFAULT NULL,
  `created_at` VARCHAR(64) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_advisories_county` (`county`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------
-- Initial Seed Data
-- -------------------------------------------------------

INSERT INTO `users` (`id`, `name`, `email`, `role`, `county`, `farmName`) 
VALUES 
  ('USR-8821', 'Wanjiku Kamau', 'wanjiku.kamau@kiambufarmers.co.ke', 'Farmer', 'Kiambu County', 'Kamau Coffee Estate Block A'),
  ('USR-9010', 'Dr. Joseph Omondi', 'omondi@kalro.org', 'Agricultural Officer', 'Nyeri County', 'KALRO Coffee Research Station'),
  ('USR-1001', 'Admin System', 'admin@coffeediseasesystem.org', 'Administrator', 'Nairobi HQ', 'CofAI System Operations')
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);

INSERT INTO `predictions` (`id`, `imageId`, `imageUrl`, `diseaseClass`, `confidenceScore`, `probabilities`, `predictionTimeMs`, `treatment`, `timestamp`, `userId`, `userName`, `userRole`, `location`, `imageQuality`, `resolution`)
VALUES 
  ('PRD-9901', 'IMG-1042', '/api/sample/rust', 'Coffee Leaf Rust', 97.4, '{"healthy": 1.2, "rust": 97.4, "mites": 1.0, "unknown": 0.4}', 145, '{"recommendedTreatment": ["Copper Oxychloride 50 WP spray"], "severity": "High"}', '2026-07-31 14:32:10', 'USR-8821', 'Wanjiku Kamau', 'Farmer', 'Kiambu Block A4', 'High', '1920x1080'),
  ('PRD-9902', 'IMG-1043', '/api/sample/healthy', 'Healthy', 99.1, '{"healthy": 99.1, "rust": 0.4, "mites": 0.3, "unknown": 0.2}', 120, '{"recommendedTreatment": ["Maintain balanced N-P-K fertilizer"], "severity": "None"}', '2026-07-30 09:15:42', 'USR-8821', 'Wanjiku Kamau', 'Farmer', 'Kiambu Block C2', 'High', '1920x1080'),
  ('PRD-9903', 'IMG-1044', '/api/sample/mite', 'Spider Mites', 92.8, '{"healthy": 2.1, "rust": 3.5, "mites": 92.8, "unknown": 1.6}', 138, '{"recommendedTreatment": ["Neem oil emulsion + water jet spray"], "severity": "Medium"}', '2026-07-29 11:45:00', 'USR-8821', 'Wanjiku Kamau', 'Farmer', 'Kiambu North Ridge', 'High', '1920x1080')
ON DUPLICATE KEY UPDATE `diseaseClass` = VALUES(`diseaseClass`);

INSERT INTO `dataset_items` (`id`, `title`, `diseaseClass`, `source`, `uploadDate`, `quality`, `resolution`, `fileSize`, `farmerName`, `location`, `imageUrl`)
VALUES
  ('KAG-001', 'Kaggle Arabica Leaf Healthy Specimen #12', 'Healthy', 'Kaggle', '2026-01-10', 'High', '1920x1080', '1.8 MB', 'Kaggle Open Dataset', 'Nyeri County', 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80'),
  ('KAG-002', 'Kaggle Leaf Rust Stage 2 #44', 'Coffee Leaf Rust', 'Kaggle', '2026-01-12', 'High', '2048x1536', '2.4 MB', 'Kaggle Plant Pathology Research', 'Murang\'a County', 'https://images.unsplash.com/photo-1596704017254-9b121068fb31?auto=format&fit=crop&w=800&q=80')
ON DUPLICATE KEY UPDATE `title` = VALUES(`title`);
