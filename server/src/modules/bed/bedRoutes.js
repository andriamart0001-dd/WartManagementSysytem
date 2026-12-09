// =============================================================================
// bedRoutes.js — Bed Management Route Definitions
// =============================================================================

const express = require('express');
const router = express.Router();
const { authenticateJWT, authorizeRoles } = require('../../middleware/authMiddleware');
const { ROLES } = require('../../constants');

const bedController = require('./bedController');

// GET /api/beds - View beds (everyone can view)
router.get('/', 
  authenticateJWT, 
  authorizeRoles(ROLES.ADMIN, ROLES.WARD_ADMIN, ROLES.ADMISSION_DOCTOR, ROLES.NURSE, ROLES.DOCTOR), 
  bedController.getBeds
);

// POST /api/beds - Add bed (Admin and WardAdmin)
router.post('/', 
  authenticateJWT, 
  authorizeRoles(ROLES.ADMIN, ROLES.WARD_ADMIN), 
  bedController.createBed
);

// POST /api/beds/bulk - Add multiple beds at once (Ward Admin only)
router.post('/bulk',
  authenticateJWT,
  authorizeRoles(ROLES.WARD_ADMIN),
  bedController.createBulkBeds
);

// PUT /api/beds/:id/status - Update bed status (Admin, WardAdmin, AdmissionDoctor, Nurse)
router.put('/:id/status', 
  authenticateJWT, 
  authorizeRoles(ROLES.ADMIN, ROLES.WARD_ADMIN, ROLES.ADMISSION_DOCTOR, ROLES.NURSE), 
  bedController.updateBedStatus
);

// PUT /api/beds/:id - Edit bed details (Admin and WardAdmin)
router.put('/:id', 
  authenticateJWT, 
  authorizeRoles(ROLES.ADMIN, ROLES.WARD_ADMIN), 
  bedController.updateBed
);

module.exports = router;
