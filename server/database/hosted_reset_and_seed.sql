-- =============================================================================
-- hosted_reset_and_seed.sql — Manual Reset & Seed Script for Hosted MySQL
-- =============================================================================
-- PURPOSE:
--   Run this single SQL script manually in MySQL Workbench, Aiven Query Editor,
--   phpMyAdmin, or the mysql CLI against your hosted database (e.g. defaultdb)
--   to:
--     1. Drop all old tables and clear all existing data safely.
--     2. Recreate all 16 schema tables cleanly (without CREATE/DROP DATABASE).
--     3. Insert fresh demo accounts, wards, sections, all 50 beds, patients,
--        admissions, vitals, transfer logs, hospitals, clinical requests,
--        medical equipment, maintenance logs, and shortage alerts.
--
-- DEMO LOGIN PASSWORDS (NOT TEMPORARY):
--   admin@hospital.com           / Admin@1234
--   wardadmin@hospital.com       / WardAdmin@1234
--   staff@hospital.com           / Staff@1234
--   nurse@hospital.com           / Nurse@1234
--   admissiondoctor@hospital.com / Doctor@1234
--   doctor@hospital.com          / Doctor@1234
--
-- NOTE FOR CLOUD DATABASES (e.g., Aiven defaultdb):
--   Select your target database before running (or uncomment `USE defaultdb;`).
-- =============================================================================

-- USE defaultdb;

-- -----------------------------------------------------------------------------
-- SECTION 1: REMOVE ALL EXISTING DATA & TABLES
-- -----------------------------------------------------------------------------
SET FOREIGN_KEY_CHECKS = 0;

-- Drop camelCase tables
DROP TABLE IF EXISTS user_ward_assignments;
DROP TABLE IF EXISTS clinicalRequest;
DROP TABLE IF EXISTS patientVitals;
DROP TABLE IF EXISTS shortageAlertLog;
DROP TABLE IF EXISTS equipmentMaintenanceLog;
DROP TABLE IF EXISTS equipment;
DROP TABLE IF EXISTS hospitalTransfer;
DROP TABLE IF EXISTS hospital;
DROP TABLE IF EXISTS wardTransfer;
DROP TABLE IF EXISTS patientAdmission;
DROP TABLE IF EXISTS patient;
DROP TABLE IF EXISTS bed;
DROP TABLE IF EXISTS section;
DROP TABLE IF EXISTS ward;
DROP TABLE IF EXISTS department;
DROP TABLE IF EXISTS users;

-- Also drop lowercase variants in case an older Linux MySQL host created them
DROP TABLE IF EXISTS clinicalrequest;
DROP TABLE IF EXISTS patientvitals;
DROP TABLE IF EXISTS shortagealertlog;
DROP TABLE IF EXISTS equipmentmaintenancelog;
DROP TABLE IF EXISTS hospitaltransfer;
DROP TABLE IF EXISTS wardtransfer;
DROP TABLE IF EXISTS patientadmission;

-- -----------------------------------------------------------------------------
-- SECTION 2: RECREATE ALL 16 TABLES
-- -----------------------------------------------------------------------------

