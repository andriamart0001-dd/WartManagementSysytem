// =============================================================================
// admissionService.js — Business Logic for Admissions
// =============================================================================
// This service coordinates patient hospital admissions:
//   - Verifies the patient exists in the master `patient` table
//   - Prevents duplicate active admissions for the same patient
//   - Creates the admission row and marks the bed occupied
//   - Generates and embeds the patient QR code Data URL
// =============================================================================

const admissionModel = require('./admissionModel');
const patientModel = require('../patient/patientModel');
const shortageAlertService = require('../alert/shortageAlertService');
const qrcode = require('qrcode');
const { ADMISSION_STATUS } = require('../../constants');

// Retrieve all currently admitted patients (optionally scoped to one ward)
const getActiveAdmissions = async (wardId = null) => {
  return await admissionModel.findAllAdmissionsByStatus(ADMISSION_STATUS.ADMITTED, wardId);
};

// Retrieve a specific admission by ID
const getAdmissionById = async (id) => {
  const admission = await admissionModel.findAdmissionById(id);
  if (!admission) {
    throw new Error('Admission record not found');
  }
  return admission;
};

// Create a new patient admission
const createAdmission = async (admissionData, userId) => {
  const {
    patientId,
    wardId,
    bedId,
    admissionNotes,
    emergencyContactName,
    emergencyContactNumber
  } = admissionData;

  // Step 1: Validate mandatory fields
  if (!patientId || !wardId) {
    throw new Error('patientId and wardId are required');
  }

  // Step 2: Verify that the patient exists in the master directory
  const patient = await patientModel.findPatientById(patientId);
  if (!patient) {
    throw new Error('Patient record not found. Please register the patient first.');
  }

  // Step 3: Ensure patient is not already admitted in any ward
  const activeStay = await patientModel.findActiveAdmissionByPatientId(patientId);
  if (activeStay) {
    throw new Error(
      `Patient '${patient.fullName}' is currently already admitted in ${activeStay.wardName || 'a ward'} (Bed: ${activeStay.bedNumber || 'Unassigned'}). Please discharge or transfer first.`
    );
  }

  const admissionDate = new Date();

  const fullData = {
    patientId,
    wardId,
    bedId: bedId || null,
    admissionNotes: admissionNotes || null,
    emergencyContactName: emergencyContactName || null,
    emergencyContactNumber: emergencyContactNumber || null,
    admissionDate,
    status: ADMISSION_STATUS.ADMITTED
  };

  // Step 4: Perform admission transaction
  const admissionId = await admissionModel.transactionCreateAdmission(fullData, userId);

  // Step 5: Generate QR Code for the admission (non-fatal if QR post-update fails)
  try {
    const qrPayload = JSON.stringify({
      admissionId: admissionId,
      patientId: patient.id,
      patientName: patient.fullName,
      patientNIC: patient.patientNIC || patient.guardianNIC || 'Minor',
      wardId: wardId,
      admissionDate: admissionDate.toISOString()
    });

    const qrCodeDataUrl = await qrcode.toDataURL(qrPayload);
    await admissionModel.updateAdmissionQR(admissionId, qrCodeDataUrl, userId);
  } catch (qrError) {
    console.error('QR code generation warning:', qrError);
  }

  // Step 6: Sync shortage alert logs safely after bed allocation
  try {
    await shortageAlertService.syncShortages(userId);
  } catch (syncError) {
    console.error('Shortage sync warning after admission:', syncError);
  }

  // Step 7: Return full admission details
  return await admissionModel.findAdmissionById(admissionId);
};

// Discharge a patient from the hospital
const dischargePatient = async (id, dischargeNotes, userId) => {
  await admissionModel.transactionDischargePatient(id, dischargeNotes, userId);

  // Sync shortage alerts safely after bed release
  try {
    await shortageAlertService.syncShortages(userId);
  } catch (syncError) {
    console.error('Shortage sync warning after discharge:', syncError);
  }

  return await admissionModel.findAdmissionById(id);
};

// Retrieve historical admissions with optional search and status filters
const getAllAdmissionsHistory = async (status, search) => {
  return await admissionModel.searchAdmissions(status, search);
};

module.exports = {
  getActiveAdmissions,
  getAdmissionById,
  createAdmission,
  dischargePatient,
  getAllAdmissionsHistory
};
