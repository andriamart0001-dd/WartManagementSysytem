// =============================================================================
// patientService.js — Business Logic for Patient Identity & Records
// =============================================================================
// This service implements all business validation for patient registrations:
//   - Age calculation from date of birth (Under 16 = Minor)
//   - If minor: guardianName and guardianNIC are mandatory; patientNIC optional
//   - If adult (>= 16): patientNIC is mandatory and must be unique
//   - Querying patient admission histories and active admission status
// =============================================================================

const patientModel = require('./patientModel');
const { GENDER, BLOOD_GROUPS } = require('../../constants');

// Helper function: Calculate age in full years from date of birth
const calculateAge = (dateOfBirthString) => {
  const birthDate = new Date(dateOfBirthString);
  const today = new Date();

  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDifference = today.getMonth() - birthDate.getMonth();

  // If birth month hasn't occurred yet this year, or birth day hasn't occurred in this month
  if (monthDifference < 0 || (monthDifference === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }

  return age;
};

// Retrieve all patients, optionally filtered by name or NIC
const getAllPatients = async (searchTerm) => {
  return await patientModel.findAllPatients(searchTerm);
};

// Retrieve a single patient by their ID
const getPatientById = async (id) => {
  const patient = await patientModel.findPatientById(id);
  if (!patient) {
    throw new Error('Patient record not found');
  }
  return patient;
};

// Retrieve a patient by their own NIC or guardian NIC number
const getPatientByNIC = async (nic) => {
  if (!nic || typeof nic !== 'string' || !nic.trim()) {
    throw new Error('NIC number is required');
  }

  // Match either patientNIC or guardianNIC so minors can also be looked up
  const patient = await patientModel.findPatientByAnyNIC(nic.trim());
  if (!patient) {
    throw new Error('No patient found with this NIC');
  }
  return patient;
};

// Retrieve complete admission history for a specific patient
const getPatientHistory = async (id) => {
  const patient = await patientModel.findPatientById(id);
  if (!patient) {
    throw new Error('Patient record not found');
  }

  const history = await patientModel.findAdmissionHistoryByPatientId(id);
  const activeAdmission = await patientModel.findActiveAdmissionByPatientId(id);

  return {
    patient,
    activeAdmission,
    admissions: history
  };
};

// Register a new patient in the hospital directory
// Helper function: Validate and normalize incoming patient form fields for create and update
const validateAndNormalizePatientData = (patientData, defaultBloodGroup = 'Unknown') => {
  if (!patientData || typeof patientData !== 'object') {
    throw new Error('Patient data is required');
  }

  const {
    fullName,
    dateOfBirth,
    gender,
    patientNIC,
    guardianName,
    guardianNIC,
    contactNumber,
    address,
    bloodGroup
  } = patientData;

  // Validate mandatory core string fields
  if (!fullName || typeof fullName !== 'string' || !fullName.trim()) {
    throw new Error('Patient full name is required');
  }

  if (!dateOfBirth || typeof dateOfBirth !== 'string' || !dateOfBirth.trim()) {
    throw new Error('Date of birth is required');
  }

  const parsedDate = new Date(dateOfBirth);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new Error('Invalid dateOfBirth format');
  }

  if (parsedDate.getTime() > Date.now() + 86400000) {
    throw new Error('Invalid dateOfBirth: date cannot be in the future');
  }

  if (!gender || typeof gender !== 'string' || !GENDER.includes(gender)) {
    throw new Error(`Invalid gender. Allowed values: ${GENDER.join(', ')}`);
  }

  // Validate optional text fields are strings when supplied
  const optionalTextFields = [
    ['patientNIC', patientNIC],
    ['guardianName', guardianName],
    ['guardianNIC', guardianNIC],
    ['contactNumber', contactNumber],
    ['address', address]
  ];
  for (let i = 0; i < optionalTextFields.length; i++) {
    const [fieldName, fieldValue] = optionalTextFields[i];
    if (fieldValue !== undefined && fieldValue !== null && typeof fieldValue !== 'string') {
      throw new Error(`Invalid ${fieldName}: expected text`);
    }
  }

  // Validate blood group against the confirmed enum list if provided
  let normalizedBloodGroup = defaultBloodGroup;
  if (bloodGroup !== undefined && bloodGroup !== null && bloodGroup !== '') {
    if (typeof bloodGroup !== 'string' || !BLOOD_GROUPS.includes(bloodGroup)) {
      throw new Error(`Invalid bloodGroup. Allowed values: ${BLOOD_GROUPS.join(', ')}`);
    }
    normalizedBloodGroup = bloodGroup;
  }

  // Determine whether the patient is a minor (under 16 years old)
  const age = calculateAge(dateOfBirth);
  const isMinor = age < 16;

  const cleanNIC = patientNIC && patientNIC.trim() ? patientNIC.trim() : null;
  const cleanGuardianName = guardianName && guardianName.trim() ? guardianName.trim() : null;
  const cleanGuardianNIC = guardianNIC && guardianNIC.trim() ? guardianNIC.trim() : null;

  if (isMinor) {
    // For children under 16: guardian details are compulsory
    if (!cleanGuardianName || !cleanGuardianNIC) {
      throw new Error('Guardian Name and Guardian NIC are required for patients under 16 years of age');
    }
  } else {
    // For adults: patient's own NIC is compulsory
    if (!cleanNIC) {
      throw new Error('Patient NIC is required for patients 16 years of age or older');
    }
  }

  return {
    fullName: fullName.trim(),
    dateOfBirth: dateOfBirth.trim().slice(0, 10),
    gender,
    patientNIC: cleanNIC,
    isMinor,
    guardianName: cleanGuardianName,
    guardianNIC: cleanGuardianNIC,
    contactNumber: contactNumber && contactNumber.trim() ? contactNumber.trim() : null,
    address: address && address.trim() ? address.trim() : null,
    bloodGroup: normalizedBloodGroup
  };
};

