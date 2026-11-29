// =============================================================================
// bugFixes.test.js — Integration Tests for Bug Fixes, RBAC & Data Integrity
// =============================================================================
// Purpose:
//   Verifies critical security boundaries, state-machine integrity, transactional
//   atomicity, input validation, and no-bed transfer behavior against the Express
//   app and seeded MySQL database.
// =============================================================================

const request = require('supertest');
const app = require('../src/index');
const db = require('../src/config/db');
const { ROLES, ADMISSION_STATUS, BED_STATUS, ALERT_TYPES } = require('../src/constants');

// Seeded demo account credentials from resetDatabase.js
const DEMO_USERS = {
  ADMIN: { email: 'admin@hospital.com', password: 'Admin@1234' },
  WARD_ADMIN: { email: 'wardadmin@hospital.com', password: 'WardAdmin@1234' },
  ADMISSION_DOCTOR: { email: 'admissiondoctor@hospital.com', password: 'Doctor@1234' },
  NURSE_ICU: { email: 'nurse@hospital.com', password: 'Nurse@1234' },
  DOCTOR: { email: 'doctor@hospital.com', password: 'Doctor@1234' }
};

// Track IDs created during test execution so afterAll cleans them out
const createdCleanup = {
  userIds: [],
  wardIds: [],
  bedIds: [],
  patientIds: [],
  admissionIds: [],
  transferIds: [],
  externalTransferIds: [],
  requestIds: [],
  equipmentIds: []
};

// Helper: Authenticate a user account and return their JWT token and profile
const loginAs = async (credentials) => {
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send(credentials);

  if (loginRes.statusCode !== 200) {
    throw new Error(`Login failed for ${credentials.email}: ${loginRes.statusCode} ${JSON.stringify(loginRes.body)}`);
  }

  return loginRes.body;
};

