// =============================================================================
// transferController.js — HTTP Handler for Transfers
// =============================================================================

const transferService = require('./transferService');
const { ROLES } = require('../../constants');

// Roles scoped to patients in their own assigned ward for outgoing transfers and logs
const isWardScopedRole = (role) => role === ROLES.WARD_ADMIN || role === ROLES.NURSE;

// Process an internal ward-to-ward or bed-to-bed transfer
const internalTransfer = async (req, res) => {
  try {
    const requestBody = req.body || {};

    if (req.user && isWardScopedRole(req.user.role) && requestBody.admissionId) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({
          message: 'Access denied. You do not have an assigned ward.'
        });
      }
      const admission = await transferService.getAdmissionWardById(requestBody.admissionId);
      if (Number(admission.wardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({
          message: 'Access denied. You can only initiate internal transfers for patients in your assigned ward.'
        });
      }
    }

    await transferService.processInternalTransfer(requestBody, req.user.id);
    return res.status(200).json({ message: 'Internal transfer completed successfully' });
  } catch (error) {
    if (error.message === 'Admission record not found' || error.message === 'Target ward not found') {
      return res.status(404).json({ message: error.message });
    }
    if (
      error.message.includes('required') ||
      error.message.includes('not available') ||
      error.message.includes('belong') ||
      error.message.includes('Can only transfer') ||
      error.message.includes('inactive')
    ) {
      return res.status(400).json({ message: error.message });
    }
    console.error('Internal transfer error:', error);
    return res.status(500).json({ message: 'Error processing internal transfer' });
  }
};

// Process an outgoing external hospital transfer
const externalTransfer = async (req, res) => {
  try {
    const requestBody = req.body || {};

    if (req.user && isWardScopedRole(req.user.role) && requestBody.admissionId) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({
          message: 'Access denied. You do not have an assigned ward.'
        });
      }
      const admission = await transferService.getAdmissionWardById(requestBody.admissionId);
      if (Number(admission.wardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({
          message: 'Access denied. You can only initiate external transfers for patients in your assigned ward.'
        });
      }
    }

    await transferService.processExternalTransfer(requestBody, req.user.id);
    return res.status(200).json({ message: 'External transfer completed successfully' });
  } catch (error) {
    if (error.message === 'Admission record not found' || error.message === 'External hospital not found') {
      return res.status(404).json({ message: error.message });
    }
    if (error.message.includes('required') || error.message.includes('cannot be transferred')) {
      return res.status(400).json({ message: error.message });
    }
    console.error('External transfer error:', error);
    return res.status(500).json({ message: 'Error processing external transfer' });
  }
};

// Return an externally transferred patient back into a hospital ward and bed
const returnExternalTransfer = async (req, res) => {
  try {
    const requestBody = req.body || {};

    if (req.user && req.user.role === ROLES.WARD_ADMIN) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({
          message: 'Access denied. You do not have an assigned ward.'
        });
      }
      if (requestBody.toWardId && Number(requestBody.toWardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({
          message: 'Access denied. Ward Admins can only return patients to their assigned ward.'
        });
      }
    } else if (req.user && req.user.role === ROLES.NURSE) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({
          message: 'Access denied. You do not have an assigned ward.'
        });
      }
      const transfer = await transferService.getExternalTransferWithWard(req.params.id);
      const isFromAssignedWard = Number(transfer.wardId) === Number(req.user.assignedWardId);
      const isToAssignedWard = requestBody.toWardId && Number(requestBody.toWardId) === Number(req.user.assignedWardId);
      if (!isFromAssignedWard && !isToAssignedWard) {
        return res.status(403).json({
          message: 'Access denied. You can only return patients linked to or arriving in your assigned ward.'
        });
      }
    }

    await transferService.returnExternalTransfer(req.params.id, requestBody, req.user.id);
    return res.status(200).json({ message: 'Patient returned successfully' });
  } catch (error) {
    if (
      error.message === 'Transfer record not found' ||
      error.message === 'Admission record not found' ||
      error.message === 'Target ward not found'
    ) {
      return res.status(404).json({ message: error.message });
    }
    if (
      error.message.includes('required') ||
      error.message.includes('already returned') ||
      error.message.includes('not available') ||
      error.message.includes('belong') ||
      error.message.includes('Cannot return') ||
      error.message.includes('inactive')
    ) {
      return res.status(400).json({ message: error.message });
    }
    console.error('Return transfer error:', error);
    return res.status(500).json({ message: 'Error returning patient from external transfer' });
  }
};

const getHospitals = async (req, res) => {
  try {
    const hospitals = await transferService.getAllHospitals();
    return res.status(200).json({
      message: 'Hospitals retrieved successfully',
      hospitals
    });
  } catch (error) {
    console.error('Get hospitals error:', error);
    return res.status(500).json({ message: 'Error retrieving hospitals' });
  }
};

const getInternalTransferHistory = async (req, res) => {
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

    const transfers = await transferService.getInternalTransferHistory(req.query.admissionId, targetWardId);
    return res.status(200).json({
      message: 'Internal transfer history retrieved successfully',
      count: transfers.length,
      transfers
    });
  } catch (error) {
    console.error('Get internal transfer history error:', error);
    return res.status(500).json({ message: 'Error retrieving internal transfer history' });
  }
};

const getExternalTransferHistory = async (req, res) => {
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

    const transfers = await transferService.getExternalTransferHistory(
      req.query.admissionId,
      req.query.pending,
      targetWardId
    );
    return res.status(200).json({
      message: 'External transfer history retrieved successfully',
      count: transfers.length,
      transfers
    });
  } catch (error) {
    console.error('Get external transfer history error:', error);
    return res.status(500).json({ message: 'Error retrieving external transfer history' });
  }
};

// This controller function gets all internal ward transfers for a single patient
const getPatientInternalTransfers = async (req, res) => {
  try {
    const patientId = req.params.patientId;
    const transfers = await transferService.getInternalTransfersByPatientId(patientId);

    return res.status(200).json({
      message: 'Patient internal transfers retrieved successfully',
      count: transfers.length,
      transfers
    });
  } catch (error) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    console.error('Error fetching patient internal transfers:', error);
    return res.status(500).json({ message: 'Error retrieving patient internal transfers' });
  }
};

// This controller function gets all external hospital transfers for a single patient
const getPatientExternalTransfers = async (req, res) => {
  try {
    const patientId = req.params.patientId;
    const transfers = await transferService.getExternalTransfersByPatientId(patientId);

    return res.status(200).json({
      message: 'Patient external transfers retrieved successfully',
      count: transfers.length,
      transfers
    });
  } catch (error) {
    if (error.message.includes('not found')) {
      return res.status(404).json({ message: error.message });
    }
    console.error('Error fetching patient external transfers:', error);
    return res.status(500).json({ message: 'Error retrieving patient external transfers' });
  }
};

module.exports = {
  internalTransfer,
  externalTransfer,
  returnExternalTransfer,
  getHospitals,
  getInternalTransferHistory,
  getExternalTransferHistory,
  getPatientInternalTransfers,
  getPatientExternalTransfers
};
