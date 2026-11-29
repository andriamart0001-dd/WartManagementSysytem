// =============================================================================
// admissionController.js — HTTP Handler for Admissions
// =============================================================================

const admissionService = require('./admissionService');
const { ROLES } = require('../../constants');

const isWardScopedRole = (role) => role === ROLES.WARD_ADMIN || role === ROLES.NURSE;

// Retrieve all active admissions (scoped to assigned ward for Ward Admins and Nurses)
const getAdmissions = async (req, res) => {
  try {
    let targetWardId = null;

    if (req.user && isWardScopedRole(req.user.role)) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({
          message: 'Access denied. You do not have an assigned ward.'
        });
      }
      targetWardId = req.user.assignedWardId;
    }

    const admissions = await admissionService.getActiveAdmissions(targetWardId);
    return res.status(200).json({
      message: 'Active admissions retrieved successfully',
      count: admissions.length,
      admissions
    });
  } catch (error) {
    console.error('Get admissions error:', error);
    return res.status(500).json({ message: 'Error retrieving admissions' });
  }
};

// Retrieve single admission by ID (scoped to assigned ward for Ward Admins and Nurses)
const getAdmissionById = async (req, res) => {
  try {
    const admission = await admissionService.getAdmissionById(req.params.id);

    if (req.user && isWardScopedRole(req.user.role)) {
      if (!req.user.assignedWardId || Number(admission.wardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({
          message: 'Access denied. You can only view admissions in your assigned ward.'
        });
      }
    }

    return res.status(200).json({
      message: 'Admission record retrieved successfully',
      admission
    });
  } catch (error) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    console.error('Get admission by id error:', error);
    return res.status(500).json({ message: 'Error retrieving admission record' });
  }
};

// Admit a patient to a ward and bed
const createAdmission = async (req, res) => {
  try {
    const requestBody = req.body || {};

    // Ward Admins can only admit patients to their own assigned ward
    if (req.user && req.user.role === ROLES.WARD_ADMIN) {
      if (!req.user.assignedWardId || Number(requestBody.wardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({ 
          message: 'Access denied. You can only admit patients to your assigned ward.' 
        });
      }
    }

    const admission = await admissionService.createAdmission(requestBody, req.user.id);
    return res.status(201).json({
      message: 'Patient admitted successfully',
      admission
    });
  } catch (error) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (
      error.message.includes('required') || 
      error.message.includes('already admitted') ||
      error.message.includes('not available') ||
      error.message.includes('does not belong') ||
      error.message.includes('inactive ward')
    ) {
      return res.status(400).json({ message: error.message });
    }
    console.error('Create admission error:', error);
    return res.status(500).json({ message: 'Error admitting patient' });
  }
};

// Discharge a patient
const dischargePatient = async (req, res) => {
  try {
    const requestBody = req.body || {};

    // Ward Admins can only discharge patients from their own assigned ward
    if (req.user && req.user.role === ROLES.WARD_ADMIN) {
      const existingAdmission = await admissionService.getAdmissionById(req.params.id);
      if (!existingAdmission) {
        return res.status(404).json({ message: 'Admission record not found' });
      }
      if (!req.user.assignedWardId || Number(existingAdmission.wardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({ 
          message: 'Access denied. You can only discharge patients from your assigned ward.' 
        });
      }
    }

    const admission = await admissionService.dischargePatient(req.params.id, requestBody.dischargeNotes, req.user.id);
    return res.status(200).json({
      message: 'Patient discharged successfully',
      admission
    });
  } catch (error) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('already discharged') || error.message.includes('Cannot discharge')) {
      return res.status(400).json({ message: error.message });
    }
    
    console.error('Discharge patient error:', error);
    return res.status(500).json({ message: 'Error discharging patient' });
  }
};

// Get admissions history with optional search
const getAllAdmissions = async (req, res) => {
  try {
    const { status, search } = req.query;
    const admissions = await admissionService.getAllAdmissionsHistory(status, search);
    return res.status(200).json({
      message: 'Admission history retrieved successfully',
      count: admissions.length,
      admissions
    });
  } catch (error) {
    console.error('Get all admissions error:', error);
    return res.status(500).json({ message: 'Error retrieving admission history' });
  }
};

module.exports = {
  getAdmissions,
  getAdmissionById,
  createAdmission,
  dischargePatient,
  getAllAdmissions
};
