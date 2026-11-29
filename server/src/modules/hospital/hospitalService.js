// =============================================================================
// hospitalService.js — Business Logic for Hospitals
// =============================================================================

const hospitalModel = require('./hospitalModel');

const getAllHospitals = async () => {
  return await hospitalModel.findAllHospitals();
};

// Helper function: Validate hospital payload fields for create and update
const normalizeHospitalInput = (hospitalData) => {
  if (!hospitalData || typeof hospitalData !== 'object') {
    throw new Error('Hospital name is required');
  }

  const { hospitalName, address, contactNumber } = hospitalData;

  if (!hospitalName || typeof hospitalName !== 'string' || !hospitalName.trim()) {
    throw new Error('Hospital name is required');
  }

  const cleanHospitalName = hospitalName.trim();
  if (cleanHospitalName.length > 200) {
    throw new Error('Invalid hospital name: cannot exceed 200 characters');
  }

  if (address !== undefined && address !== null && typeof address !== 'string') {
    throw new Error('Invalid address format');
  }

  if (contactNumber !== undefined && contactNumber !== null && typeof contactNumber !== 'string') {
    throw new Error('Invalid contactNumber format');
  }

  return {
    hospitalName: cleanHospitalName,
    address: address && address.trim() ? address.trim() : null,
    contactNumber: contactNumber && contactNumber.trim() ? contactNumber.trim() : null
  };
};

// Create a new external hospital reference entry
const createHospital = async (hospitalData, userId) => {
  const { hospitalName, address, contactNumber } = normalizeHospitalInput(hospitalData);

  const insertValues = [hospitalName, address, contactNumber, userId, userId];
  const newId = await hospitalModel.insertHospital(insertValues);

  return await hospitalModel.findHospitalById(newId);
};

// Update an existing external hospital reference entry
const updateHospital = async (id, hospitalData, userId) => {
  const { hospitalName, address, contactNumber } = normalizeHospitalInput(hospitalData);

  const updateSql = `
    UPDATE hospital 
    SET hospitalName = ?, address = ?, contactNumber = ?, updatedBy = ?
    WHERE id = ?
  `;

  const affected = await hospitalModel.updateHospitalById(updateSql, [hospitalName, address, contactNumber, userId, id]);

  if (affected === 0) {
    throw new Error('Hospital not found');
  }

  return await hospitalModel.findHospitalById(id);
};

const deleteHospital = async (id) => {
  const transfers = await hospitalModel.findTransfersByHospitalId(id);
  if (transfers.length > 0) {
    throw new Error('Cannot delete hospital because there are transfer records associated with it.');
  }

  const affected = await hospitalModel.deleteHospitalById(id);
  if (affected === 0) {
    throw new Error('Hospital not found');
  }
};

module.exports = {
  getAllHospitals,
  createHospital,
  updateHospital,
  deleteHospital
};
