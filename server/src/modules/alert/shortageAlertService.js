// =============================================================================
// shortageAlertService.js — Business Logic for Shortage Alerts
// =============================================================================

const shortageAlertModel = require('./shortageAlertModel');
const dashboardModel = require('../dashboard/dashboardModel');
const { ALERT_TYPES } = require('../../constants');

// Retrieve alerts, optionally scoped to a specific ward
const getAlerts = async (status, wardId = null) => {
  return await shortageAlertModel.findAlertsByStatus(status, wardId);
};

const logAlert = async (alertData, userId = null, restrictedWardId = null) => {
  const { wardId, equipmentId, alertType } = alertData || {};

  if (!alertType || !Object.values(ALERT_TYPES).includes(alertType)) {
    throw new Error('Valid alertType is required');
  }

  if (alertType === ALERT_TYPES.BED_SHORTAGE && !wardId) {
    throw new Error('wardId is required for bed shortage alerts');
  }

  if (alertType === ALERT_TYPES.EQUIPMENT_SHORTAGE && !equipmentId) {
    throw new Error('equipmentId is required for equipment shortage alerts');
  }

  // Verify referenced ward and equipment exist before inserting
  if (wardId) {
    const ward = await shortageAlertModel.findWardById(wardId);
    if (!ward) {
      throw new Error('Ward not found');
    }
  }

  let resolvedWardId = wardId || null;
  if (equipmentId) {
    const equipment = await shortageAlertModel.findEquipmentById(equipmentId);
    if (!equipment) {
      throw new Error('Equipment not found');
    }
    if (wardId && Number(equipment.wardId) !== Number(wardId)) {
      throw new Error('Equipment does not belong to the specified ward');
    }
    resolvedWardId = equipment.wardId;
  }

  if (restrictedWardId && Number(resolvedWardId) !== Number(restrictedWardId)) {
    throw new Error('Access denied. You can only log alerts for your assigned ward.');
  }

  const existingAlerts = await shortageAlertModel.findActiveAlert(alertType, resolvedWardId, equipmentId);
  if (existingAlerts.length > 0) {
    throw new Error('An active alert already exists for this resource');
  }

  const triggeredAt = new Date();
  const insertValues = [
    resolvedWardId, 
    equipmentId || null, 
    alertType, 
    triggeredAt, 
    userId || null, 
    userId || null
  ];

  const newId = await shortageAlertModel.insertAlert(insertValues);
  return await shortageAlertModel.findAlertById(newId);
};

const resolveAlert = async (id, userId = null) => {
  const existingAlert = await shortageAlertModel.findAlertById(id);
  
  if (!existingAlert) {
    throw new Error('Alert not found');
  }

  if (existingAlert.resolvedAt) {
    throw new Error('Alert is already resolved');
  }

  const resolvedAt = new Date();
  const affectedRows = await shortageAlertModel.updateAlertResolved(id, resolvedAt, userId || null);
  if (affectedRows === 0) {
    throw new Error('Alert is already resolved');
  }
  
  return await shortageAlertModel.findAlertById(id);
};

// Track an in-flight shortage sync promise so concurrent requests share one sync pass safely
let ongoingSyncPromise = null;

const syncShortages = async (userId = null) => {
  if (ongoingSyncPromise) {
    return await ongoingSyncPromise;
  }

  ongoingSyncPromise = (async () => {
    // Get current state
    const currentWardShortages = await dashboardModel.getWardShortages();
    const currentEqShortages = await dashboardModel.getEquipmentShortages();
    
    // Get active alerts
    const activeAlerts = await shortageAlertModel.findAlertsByStatus('active');

    // Resolve alerts that are no longer below threshold
    for (const alert of activeAlerts) {
      try {
        if (alert.alertType === ALERT_TYPES.BED_SHORTAGE) {
          const stillShort = currentWardShortages.find(w => w.id === alert.wardId);
          if (!stillShort) await resolveAlert(alert.id, userId);
        } else if (alert.alertType === ALERT_TYPES.EQUIPMENT_SHORTAGE) {
          const stillShort = currentEqShortages.find(e => e.id === alert.equipmentId);
          if (!stillShort) await resolveAlert(alert.id, userId);
        }
      } catch (resolveErr) {
        if (!resolveErr.message.includes('already resolved')) throw resolveErr;
      }
    }

    // Create new alerts for active shortages
    for (const ward of currentWardShortages) {
      const hasAlert = activeAlerts.find(a => a.alertType === ALERT_TYPES.BED_SHORTAGE && a.wardId === ward.id);
      if (!hasAlert) {
        try {
          await logAlert({ wardId: ward.id, alertType: ALERT_TYPES.BED_SHORTAGE }, userId);
        } catch (logErr) {
          if (!logErr.message.includes('already exists')) throw logErr;
        }
      }
    }

    for (const eq of currentEqShortages) {
      const hasAlert = activeAlerts.find(a => a.alertType === ALERT_TYPES.EQUIPMENT_SHORTAGE && a.equipmentId === eq.id);
      if (!hasAlert) {
        try {
          await logAlert({ equipmentId: eq.id, alertType: ALERT_TYPES.EQUIPMENT_SHORTAGE }, userId);
        } catch (logErr) {
          if (!logErr.message.includes('already exists')) throw logErr;
        }
      }
    }
  })();

  try {
    await ongoingSyncPromise;
  } finally {
    ongoingSyncPromise = null;
  }
};

// Get a single alert by ID
const getAlertById = async (id) => {
  return await shortageAlertModel.findAlertById(id);
};

module.exports = {
  getAlerts,
  getAlertById,
  logAlert,
  resolveAlert,
  syncShortages
};