// Register a new patient with validation
const registerPatient = async (patientData, userId) => {
  // Step 1: Validate and normalize all patient fields
  const normalizedData = validateAndNormalizePatientData(patientData, 'Unknown');

  // Step 2: Check NIC uniqueness whenever patientNIC is provided (adults or minors)
  if (normalizedData.patientNIC) {
    const existingPatient = await patientModel.findPatientByNIC(normalizedData.patientNIC);
    if (existingPatient) {
      const error = new Error(
        `A patient is already registered with NIC '${normalizedData.patientNIC}' (${existingPatient.fullName})`
      );
      error.existingPatient = existingPatient;
      throw error;
    }
  }

  // Step 3: Insert the new patient into the database
  const newPatientId = await patientModel.createPatient(normalizedData, userId);
  return await patientModel.findPatientById(newPatientId);
};

// Update an existing patient's profile
const updatePatient = async (id, patientData, userId) => {
  const existingPatient = await patientModel.findPatientById(id);
  if (!existingPatient) {
    throw new Error('Patient record not found');
  }

  const normalizedData = validateAndNormalizePatientData(
    patientData,
    existingPatient.bloodGroup || 'Unknown'
  );

  // If patientNIC changed (or was added), ensure it does not belong to another patient
  if (normalizedData.patientNIC && normalizedData.patientNIC !== existingPatient.patientNIC) {
    const duplicate = await patientModel.findPatientByNIC(normalizedData.patientNIC);
    if (duplicate && duplicate.id !== parseInt(id, 10)) {
      throw new Error(`A patient is already registered with NIC '${normalizedData.patientNIC}'`);
    }
  }

  await patientModel.updatePatient(id, normalizedData, userId);
  return await patientModel.findPatientById(id);
};

module.exports = {
  calculateAge,
  getAllPatients,
  getPatientById,
  getPatientByNIC,
  getPatientHistory,
  registerPatient,
  updatePatient
};
