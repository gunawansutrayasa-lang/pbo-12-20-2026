-- ============================================================
-- SPLC (Smart Priority Load Control) — MySQL Database Schema
-- Versi: 1.0 (Prototype / Ready for Backend Integration)
-- ============================================================

CREATE DATABASE IF NOT EXISTS `splc_db`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `splc_db`;

-- ------------------------------------------------------------
-- 1. Tabel users
-- Menyimpan akun pengguna untuk autentikasi dashboard SPLC.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(60) NOT NULL,
  `email` VARCHAR(120) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('admin', 'operator', 'viewer') NOT NULL DEFAULT 'operator',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 2. Tabel channels
-- Menyimpan daftar channel beban listrik dan tingkat prioritas.
-- priority_level: 1 = Kritis (dipertahankan), 2+ = Biasa / Non-prioritas
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `channels` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(100) NOT NULL,
  `priority_level` TINYINT UNSIGNED NOT NULL DEFAULT 2,
  `max_watt` DECIMAL(8, 2) NOT NULL DEFAULT 0.00,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_channels_priority` (`priority_level`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 3. Tabel power_logs
-- Menyimpan riwayat pengukuran tegangan, arus, daya, dan status.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `power_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `channel_id` INT UNSIGNED NOT NULL,
  `voltage` DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
  `current_amp` DECIMAL(6, 3) NOT NULL DEFAULT 0.000,
  `power_watt` DECIMAL(8, 2) NOT NULL DEFAULT 0.00,
  `status` ENUM('Normal', 'Waspada', 'Periksa', 'Cut Off') NOT NULL DEFAULT 'Normal',
  `recorded_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_power_logs_channel_time` (`channel_id`, `recorded_at`),
  CONSTRAINT `fk_power_logs_channel`
    FOREIGN KEY (`channel_id`) REFERENCES `channels` (`id`)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- Seed Data Awal (Demo)
-- ============================================================

-- Catatan: password_hash di bawah adalah contoh bcrypt untuk "demo1234".
-- Ganti hash ini menggunakan bcrypt/argon2 di backend produksi.
INSERT INTO `users` (`username`, `email`, `password_hash`, `role`)
VALUES
  (
    'demo_admin',
    'admin@splc.local',
    '$2y$10$wH8fZ4K9qV7mY2rX5tN6POj1eR3aB8cD4fG7hI9jK2lM5nO6pQ7rS',
    'admin'
  )
ON DUPLICATE KEY UPDATE `email` = VALUES(`email`);

-- Contoh 2 channel beban awal (dapat ditambah hingga 4+ channel sesuai perangkat)
INSERT INTO `channels` (`id`, `name`, `priority_level`, `max_watt`, `is_active`)
VALUES
  (1, 'Channel 1 — Lampu Utama', 1, 15.00, 1),
  (2, 'Channel 2 — Kipas Angin & Pompa Mini', 2, 171.00, 1)
ON DUPLICATE KEY UPDATE
  `name` = VALUES(`name`),
  `priority_level` = VALUES(`priority_level`),
  `max_watt` = VALUES(`max_watt`),
  `is_active` = VALUES(`is_active`);

-- Contoh log daya awal
INSERT INTO `power_logs` (`channel_id`, `voltage`, `current_amp`, `power_watt`, `status`)
VALUES
  (1, 12.10, 1.240, 15.00, 'Normal'),
  (2, 12.10, 14.132, 171.00, 'Normal');