CREATE TABLE users (
  id                  INT           NOT NULL AUTO_INCREMENT,
  fullName            VARCHAR(150)  NOT NULL,
  email               VARCHAR(255)  NOT NULL UNIQUE,
  passwordHash        VARCHAR(255)  NOT NULL,
  role                ENUM('admin', 'wardAdmin', 'admissionDoctor', 'nurse', 'doctor') NOT NULL,
  contactNumber       VARCHAR(20)   DEFAULT NULL,
  status              ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  isTemporaryPassword TINYINT(1)    NOT NULL DEFAULT 0,
  createdAt           TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt           TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy           INT           DEFAULT NULL,
  updatedBy           INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_users_createdBy FOREIGN KEY (createdBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_users_updatedBy FOREIGN KEY (updatedBy) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE department (
  id              INT           NOT NULL AUTO_INCREMENT,
  departmentName  VARCHAR(150)  NOT NULL,
  createdAt       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy       INT           DEFAULT NULL,
  updatedBy       INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_dept_createdBy FOREIGN KEY (createdBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_dept_updatedBy FOREIGN KEY (updatedBy) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ward (
  id                INT           NOT NULL AUTO_INCREMENT,
  wardName          VARCHAR(150)  NOT NULL,
  wardType          ENUM('General', 'ICU', 'Maternity', 'Pediatric', 'Surgical', 'Emergency') NOT NULL,
  departmentId      INT           NOT NULL,
  totalBeds         INT           NOT NULL DEFAULT 0,
  minBedThreshold   INT           NOT NULL DEFAULT 0,
  floorLocation     VARCHAR(100)  DEFAULT NULL,
  status            ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  createdAt         TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt         TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy         INT           DEFAULT NULL,
  updatedBy         INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_ward_departmentId FOREIGN KEY (departmentId) REFERENCES department (id) ON DELETE CASCADE,
  CONSTRAINT fk_ward_createdBy    FOREIGN KEY (createdBy)    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_ward_updatedBy    FOREIGN KEY (updatedBy)    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE section (
  id           INT           NOT NULL AUTO_INCREMENT,
  sectionName  VARCHAR(100)  NOT NULL,
  wardId       INT           NOT NULL,
  createdAt    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy    INT           DEFAULT NULL,
  updatedBy    INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_section_wardId    FOREIGN KEY (wardId)    REFERENCES ward (id) ON DELETE CASCADE,
  CONSTRAINT fk_section_createdBy FOREIGN KEY (createdBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_section_updatedBy FOREIGN KEY (updatedBy) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE bed (
  id          INT           NOT NULL AUTO_INCREMENT,
  wardId      INT           NOT NULL,
  sectionId   INT           DEFAULT NULL,
  bedNumber   VARCHAR(20)   NOT NULL,
  bedStatus   ENUM('available', 'occupied', 'maintenance') NOT NULL DEFAULT 'available',
  createdAt   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy   INT           DEFAULT NULL,
  updatedBy   INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_bed_wardId    FOREIGN KEY (wardId)    REFERENCES ward (id) ON DELETE CASCADE,
  CONSTRAINT fk_bed_sectionId FOREIGN KEY (sectionId) REFERENCES section (id) ON DELETE SET NULL,
  CONSTRAINT fk_bed_createdBy FOREIGN KEY (createdBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_bed_updatedBy FOREIGN KEY (updatedBy) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE patient (
  id              INT           NOT NULL AUTO_INCREMENT,
  fullName        VARCHAR(150)  NOT NULL,
  dateOfBirth     DATE          NOT NULL,
  gender          ENUM('male', 'female', 'other') NOT NULL,
  patientNIC      VARCHAR(20)   DEFAULT NULL UNIQUE,
  isMinor         TINYINT(1)    NOT NULL DEFAULT 0,
  guardianName    VARCHAR(150)  DEFAULT NULL,
  guardianNIC     VARCHAR(20)   DEFAULT NULL,
  contactNumber   VARCHAR(20)   DEFAULT NULL,
  address         TEXT          DEFAULT NULL,
  bloodGroup      ENUM('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown') NOT NULL DEFAULT 'Unknown',
  createdAt       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy       INT           DEFAULT NULL,
  updatedBy       INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_patient_createdBy FOREIGN KEY (createdBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_patient_updatedBy FOREIGN KEY (updatedBy) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE patientAdmission (
  id                      INT           NOT NULL AUTO_INCREMENT,
  patientId               INT           NOT NULL,
  wardId                  INT           NOT NULL,
  bedId                   INT           DEFAULT NULL,
  admittedBy              INT           NOT NULL,
  admissionDate           DATETIME      NOT NULL,
  status                  ENUM('admitted', 'discharged', 'transferredOut') NOT NULL DEFAULT 'admitted',
  isTransfer              BOOLEAN       NOT NULL DEFAULT FALSE,
  dischargeDate           DATETIME      DEFAULT NULL,
  dischargeNotes          TEXT          DEFAULT NULL,
  admissionNotes          TEXT          DEFAULT NULL,
  emergencyContactName    VARCHAR(150)  DEFAULT NULL,
  emergencyContactNumber  VARCHAR(20)   DEFAULT NULL,
  qrCodeData              TEXT          DEFAULT NULL,
  createdAt               TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt               TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy               INT           DEFAULT NULL,
  updatedBy               INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_pa_patientId   FOREIGN KEY (patientId)   REFERENCES patient (id) ON DELETE CASCADE,
  CONSTRAINT fk_pa_wardId      FOREIGN KEY (wardId)      REFERENCES ward (id),
  CONSTRAINT fk_pa_bedId       FOREIGN KEY (bedId)       REFERENCES bed (id) ON DELETE SET NULL,
  CONSTRAINT fk_pa_admittedBy  FOREIGN KEY (admittedBy)  REFERENCES users (id),
  CONSTRAINT fk_pa_createdBy   FOREIGN KEY (createdBy)   REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_pa_updatedBy   FOREIGN KEY (updatedBy)   REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE wardTransfer (
  id              INT           NOT NULL AUTO_INCREMENT,
  admissionId     INT           NOT NULL,
  fromWardId      INT           NOT NULL,
  toWardId        INT           NOT NULL,
  fromBedId       INT           DEFAULT NULL,
  toBedId         INT           DEFAULT NULL,
  transferReason  TEXT          DEFAULT NULL,
  transferredBy   INT           NOT NULL,
  transferDate    DATETIME      NOT NULL,
  createdAt       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy       INT           DEFAULT NULL,
  updatedBy       INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_wt_admissionId   FOREIGN KEY (admissionId)   REFERENCES patientAdmission (id) ON DELETE CASCADE,
  CONSTRAINT fk_wt_fromWardId    FOREIGN KEY (fromWardId)    REFERENCES ward (id),
  CONSTRAINT fk_wt_toWardId      FOREIGN KEY (toWardId)      REFERENCES ward (id),
  CONSTRAINT fk_wt_fromBedId     FOREIGN KEY (fromBedId)     REFERENCES bed (id),
  CONSTRAINT fk_wt_toBedId       FOREIGN KEY (toBedId)       REFERENCES bed (id),
  CONSTRAINT fk_wt_transferredBy FOREIGN KEY (transferredBy) REFERENCES users (id),
  CONSTRAINT fk_wt_createdBy     FOREIGN KEY (createdBy)     REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_wt_updatedBy     FOREIGN KEY (updatedBy)     REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE hospital (
  id              INT           NOT NULL AUTO_INCREMENT,
  hospitalName    VARCHAR(200)  NOT NULL,
  address         TEXT          DEFAULT NULL,
  contactNumber   VARCHAR(20)   DEFAULT NULL,
  createdAt       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy       INT           DEFAULT NULL,
  updatedBy       INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_hospital_createdBy FOREIGN KEY (createdBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_hospital_updatedBy FOREIGN KEY (updatedBy) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE hospitalTransfer (
  id              INT           NOT NULL AUTO_INCREMENT,
  admissionId     INT           NOT NULL,
  hospitalId      INT           NOT NULL,
  transferOutDate DATETIME      NOT NULL,
  transferReason  TEXT          DEFAULT NULL,
  transferredBy   INT           NOT NULL,
  returnDate      DATETIME      DEFAULT NULL,
  createdAt       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy       INT           DEFAULT NULL,
  updatedBy       INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_ht_admissionId   FOREIGN KEY (admissionId)   REFERENCES patientAdmission (id) ON DELETE CASCADE,
  CONSTRAINT fk_ht_hospitalId    FOREIGN KEY (hospitalId)    REFERENCES hospital (id),
  CONSTRAINT fk_ht_transferredBy FOREIGN KEY (transferredBy) REFERENCES users (id),
  CONSTRAINT fk_ht_createdBy     FOREIGN KEY (createdBy)     REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_ht_updatedBy     FOREIGN KEY (updatedBy)     REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE equipment (
  id                    INT           NOT NULL AUTO_INCREMENT,
  equipmentName         VARCHAR(150)  NOT NULL,
  quantity              INT           NOT NULL DEFAULT 0,
  status                ENUM('available', 'inUse', 'maintenance') NOT NULL DEFAULT 'available',
  minQuantityThreshold  INT           NOT NULL DEFAULT 0,
  wardId                INT           NOT NULL,
  createdAt             TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt             TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy             INT           DEFAULT NULL,
  updatedBy             INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_equip_wardId    FOREIGN KEY (wardId)    REFERENCES ward (id) ON DELETE CASCADE,
  CONSTRAINT fk_equip_createdBy FOREIGN KEY (createdBy) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_equip_updatedBy FOREIGN KEY (updatedBy) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE equipmentMaintenanceLog (
  id                  INT           NOT NULL AUTO_INCREMENT,
  equipmentId         INT           NOT NULL,
  maintenanceDate     DATETIME      NOT NULL,
  performedBy         INT           NOT NULL,
  notes               TEXT          DEFAULT NULL,
  nextScheduledDate   DATETIME      DEFAULT NULL,
  createdAt           TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt           TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy           INT           DEFAULT NULL,
  updatedBy           INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_eml_equipmentId  FOREIGN KEY (equipmentId) REFERENCES equipment (id) ON DELETE CASCADE,
  CONSTRAINT fk_eml_performedBy  FOREIGN KEY (performedBy) REFERENCES users (id),
  CONSTRAINT fk_eml_createdBy    FOREIGN KEY (createdBy)   REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_eml_updatedBy    FOREIGN KEY (updatedBy)   REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE shortageAlertLog (
  id            INT           NOT NULL AUTO_INCREMENT,
  wardId        INT           DEFAULT NULL,
  equipmentId   INT           DEFAULT NULL,
  alertType     ENUM('bedShortage', 'equipmentShortage') NOT NULL,
  triggeredAt   DATETIME      NOT NULL,
  resolvedAt    DATETIME      DEFAULT NULL,
  createdAt     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy     INT           DEFAULT NULL,
  updatedBy     INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_sal_wardId      FOREIGN KEY (wardId)      REFERENCES ward (id) ON DELETE CASCADE,
  CONSTRAINT fk_sal_equipmentId FOREIGN KEY (equipmentId) REFERENCES equipment (id) ON DELETE CASCADE,
  CONSTRAINT fk_sal_createdBy   FOREIGN KEY (createdBy)   REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_sal_updatedBy   FOREIGN KEY (updatedBy)   REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE patientVitals (
  id              INT             NOT NULL AUTO_INCREMENT,
  admissionId     INT             NOT NULL,
  temperature     DECIMAL(4, 1)   DEFAULT NULL,
  bloodPressure   VARCHAR(20)     DEFAULT NULL,
  pulse           INT             DEFAULT NULL,
  recordedBy      INT             NOT NULL,
  recordedAt      DATETIME        NOT NULL,
  createdAt       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy       INT             DEFAULT NULL,
  updatedBy       INT             DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_pv_admissionId FOREIGN KEY (admissionId) REFERENCES patientAdmission (id) ON DELETE CASCADE,
  CONSTRAINT fk_pv_recordedBy  FOREIGN KEY (recordedBy)  REFERENCES users (id),
  CONSTRAINT fk_pv_createdBy   FOREIGN KEY (createdBy)   REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_pv_updatedBy   FOREIGN KEY (updatedBy)   REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE clinicalRequest (
  id            INT           NOT NULL AUTO_INCREMENT,
  admissionId   INT           NOT NULL,
  requestType   ENUM('discharge') NOT NULL,
  requestStatus ENUM('pending', 'approved', 'rejected') DEFAULT 'pending',
  requestedBy   INT           NOT NULL,
  requestNotes  TEXT          DEFAULT NULL,
  reviewedBy    INT           DEFAULT NULL,
  reviewedAt    TIMESTAMP     NULL DEFAULT NULL,
  reviewNotes   TEXT          DEFAULT NULL,
  createdAt     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  createdBy     INT           DEFAULT NULL,
  updatedBy     INT           DEFAULT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_cr_admissionId FOREIGN KEY (admissionId) REFERENCES patientAdmission (id) ON DELETE CASCADE,
  CONSTRAINT fk_cr_requestedBy FOREIGN KEY (requestedBy) REFERENCES users (id),
  CONSTRAINT fk_cr_reviewedBy  FOREIGN KEY (reviewedBy)  REFERENCES users (id),
  CONSTRAINT fk_cr_createdBy   FOREIGN KEY (createdBy)   REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_cr_updatedBy   FOREIGN KEY (updatedBy)   REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE user_ward_assignments (
  id          INT           NOT NULL AUTO_INCREMENT,
  userId      INT           NOT NULL,
  wardId      INT           NOT NULL,
  createdAt   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY unique_user_ward (userId, wardId),
  CONSTRAINT fk_uwa_userId FOREIGN KEY (userId) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_uwa_wardId FOREIGN KEY (wardId) REFERENCES ward (id)  ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- -----------------------------------------------------------------------------
-- SECTION 3: SEED DEMO DATA (Explicit IDs keep FKs safe on cloud clusters)
-- -----------------------------------------------------------------------------

-- 3.1 Users (Bcrypt hashes generated with cost factor 10)
INSERT INTO users (id, fullName, email, passwordHash, role, contactNumber, status, isTemporaryPassword) VALUES
  (1, 'System Administrator',          'admin@hospital.com',           '$2a$10$/mts.elZiXlQ/ArzZ8is0ODFLBJwOvBZmFyzuLj7UIBeXMWviEUdW', 'admin',           '01112345678', 'active', 0),
  (2, 'Ward Admin User',               'wardadmin@hospital.com',       '$2a$10$ZhKnn.2brqQvSN7Y/3j7fuRup5kfVpt91UXrK2z5gGEiqC1NKp.0C', 'wardAdmin',       '01112345679', 'active', 0),
  (3, 'Staff Nurse',                   'staff@hospital.com',           '$2a$10$LjOQfPUKxNTYUGS35GInluNyCrEeQiGnvPfr01nimA3SSPNElTPSK', 'nurse',           '01112345680', 'active', 0),
  (4, 'Nurse Sarah',                   'nurse@hospital.com',           '$2a$10$NzWcAMLv.pmvzBrTzwZSHOa1Xc7KhtPICSe6bR9WAJTeV1QKpWB/S', 'nurse',           '01112345681', 'active', 0),
  (5, 'Dr. Jane (Admission Doctor)',   'admissiondoctor@hospital.com', '$2a$10$WBChgTSTMK1eYKqt5MZjtOUYWgbHR7ANN/g3l0nj1SdYh3x7PYz3O', 'admissionDoctor', '01112345682', 'active', 0),
  (6, 'Dr. Ahmad (Ward Doctor)',       'doctor@hospital.com',          '$2a$10$WBChgTSTMK1eYKqt5MZjtOUYWgbHR7ANN/g3l0nj1SdYh3x7PYz3O', 'doctor',          '01112345683', 'active', 0);

-- 3.2 Departments
INSERT INTO department (id, departmentName, createdBy, updatedBy) VALUES
  (1, 'General Medicine',          1, 1),
  (2, 'Cardiology',                1, 1),
  (3, 'Intensive Care Unit (ICU)', 1, 1),
  (4, 'Pediatrics',                1, 1),
  (5, 'Surgery & Trauma',          1, 1),
  (6, 'Emergency',                 1, 1);

-- 3.3 Wards
INSERT INTO ward (id, wardName, wardType, departmentId, totalBeds, minBedThreshold, floorLocation, status, createdBy, updatedBy) VALUES
  (1, 'General Ward A',         'General',   1, 10, 3, 'Level 1',      'active', 1, 1),
  (2, 'ICU Ward',               'ICU',       3,  6, 2, 'Level 2',      'active', 1, 1),
  (3, 'Pediatric Care Ward',    'Pediatric', 4,  8, 2, 'Level 2',      'active', 1, 1),
  (4, 'Surgical Recovery Ward', 'Surgical',  5,  8, 2, 'Level 3',      'active', 1, 1),
  (5, 'Emergency Unit',         'Emergency', 6, 10, 3, 'Ground Floor', 'active', 1, 1),
  (6, 'Maternity Ward',         'Maternity', 1,  8, 2, 'Level 1',      'active', 1, 1);

-- 3.4 Staff Ward Assignments
INSERT INTO user_ward_assignments (id, userId, wardId) VALUES
  (1, 2, 1), -- Ward Admin User -> General Ward A
  (2, 3, 1), -- Staff Nurse     -> General Ward A
  (3, 4, 2); -- Nurse Sarah     -> ICU Ward

-- 3.5 Sections
INSERT INTO section (id, sectionName, wardId, createdBy, updatedBy) VALUES
  (1, 'Bay A (Standard)',        1, 1, 1),
  (2, 'Bay B (High Dependency)', 1, 1, 1),
  (3, 'ICU Isolation Room',      2, 1, 1),
  (4, 'ICU Main Bay',            2, 1, 1),
  (5, 'Infants Nursery',         3, 1, 1),
  (6, 'Children General Bay',    3, 1, 1);

-- 3.6 Beds (50 beds total across all 6 wards)
INSERT INTO bed (id, wardId, sectionId, bedNumber, bedStatus, createdBy, updatedBy) VALUES
  -- General Ward A (10 beds)
  ( 1, 1,    1, 'GA-01',  'occupied',    1, 1),
  ( 2, 1,    1, 'GA-02',  'occupied',    1, 1),
  ( 3, 1,    1, 'GA-03',  'maintenance', 1, 1),
  ( 4, 1,    2, 'GA-04',  'available',   1, 1),
  ( 5, 1,    2, 'GA-05',  'available',   1, 1),
  ( 6, 1,    2, 'GA-06',  'available',   1, 1),
  ( 7, 1, NULL, 'GA-07',  'available',   1, 1),
  ( 8, 1, NULL, 'GA-08',  'available',   1, 1),
  ( 9, 1, NULL, 'GA-09',  'available',   1, 1),
  (10, 1, NULL, 'GA-10',  'available',   1, 1),
  -- ICU Ward (6 beds)
  (11, 2,    3, 'ICU-01', 'occupied',    1, 1),
  (12, 2,    4, 'ICU-02', 'available',   1, 1),
  (13, 2,    4, 'ICU-03', 'available',   1, 1),
  (14, 2,    4, 'ICU-04', 'available',   1, 1),
  (15, 2,    4, 'ICU-05', 'available',   1, 1),
  (16, 2,    4, 'ICU-06', 'available',   1, 1),
  -- Pediatric Care Ward (8 beds)
  (17, 3,    6, 'PED-01', 'occupied',    1, 1),
  (18, 3,    6, 'PED-02', 'available',   1, 1),
  (19, 3,    6, 'PED-03', 'available',   1, 1),
  (20, 3,    5, 'PED-04', 'available',   1, 1),
  (21, 3,    5, 'PED-05', 'available',   1, 1),
  (22, 3, NULL, 'PED-06', 'available',   1, 1),
  (23, 3, NULL, 'PED-07', 'available',   1, 1),
  (24, 3, NULL, 'PED-08', 'available',   1, 1),
  -- Surgical Recovery Ward (8 beds)
  (25, 4, NULL, 'SR-01',  'available',   1, 1),
  (26, 4, NULL, 'SR-02',  'available',   1, 1),
  (27, 4, NULL, 'SR-03',  'available',   1, 1),
  (28, 4, NULL, 'SR-04',  'available',   1, 1),
  (29, 4, NULL, 'SR-05',  'available',   1, 1),
  (30, 4, NULL, 'SR-06',  'available',   1, 1),
  (31, 4, NULL, 'SR-07',  'available',   1, 1),
  (32, 4, NULL, 'SR-08',  'available',   1, 1),
  -- Emergency Unit (10 beds)
  (33, 5, NULL, 'EM-01',  'available',   1, 1),
  (34, 5, NULL, 'EM-02',  'available',   1, 1),
  (35, 5, NULL, 'EM-03',  'available',   1, 1),
  (36, 5, NULL, 'EM-04',  'available',   1, 1),
  (37, 5, NULL, 'EM-05',  'available',   1, 1),
  (38, 5, NULL, 'EM-06',  'available',   1, 1),
  (39, 5, NULL, 'EM-07',  'available',   1, 1),
  (40, 5, NULL, 'EM-08',  'available',   1, 1),
  (41, 5, NULL, 'EM-09',  'available',   1, 1),
  (42, 5, NULL, 'EM-10',  'available',   1, 1),
  -- Maternity Ward (8 beds)
  (43, 6, NULL, 'MT-01',  'available',   1, 1),
  (44, 6, NULL, 'MT-02',  'available',   1, 1),
  (45, 6, NULL, 'MT-03',  'available',   1, 1),
  (46, 6, NULL, 'MT-04',  'available',   1, 1),
  (47, 6, NULL, 'MT-05',  'available',   1, 1),
  (48, 6, NULL, 'MT-06',  'available',   1, 1),
  (49, 6, NULL, 'MT-07',  'available',   1, 1),
  (50, 6, NULL, 'MT-08',  'available',   1, 1);

-- 3.7 Master Patients
INSERT INTO patient (id, fullName, dateOfBirth, gender, patientNIC, isMinor, guardianName, guardianNIC, contactNumber, address, bloodGroup, createdBy, updatedBy) VALUES
  (1, 'Kasun Perera',         '1988-04-12', 'male',   '198810203040', 0, NULL,                     NULL,           '0771234567', '12 Temple Road, Colombo 03',  'O+',  1, 1),
  (2, 'Nimali Fernando',      '1995-09-23', 'female', '199558901234', 0, NULL,                     NULL,           '0719876543', '45 Lake Drive, Rajagiriya',   'B+',  1, 1),
  (3, 'Sunil Wickramasinghe', '1962-11-05', 'male',   '196231204567', 0, NULL,                     NULL,           '0723456789', '88 Galle Road, Mount Lavinia','A+',  1, 1),
  (4, 'Amaya Silva (Minor)',  '2018-06-15', 'female', NULL,           1, 'Dhammika Silva (Mother)', '198462304999', '0761122334', '24 Flower Road, Colombo 07',  'AB+', 1, 1),
  (5, 'Ravi Jayawardena',     '1979-01-30', 'male',   '197903001234', 0, NULL,                     NULL,           '0789988776', '10 Kandy Road, Kelaniya',     'O-',  1, 1);

-- 3.8 Patient Admissions
INSERT INTO patientAdmission (
  id, patientId, wardId, bedId, admittedBy, admissionDate, status, isTransfer,
  dischargeDate, dischargeNotes, admissionNotes, emergencyContactName, emergencyContactNumber, qrCodeData,
  createdBy, updatedBy
) VALUES
  (1, 1, 1,    1, 3, DATE_SUB(NOW(), INTERVAL 2 DAY),  'admitted',   0, NULL, NULL,
   'Admitted for observation and antibiotic therapy for acute gastroenteritis.',
   'Chamari Perera (Wife)', '0779998888', '{"admissionId":1,"patient":"Kasun Perera","ward":"General Ward A","bed":"GA-01"}', 1, 1),
  (2, 2, 1,    2, 3, DATE_SUB(NOW(), INTERVAL 5 DAY),  'admitted',   0, NULL, NULL,
   'Post-operative recovery following appendectomy.',
   'Kamal Fernando (Brother)', '0715554444', '{"admissionId":2,"patient":"Nimali Fernando","ward":"General Ward A","bed":"GA-02"}', 1, 1),
  (3, 3, 2,   11, 6, DATE_SUB(NOW(), INTERVAL 2 DAY),  'admitted',   0, NULL, NULL,
   'Critical cardiac monitoring following non-ST elevation myocardial infarction.',
   'Malini Wickramasinghe', '0728887777', '{"admissionId":3,"patient":"Sunil Wickramasinghe","ward":"ICU Ward","bed":"ICU-01"}', 1, 1),
  (4, 4, 3,   17, 3, DATE_SUB(NOW(), INTERVAL 2 DAY),  'admitted',   0, NULL, NULL,
   'High fever and viral bronchiolitis. Pediatric observation required.',
   'Dhammika Silva (Mother)', '0761122334', '{"admissionId":4,"patient":"Amaya Silva (Minor)","ward":"Pediatric Care Ward","bed":"PED-01"}', 1, 1),
  (5, 5, 1, NULL, 3, DATE_SUB(NOW(), INTERVAL 10 DAY), 'discharged', 0, DATE_SUB(NOW(), INTERVAL 8 DAY),
   'Stable vitals, prescribed 5-day course of amoxicillin. Follow-up in 2 weeks.',
   'Treated for acute bronchitis. Fully recovered and discharged.',
   'Priyanka Jayawardena', '0781112222', '{"admissionId":5,"patient":"Ravi Jayawardena","status":"discharged"}', 1, 1);

-- 3.9 Patient Vitals
INSERT INTO patientVitals (id, admissionId, temperature, bloodPressure, pulse, recordedBy, recordedAt, createdBy, updatedBy) VALUES
  (1, 1, 37.2, '120/80',  74, 3, NOW(), 1, 1),
  (2, 2, 36.8, '118/76',  68, 3, NOW(), 1, 1),
  (3, 3, 38.1, '145/95',  98, 6, NOW(), 1, 1),
  (4, 4, 37.8, '100/65', 110, 3, NOW(), 1, 1);

-- 3.10 Internal Ward Transfers
INSERT INTO wardTransfer (id, admissionId, fromWardId, toWardId, fromBedId, toBedId, transferReason, transferredBy, transferDate, createdBy, updatedBy) VALUES
  (1, 1, 1, 1, 4, 1, 'Moved closer to nursing station for closer monitoring during fluid therapy.', 3, NOW(), 1, 1);

-- 3.11 External Hospitals Reference List
INSERT INTO hospital (id, hospitalName, address, contactNumber, createdBy, updatedBy) VALUES
  (1, 'National Hospital of Sri Lanka (NHSL)',  'Regent Street, Colombo 10',      '0112691111', 1, 1),
  (2, 'Teaching Hospital Karapitiya',           'Karapitiya, Galle',              '0912232250', 1, 1),
  (3, 'National Hospital Kandy',                'William Gopallawa Mawatha, Kandy','0812222261', 1, 1),
  (4, 'Sri Jayewardenepura General Hospital',   'Thalapathpitiya, Nugegoda',      '0112778610', 1, 1);

-- 3.12 Clinical Requests (Discharge Reviews)
INSERT INTO clinicalRequest (id, admissionId, requestType, requestStatus, requestedBy, requestNotes, reviewedBy, reviewedAt, reviewNotes, createdBy, updatedBy) VALUES
  (1, 2, 'discharge', 'pending', 6, 'Patient is clinically stable. Wound healing cleanly. Requesting discharge clearance.', NULL, NULL, NULL, 1, 1);

-- 3.13 Medical Equipment & Maintenance History
INSERT INTO equipment (id, equipmentName, quantity, status, minQuantityThreshold, wardId, createdBy, updatedBy) VALUES
  (1, 'Infusion Pump',              5, 'inUse',     2, 1, 1, 1),
  (2, 'Patient Monitor (Multipara)',6, 'inUse',     3, 1, 1, 1),
  (3, 'Oxygen Concentrator',        4, 'available', 1, 1, 1, 1),
  (4, 'Wheelchair (Standard)',      3, 'available', 1, 1, 1, 1),
  (5, 'Mechanical Ventilator',      4, 'inUse',     2, 2, 1, 1),
  (6, 'Crash Cart & Defibrillator', 2, 'available', 1, 2, 1, 1),
  (7, 'Syringe Driver',             6, 'inUse',     2, 2, 1, 1),
  (8, 'Infant Radiant Warmer',      3, 'available', 1, 3, 1, 1),
  (9, 'Phototherapy Unit',          2, 'available', 1, 3, 1, 1);

INSERT INTO equipmentMaintenanceLog (id, equipmentId, maintenanceDate, performedBy, notes, nextScheduledDate, createdBy, updatedBy) VALUES
  (1, 1, DATE_SUB(NOW(), INTERVAL 5 DAY), 1, 'Routine calibration and sensor check completed.', DATE_ADD(NOW(), INTERVAL 90 DAY), 1, 1);

-- 3.14 Historical Shortage Alert Log
INSERT INTO shortageAlertLog (id, wardId, equipmentId, alertType, triggeredAt, resolvedAt, createdBy, updatedBy) VALUES
  (1, 1, NULL, 'bedShortage', DATE_SUB(NOW(), INTERVAL 10 DAY), DATE_SUB(NOW(), INTERVAL 8 DAY), 1, 1);

-- =============================================================================
-- END OF HOSTED RESET & SEED SCRIPT
-- =============================================================================
