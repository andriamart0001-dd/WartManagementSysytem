// =============================================================================
// shortageAlertController.js — HTTP Handler for Shortage Alerts
// =============================================================================

const shortageAlertService = require('./shortageAlertService');
const { ROLES } = require('../../constants');

// Roles restricted to their own assigned ward for shortage alert viewing and actions
const isWardScopedRole = (role) => role === ROLES.WARD_ADMIN || role === ROLES.NURSE;

// Retrieve shortage alerts (scoped to assigned ward for Ward Admins and Nurses)
const getAlerts = async (req, res) => {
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

    const alerts = await shortageAlertService.getAlerts(req.query.status, targetWardId);
    return res.status(200).json({
      message: 'Shortage alerts retrieved successfully',
      alerts
    });
  } catch (error) {
    console.error('Get alerts error:', error);
    return res.status(500).json({ message: 'Error retrieving alerts' });
  }
};

// Manually log a bed or equipment shortage alert (scoped to assigned ward for Ward Admins)
const logAlert = async (req, res) => {
  try {
    const requestBody = req.body || {};
    let restrictedWardId = null;

    if (req.user && isWardScopedRole(req.user.role)) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({ 
          message: 'Access denied. You do not have an assigned ward.' 
        });
      }
      if (requestBody.wardId && Number(requestBody.wardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({ 
          message: 'Access denied. You can only log alerts for your assigned ward.' 
        });
      }
      restrictedWardId = req.user.assignedWardId;
    }

    const alert = await shortageAlertService.logAlert(requestBody, req.user.id, restrictedWardId);
    return res.status(201).json({
      message: 'Alert logged successfully',
      alert
    });
  } catch (error) {
    if (error.message.includes('Access denied')) return res.status(403).json({ message: error.message });
    if (error.message === 'Ward not found' || error.message === 'Equipment not found') {
      return res.status(404).json({ message: error.message });
    }
    if (
      error.message.includes('required') ||
      error.message.includes('already exists') ||
      error.message.includes('does not belong')
    ) {
      return res.status(400).json({ message: error.message });
    }
    console.error('Log alert error:', error);
    return res.status(500).json({ message: 'Error logging alert' });
  }
};

// Mark an active shortage alert as resolved (using effectiveWardId across ward or equipment alerts)
const resolveAlert = async (req, res) => {
  try {
    if (req.user && isWardScopedRole(req.user.role)) {
      if (!req.user.assignedWardId) {
        return res.status(403).json({ 
          message: 'Access denied. You do not have an assigned ward.' 
        });
      }
      const existingAlert = await shortageAlertService.getAlertById(req.params.id);
      if (!existingAlert) {
        return res.status(404).json({ message: 'Alert not found' });
      }
      const alertWardId = existingAlert.effectiveWardId || existingAlert.wardId;
      if (!alertWardId || Number(alertWardId) !== Number(req.user.assignedWardId)) {
        return res.status(403).json({ 
          message: 'Access denied. You can only resolve alerts in your assigned ward.' 
        });
      }
    }

    const alert = await shortageAlertService.resolveAlert(req.params.id, req.user.id);
    return res.status(200).json({
      message: 'Alert resolved successfully',
      alert
    });
  } catch (error) {
    if (error.message === 'Alert not found') return res.status(404).json({ message: error.message });
    if (error.message === 'Alert is already resolved') return res.status(400).json({ message: error.message });
    console.error('Resolve alert error:', error);
    return res.status(500).json({ message: 'Error resolving alert' });
  }
};

module.exports = {
  getAlerts,
  logAlert,
  resolveAlert
};