describe('Backend Bug Fixes, RBAC & State Machine Verification', () => {
  let adminAuth;
  let wardAdminAuth;
  let admissionDoctorAuth;
  let icuNurseAuth;
  let doctorAuth;

  beforeAll(async () => {
    adminAuth = await loginAs(DEMO_USERS.ADMIN);
    wardAdminAuth = await loginAs(DEMO_USERS.WARD_ADMIN);
    admissionDoctorAuth = await loginAs(DEMO_USERS.ADMISSION_DOCTOR);
    icuNurseAuth = await loginAs(DEMO_USERS.NURSE_ICU);
    doctorAuth = await loginAs(DEMO_USERS.DOCTOR);
  });

  afterAll(async () => {
    // Remove temporary records in reverse foreign-key dependency order
    try {
      if (createdCleanup.requestIds.length > 0) {
        await db.query('DELETE FROM clinicalRequest WHERE id IN (?)', [createdCleanup.requestIds]);
      }
      if (createdCleanup.externalTransferIds.length > 0) {
        await db.query('DELETE FROM hospitalTransfer WHERE id IN (?)', [createdCleanup.externalTransferIds]);
      }
      if (createdCleanup.transferIds.length > 0) {
        await db.query('DELETE FROM wardTransfer WHERE id IN (?)', [createdCleanup.transferIds]);
      }
      if (createdCleanup.admissionIds.length > 0) {
        await db.query('DELETE FROM patientVitals WHERE admissionId IN (?)', [createdCleanup.admissionIds]);
        await db.query('DELETE FROM hospitalTransfer WHERE admissionId IN (?)', [createdCleanup.admissionIds]);
        await db.query('DELETE FROM wardTransfer WHERE admissionId IN (?)', [createdCleanup.admissionIds]);
        await db.query('DELETE FROM clinicalRequest WHERE admissionId IN (?)', [createdCleanup.admissionIds]);
        await db.query('DELETE FROM patientAdmission WHERE id IN (?)', [createdCleanup.admissionIds]);
      }
      if (createdCleanup.patientIds.length > 0) {
        await db.query('DELETE FROM patient WHERE id IN (?)', [createdCleanup.patientIds]);
      }
      if (createdCleanup.equipmentIds.length > 0) {
        await db.query('DELETE FROM equipmentMaintenanceLog WHERE equipmentId IN (?)', [createdCleanup.equipmentIds]);
        await db.query('DELETE FROM shortageAlertLog WHERE equipmentId IN (?)', [createdCleanup.equipmentIds]);
        await db.query('DELETE FROM equipment WHERE id IN (?)', [createdCleanup.equipmentIds]);
      }
      if (createdCleanup.bedIds.length > 0) {
        await db.query('DELETE FROM bed WHERE id IN (?)', [createdCleanup.bedIds]);
      }
      if (createdCleanup.wardIds.length > 0) {
        await db.query('DELETE FROM shortageAlertLog WHERE wardId IN (?)', [createdCleanup.wardIds]);
        await db.query('DELETE FROM ward WHERE id IN (?)', [createdCleanup.wardIds]);
      }
      if (createdCleanup.userIds.length > 0) {
        await db.query('DELETE FROM user_ward_assignments WHERE userId IN (?)', [createdCleanup.userIds]);
        await db.query('DELETE FROM users WHERE id IN (?)', [createdCleanup.userIds]);
      }
    } finally {
      await db.end();
    }
  });

  // ===========================================================================
  // 1. Auth Middleware & User Account Safeguards
  // ===========================================================================
  test('immediately blocks still-valid JWT tokens once a user is deactivated', async () => {
    const uniqueEmail = `temp_nurse_${Date.now()}@hospital.com`;
    const tempPassword = 'TempUser@123';

    // Create a temporary nurse assigned to General Ward A
    const createRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminAuth.token}`)
      .send({
        fullName: 'Temporary QA Nurse',
        email: uniqueEmail,
        password: tempPassword,
        role: ROLES.NURSE,
        assignedWardId: wardAdminAuth.user.assignedWardId
      });

    expect(createRes.statusCode).toBe(201);
    const tempUserId = createRes.body.user.id;
    createdCleanup.userIds.push(tempUserId);

    // Sign in to obtain a fresh, cryptographically valid JWT
    const tempLogin = await loginAs({ email: uniqueEmail, password: tempPassword });
    expect(tempLogin.token).toBeTruthy();

    // Admin deactivates the temporary user via PATCH /api/users/:id/deactivate
    const deactivateRes = await request(app)
      .patch(`/api/users/${tempUserId}/deactivate`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    expect(deactivateRes.statusCode).toBe(200);

    // Reusing the earlier valid JWT must be rejected immediately with 403
    const blockedRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${tempLogin.token}`);

    expect(blockedRes.statusCode).toBe(403);
    expect(blockedRes.body.message.toLowerCase()).toContain('deactivated');
  });

  test('validates user creation and prevents invalid role/ward/password combinations', async () => {
    const missingWardRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminAuth.token}`)
      .send({
        fullName: 'Missing Ward Nurse',
        email: `missing_ward_${Date.now()}@hospital.com`,
        password: 'Password@123',
        role: ROLES.NURSE
      });
    expect(missingWardRes.statusCode).toBe(400);

    const nonexistentWardRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${adminAuth.token}`)
      .send({
        fullName: 'Missing Ward Admin',
        email: `bad_ward_${Date.now()}@hospital.com`,
        password: 'Password@123',
        role: ROLES.WARD_ADMIN,
        assignedWardId: 999999
      });
    expect(nonexistentWardRes.statusCode).toBe(404);

    // Clearing ward assignment on an existing Ward Admin should be rejected
    const clearWardRes = await request(app)
      .put(`/api/users/${wardAdminAuth.user.id}`)
      .set('Authorization', `Bearer ${adminAuth.token}`)
      .send({ assignedWardId: null });
    expect(clearWardRes.statusCode).toBe(400);

    // Admin cannot deactivate themselves via PUT status update
    const selfDeactivateRes = await request(app)
      .put(`/api/users/${adminAuth.user.id}`)
      .set('Authorization', `Bearer ${adminAuth.token}`)
      .send({ status: 'inactive' });
    expect(selfDeactivateRes.statusCode).toBe(400);
  });

  // ===========================================================================
  // 2. RBAC & Ward Scoping Boundaries
  // ===========================================================================
  test('blocks Admission Doctor from equipment maintenance and scopes Nurse to assigned ward', async () => {
    // Find one General Ward A equipment item and one General Ward A bed
    const eqRes = await request(app)
      .get(`/api/equipment?wardId=${wardAdminAuth.user.assignedWardId}`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    expect(eqRes.statusCode).toBe(200);
    const generalEq = eqRes.body.equipment[0];
    expect(generalEq).toBeDefined();

    // Admission Doctor must receive 403 on POST /api/equipment/:id/maintenance
    const admDocMaintRes = await request(app)
      .post(`/api/equipment/${generalEq.id}/maintenance`)
      .set('Authorization', `Bearer ${admissionDoctorAuth.token}`)
      .send({ notes: 'Should be forbidden' });
    expect(admDocMaintRes.statusCode).toBe(403);

    // ICU Nurse (assigned to ICU Ward) must receive 403 on General Ward A equipment maintenance
    const crossWardMaintRes = await request(app)
      .post(`/api/equipment/${generalEq.id}/maintenance`)
      .set('Authorization', `Bearer ${icuNurseAuth.token}`)
      .send({ notes: 'Cross-ward write attempt' });
    expect(crossWardMaintRes.statusCode).toBe(403);

    // ICU Nurse must receive 403 when changing status of a bed in General Ward A
    const bedsRes = await request(app)
      .get(`/api/beds?wardId=${wardAdminAuth.user.assignedWardId}`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    const availableGeneralBed = bedsRes.body.beds.find((bed) => bed.bedStatus === BED_STATUS.AVAILABLE);
    expect(availableGeneralBed).toBeDefined();

    const crossWardBedRes = await request(app)
      .put(`/api/beds/${availableGeneralBed.id}/status`)
      .set('Authorization', `Bearer ${icuNurseAuth.token}`)
      .send({ status: BED_STATUS.MAINTENANCE });
    expect(crossWardBedRes.statusCode).toBe(403);

    // ICU Nurse must STILL be able to view all wards and patient directory for cross-ward transfers
    const allWardsForNurse = await request(app)
      .get('/api/wards')
      .set('Authorization', `Bearer ${icuNurseAuth.token}`);
    expect(allWardsForNurse.statusCode).toBe(200);
    expect(allWardsForNurse.body.wards.length).toBeGreaterThan(1);

    const allPatientsForNurse = await request(app)
      .get('/api/patients')
      .set('Authorization', `Bearer ${icuNurseAuth.token}`);
    expect(allPatientsForNurse.statusCode).toBe(200);

    // ICU Nurse must only receive ICU admissions on GET /api/admissions
    const nurseAdmissionsRes = await request(app)
      .get('/api/admissions')
      .set('Authorization', `Bearer ${icuNurseAuth.token}`);
    expect(nurseAdmissionsRes.statusCode).toBe(200);
    for (const adm of nurseAdmissionsRes.body.admissions) {
      expect(Number(adm.wardId)).toBe(Number(icuNurseAuth.user.assignedWardId));
    }

    // Ward Admin must only receive their assigned ward from GET /api/wards
    const wardAdminWardsRes = await request(app)
      .get('/api/wards')
      .set('Authorization', `Bearer ${wardAdminAuth.token}`);
    expect(wardAdminWardsRes.statusCode).toBe(200);
    expect(wardAdminWardsRes.body.wards).toHaveLength(1);
    expect(Number(wardAdminWardsRes.body.wards[0].id)).toBe(Number(wardAdminAuth.user.assignedWardId));

    // Ward Admin cannot resolve or log alerts belonging to another ward
    const crossAlertRes = await request(app)
      .post('/api/alerts')
      .set('Authorization', `Bearer ${wardAdminAuth.token}`)
      .send({ alertType: ALERT_TYPES.BED_SHORTAGE, wardId: icuNurseAuth.user.assignedWardId });
    expect(crossAlertRes.statusCode).toBe(403);
  });

  // ===========================================================================
  // 3. Ward CRUD, Bed Guards & Historical Delete Protection
  // ===========================================================================
  test('validates ward fields, deletes unused ward, and protects occupied wards/beds', async () => {
    const deptRes = await request(app)
      .get('/api/departments')
      .set('Authorization', `Bearer ${adminAuth.token}`);
    const firstDeptId = deptRes.body.departments[0].id;

    // Create a clean temporary ward using expected wardName & wardType keys
    const createWardRes = await request(app)
      .post('/api/wards')
      .set('Authorization', `Bearer ${adminAuth.token}`)
      .send({
        wardName: `QA Temp Ward ${Date.now()}`,
        wardType: 'Emergency',
        departmentId: firstDeptId,
        minBedThreshold: 2
      });
    expect(createWardRes.statusCode).toBe(201);
    const tempWardId = createWardRes.body.ward.id;
    createdCleanup.wardIds.push(tempWardId);

    // Deleting the unused temporary ward must succeed cleanly
    const deleteTempWardRes = await request(app)
      .delete(`/api/wards/${tempWardId}`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    expect(deleteTempWardRes.statusCode).toBe(200);

    // Attempting to delete General Ward A (which has beds/admissions) must return 400
    const deleteBusyWardRes = await request(app)
      .delete(`/api/wards/${wardAdminAuth.user.assignedWardId}`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    expect(deleteBusyWardRes.statusCode).toBe(400);

    // Bed state checks: cannot alter status of an occupied bed or set an available bed to occupied manually
    const generalBedsRes = await request(app)
      .get(`/api/beds?wardId=${wardAdminAuth.user.assignedWardId}`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    const occupiedBed = generalBedsRes.body.beds.find((b) => b.bedStatus === BED_STATUS.OCCUPIED);
    const availableBed = generalBedsRes.body.beds.find((b) => b.bedStatus === BED_STATUS.AVAILABLE);

    const occupiedChangeRes = await request(app)
      .put(`/api/beds/${occupiedBed.id}/status`)
      .set('Authorization', `Bearer ${adminAuth.token}`)
      .send({ status: BED_STATUS.MAINTENANCE });
    expect(occupiedChangeRes.statusCode).toBe(400);

    const manualOccupyRes = await request(app)
      .put(`/api/beds/${availableBed.id}/status`)
      .set('Authorization', `Bearer ${adminAuth.token}`)
      .send({ status: BED_STATUS.OCCUPIED });
    expect(manualOccupyRes.statusCode).toBe(400);
  });

  // ===========================================================================
  // 4. Patient Guardian NIC Lookup, Vitals (pulse=0 & discharged check), Maintenance Date
  // ===========================================================================
  test('supports guardian NIC lookup, vitals pulse=0, discharged vitals guard, and ISO maintenance date', async () => {
    // Minor lookup using Guardian NIC ('198462304999' -> Amaya Silva)
    const guardianLookupRes = await request(app)
      .get('/api/patients/nic/198462304999')
      .set('Authorization', `Bearer ${admissionDoctorAuth.token}`);
    expect(guardianLookupRes.statusCode).toBe(200);
    expect(guardianLookupRes.body.found).toBe(true);
    expect(guardianLookupRes.body.patient.fullName).toContain('Amaya');

    // Validation check: invalid blood group returns 400
    const badBloodRes = await request(app)
      .post('/api/patients')
      .set('Authorization', `Bearer ${admissionDoctorAuth.token}`)
      .send({
        fullName: 'Invalid Blood Group Patient',
        dateOfBirth: '1990-01-01',
        gender: 'male',
        patientNIC: `1990${Date.now().toString().slice(-8)}`,
        bloodGroup: 'XYZ'
      });
    expect(badBloodRes.statusCode).toBe(400);

    // Nonexistent admission vitals must return 404
    const missingVitalsRes = await request(app)
      .get('/api/admissions/999999/vitals')
      .set('Authorization', `Bearer ${doctorAuth.token}`);
    expect(missingVitalsRes.statusCode).toBe(404);

    // Create temp equipment item so we don't mutate seeded equipment status
    const createEqRes = await request(app)
      .post('/api/equipment')
      .set('Authorization', `Bearer ${adminAuth.token}`)
      .send({
        equipmentName: `QA Temp Pump ${Date.now()}`,
        quantity: 2,
        minQuantityThreshold: 1,
        wardId: icuNurseAuth.user.assignedWardId
      });
    expect(createEqRes.statusCode).toBe(201);
    const tempEqId = createEqRes.body.equipment.id;
    createdCleanup.equipmentIds.push(tempEqId);

    // ISO-8601 nextScheduledDate should insert cleanly without MySQL DATETIME error
    const maintRes = await request(app)
      .post(`/api/equipment/${tempEqId}/maintenance`)
      .set('Authorization', `Bearer ${icuNurseAuth.token}`)
      .send({
        notes: 'QA calibration check',
        nextScheduledDate: '2026-08-15T10:30:00.000Z'
      });
    expect(maintRes.statusCode).toBe(201);

    const badDateMaintRes = await request(app)
      .post(`/api/equipment/${tempEqId}/maintenance`)
      .set('Authorization', `Bearer ${icuNurseAuth.token}`)
      .send({
        notes: 'Bad date test',
        nextScheduledDate: 'not-a-valid-date'
      });
    expect(badDateMaintRes.statusCode).toBe(400);
  });

  // ===========================================================================
  // 5. Full Clinical Lifecycle: Admission -> Vitals (pulse=0) -> No-Bed Transfer
  //    -> Discharge Request -> Atomic Approval -> Guards After Discharge
  // ===========================================================================
  test('completes full lifecycle with no-bed transfer, atomic discharge request approval, and post-discharge guards', async () => {
    // Step 1: Register temporary adult patient
    const uniqueNIC = `1992${Date.now().toString().slice(-8)}`;
    const patientRes = await request(app)
      .post('/api/patients')
      .set('Authorization', `Bearer ${admissionDoctorAuth.token}`)
      .send({
        fullName: 'QA Lifecycle Patient',
        dateOfBirth: '1992-05-20',
        gender: 'female',
        patientNIC: uniqueNIC,
        bloodGroup: 'A+'
      });
    expect(patientRes.statusCode).toBe(201);
    const tempPatientId = patientRes.body.patient.id;
    createdCleanup.patientIds.push(tempPatientId);

    // Step 2: Admit patient into an available bed in ICU Ward
    const icuWardId = icuNurseAuth.user.assignedWardId;
    const generalWardId = wardAdminAuth.user.assignedWardId;

    const icuBedsRes = await request(app)
      .get(`/api/beds?wardId=${icuWardId}`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    const icuBed = icuBedsRes.body.beds.find((b) => b.bedStatus === BED_STATUS.AVAILABLE);
    expect(icuBed).toBeDefined();

    const admitRes = await request(app)
      .post('/api/admissions')
      .set('Authorization', `Bearer ${admissionDoctorAuth.token}`)
      .send({
        patientId: tempPatientId,
        wardId: icuWardId,
        bedId: icuBed.id,
        admissionNotes: 'QA admission test'
      });
    expect(admitRes.statusCode).toBe(201);
    const tempAdmissionId = admitRes.body.admission.id;
    createdCleanup.admissionIds.push(tempAdmissionId);

    // Step 3: Log vitals with pulse === 0 and confirm value 0 is preserved (not converted to null)
    const zeroPulseRes = await request(app)
      .post(`/api/admissions/${tempAdmissionId}/vitals`)
      .set('Authorization', `Bearer ${icuNurseAuth.token}`)
      .send({
        temperature: 36.8,
        bloodPressure: '110/70',
        pulse: 0
      });
    expect(zeroPulseRes.statusCode).toBe(201);

    const vitalsListRes = await request(app)
      .get(`/api/admissions/${tempAdmissionId}/vitals`)
      .set('Authorization', `Bearer ${icuNurseAuth.token}`);
    expect(vitalsListRes.statusCode).toBe(200);
    expect(vitalsListRes.body.vitals[0].pulse).toBe(0);

    // Step 4: ICU Nurse transfers patient internally to General Ward A WITHOUT selecting a bed (toBedId: null)
    const noBedTransferRes = await request(app)
      .post('/api/transfers/internal')
      .set('Authorization', `Bearer ${icuNurseAuth.token}`)
      .send({
        admissionId: tempAdmissionId,
        toWardId: generalWardId,
        toBedId: null,
        transferReason: 'Stepped down to General Ward awaiting bed assignment'
      });
    expect(noBedTransferRes.statusCode).toBe(200);

    // Confirm admission moved to General Ward A with bedId === null and old ICU bed became available
    const updatedAdmRes = await request(app)
      .get(`/api/admissions/${tempAdmissionId}`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    expect(Number(updatedAdmRes.body.admission.wardId)).toBe(Number(generalWardId));
    expect(updatedAdmRes.body.admission.bedId).toBeNull();

    const refreshedIcuBeds = await request(app)
      .get(`/api/beds?wardId=${icuWardId}`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    const freedIcuBed = refreshedIcuBeds.body.beds.find((b) => b.id === icuBed.id);
    expect(freedIcuBed.bedStatus).toBe(BED_STATUS.AVAILABLE);

    // Step 5: Assign an available bed in General Ward A via a second internal transfer (tests fromBedId: null!)
    const genBedsRes = await request(app)
      .get(`/api/beds?wardId=${generalWardId}`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    const genBed = genBedsRes.body.beds.find((b) => b.bedStatus === BED_STATUS.AVAILABLE);
    expect(genBed).toBeDefined();

    const assignBedTransferRes = await request(app)
      .post('/api/transfers/internal')
      .set('Authorization', `Bearer ${wardAdminAuth.token}`)
      .send({
        admissionId: tempAdmissionId,
        toWardId: generalWardId,
        toBedId: genBed.id,
        transferReason: 'Assigned general bed on arrival'
      });
    expect(assignBedTransferRes.statusCode).toBe(200);

    // Step 6: Doctor submits a discharge request
    const createReqRes = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${doctorAuth.token}`)
      .send({
        admissionId: tempAdmissionId,
        requestNotes: 'Ready for discharge'
      });
    expect(createReqRes.statusCode).toBe(201);
    const tempRequestId = createReqRes.body.request.id;
    createdCleanup.requestIds.push(tempRequestId);

    // Step 7: General Ward Admin approves the request atomically -> patient discharged AND genBed freed
    const approveRes = await request(app)
      .put(`/api/requests/${tempRequestId}/approve`)
      .set('Authorization', `Bearer ${wardAdminAuth.token}`)
      .send({ reviewNotes: 'Approved by QA test' });
    expect(approveRes.statusCode).toBe(200);

    const dischargedAdmRes = await request(app)
      .get(`/api/admissions/${tempAdmissionId}`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    expect(dischargedAdmRes.body.admission.status).toBe(ADMISSION_STATUS.DISCHARGED);
    expect(dischargedAdmRes.body.admission.bedId).toBeNull();

    const refreshedGenBeds = await request(app)
      .get(`/api/beds?wardId=${generalWardId}`)
      .set('Authorization', `Bearer ${adminAuth.token}`);
    const freedGenBed = refreshedGenBeds.body.beds.find((b) => b.id === genBed.id);
    expect(freedGenBed.bedStatus).toBe(BED_STATUS.AVAILABLE);

    // Second approval attempt must return 400 (not 500 or double discharge)
    const doubleApproveRes = await request(app)
      .put(`/api/requests/${tempRequestId}/approve`)
      .set('Authorization', `Bearer ${wardAdminAuth.token}`)
      .send({});
    expect(doubleApproveRes.statusCode).toBe(400);

    // Step 8: Logging vitals on the discharged admission must return 400
    const dischargedVitalsRes = await request(app)
      .post(`/api/admissions/${tempAdmissionId}/vitals`)
      .set('Authorization', `Bearer ${doctorAuth.token}`)
      .send({ pulse: 72 });
    expect(dischargedVitalsRes.statusCode).toBe(400);
  });
});
