// =============================================================================
// PatientLookupPage.jsx — Staff QR Scanner & Patient Lookup
// =============================================================================
// Purpose:
//   Allows staff to find patient admission records quickly.
//   Supports search modes:
//   1. Search by Admission ID
//   2. Search by Patient NIC / Guardian NIC
//   3. Search by Patient Name (partial match)
//   4. Paste/Scan QR Code JSON data
//
// Route: /staff/lookup, /nurse/lookup, /admission-doctor/lookup
// =============================================================================

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axiosInstance from '../../api/axiosInstance';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ROLES } from '../../constants';

// Reusable UI Components
import PageHeader from '../../components/ui/PageHeader';
import DataTable from '../../components/ui/DataTable';
import StatusBadge from '../../components/ui/StatusBadge';
import QRPrintModal from '../../components/ui/QRPrintModal';

const PatientLookupPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addToast } = useToast();

  // Search input states
  const [searchMode, setSearchMode] = useState('ID'); // 'ID', 'NIC', 'NAME', or 'QR'
  const [searchValue, setSearchValue] = useState('');

  // Results and loading states
  const [searchResults, setSearchResults] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  // Modal visibility state
  const [qrModalData, setQrModalData] = useState(null);

  // Determine which clinical quick actions the current role is permitted to open
  const canLogVitals = [ROLES.ADMISSION_DOCTOR, ROLES.NURSE, ROLES.DOCTOR].includes(user?.role);
  const canInternalTransfer = [ROLES.ADMISSION_DOCTOR, ROLES.NURSE].includes(user?.role);

  const getVitalsPath = (admissionId) => {
    if (user?.role === ROLES.ADMISSION_DOCTOR) return `/admission-doctor/vitals/new?admissionId=${admissionId}`;
    if (user?.role === ROLES.NURSE) return `/nurse/vitals/new?admissionId=${admissionId}`;
    return `/staff/vitals/new?admissionId=${admissionId}`;
  };

  const getTransferPath = (admissionId) => {
    if (user?.role === ROLES.ADMISSION_DOCTOR) return `/admission-doctor/transfers/internal/new?admissionId=${admissionId}`;
    if (user?.role === ROLES.NURSE) return `/nurse/transfers/internal/new?admissionId=${admissionId}`;
    return `/staff/transfers/internal/new?admissionId=${admissionId}`;
  };

  // ===========================================================================
  // SEARCH HANDLERS
  // ===========================================================================

  // This function decides which API to call based on the selected search mode
  const handleSearch = async (e) => {
    e.preventDefault(); // Prevent page reload on form submit

    if (!searchValue.trim()) {
      addToast('Please enter a search value', 'error');
      return;
    }

    setIsLoading(true);
    setSearchResults([]); // Clear previous results

    try {
      if (searchMode === 'ID') {
        // Find a single admission by its exact ID
        await searchById(searchValue.trim());
      } else if (searchMode === 'NIC' || searchMode === 'NAME') {
        // Find admissions matching patient name, patient NIC, or guardian NIC
        await searchByNameOrNIC(searchValue.trim());
      } else if (searchMode === 'QR') {
        // Parse the pasted QR JSON and search by the extracted ID
        await searchByQrData(searchValue.trim());
      }
    } catch (error) {
      console.error('Search error:', error);
      // Detailed error messages are handled inside the individual functions
    } finally {
      setIsLoading(false);
    }
  };

  // Helper: Search by exact Admission ID
  const searchById = async (id) => {
    try {
      const response = await axiosInstance.get(`/admissions/${encodeURIComponent(id)}`);
      // The API returns { message, admission } for a single record
      if (response.data && response.data.admission) {
        setSearchResults([response.data.admission]);
      } else {
        setSearchResults([]);
        addToast('No admission found with that ID', 'error');
      }
    } catch (error) {
      if (error.response && error.response.status === 404) {
        addToast('No admission found with that ID', 'error');
      } else if (error.response && error.response.status === 403) {
        addToast(error.response.data?.message || 'Access denied for this admission', 'error');
      } else {
        addToast('Error fetching patient data', 'error');
      }
    }
  };

  // Helper: Search by partial Patient Name or NIC / Guardian NIC
  const searchByNameOrNIC = async (queryText) => {
    try {
      const response = await axiosInstance.get(`/admissions/history?search=${encodeURIComponent(queryText)}`);
      // The API returns { message, count, admissions }
      const admissionsList = Array.isArray(response.data.admissions)
        ? response.data.admissions
        : (Array.isArray(response.data) ? response.data : []);

      setSearchResults(admissionsList);

      if (admissionsList.length === 0) {
        addToast('No patients found matching that search query', 'info');
      }
    } catch (error) {
      addToast('Error searching patient records', 'error');
    }
  };

  // Helper: Decode pasted QR JSON and lookup by ID
  const searchByQrData = async (qrDataString) => {
    try {
      // Parse the text into a JSON object
      const parsedData = JSON.parse(qrDataString);

      // Check if it contains the expected admissionId field
      if (!parsedData.admissionId) {
        addToast('Invalid QR Code: Missing admissionId', 'error');
        return;
      }

      // Perform a normal ID search using the extracted ID
      await searchById(parsedData.admissionId);

      addToast('QR Code decoded successfully', 'success');

      // Clear the input so it's ready for the next scan
      setSearchValue('');
    } catch (error) {
      addToast('Invalid QR Code data format. Make sure it is valid JSON.', 'error');
    }
  };

  // ===========================================================================
  // ACTION HANDLERS
  // ===========================================================================

  const openQrModal = (admission) => {
    setQrModalData({
      admissionId: admission.id,
      patientName: admission.patientName,
      wardName: admission.wardName,
      bedNumber: admission.bedNumber || 'N/A',
      admissionDate: new Date(admission.admissionDate).toLocaleDateString()
    });
  };

  // ===========================================================================
  // RENDER UI
  // ===========================================================================

  return (
    <div className="dashboard-page">
      <PageHeader
        title="Patient Lookup & QR Scanner"
        subtitle="Search for patients or scan QR badges."
        icon="🔍"
      />

      {/* SEARCH CONTROLS SECTION */}
      <div style={styles.searchCard}>
        <div style={styles.tabContainer}>
          <button
            type="button"
            style={searchMode === 'ID' ? styles.activeTab : styles.tab}
            onClick={() => { setSearchMode('ID'); setSearchValue(''); }}
          >
            Search by ID
          </button>
          <button
            type="button"
            style={searchMode === 'NIC' ? styles.activeTab : styles.tab}
            onClick={() => { setSearchMode('NIC'); setSearchValue(''); }}
          >
            Search by NIC
          </button>
          <button
            type="button"
            style={searchMode === 'NAME' ? styles.activeTab : styles.tab}
            onClick={() => { setSearchMode('NAME'); setSearchValue(''); }}
          >
            Search by Name
          </button>
          <button
            type="button"
            style={searchMode === 'QR' ? styles.activeTab : styles.tab}
            onClick={() => { setSearchMode('QR'); setSearchValue(''); }}
          >
            Scan QR Code
          </button>
        </div>

        <form onSubmit={handleSearch} style={styles.searchForm}>
          {searchMode === 'QR' ? (
            // Larger textarea for pasting JSON data from a QR code
            <textarea
              style={styles.textArea}
              placeholder='Click here and scan badge (or paste JSON like {"admissionId":123})'
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              rows={4}
              autoFocus
            />
          ) : (
            // Standard input for ID, NIC, or Name
            <input
              type={searchMode === 'ID' ? 'number' : 'text'}
              style={styles.searchInput}
              placeholder={
                searchMode === 'ID'
                  ? 'Enter Admission ID (e.g. 1)'
                  : searchMode === 'NIC'
                  ? 'Enter Patient NIC or Guardian NIC'
                  : 'Enter Patient Name'
              }
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
              autoFocus
            />
          )}

          <button type="submit" style={styles.searchBtn} disabled={isLoading}>
            {isLoading ? 'Searching...' : 'Search'}
          </button>
        </form>
      </div>

      {/* SEARCH RESULTS SECTION */}
      <h3 style={{ fontSize: '16px', fontWeight: 600, margin: '24px 0 12px', color: '#0f172a' }}>
        Search Results
      </h3>

      <DataTable
        columns={['ID', 'Patient Name', 'Location', 'Admitted Date', 'Status', 'Actions']}
        isEmpty={searchResults.length === 0}
        emptyMessage="No results found. Perform a search above."
      >
        {searchResults.map((adm) => (
          <tr key={adm.id}>
            <td className="mono-data">#{adm.id}</td>
            <td style={{ fontWeight: 600 }}>
              {adm.patientName}
              {adm.patientNIC && (
                <div style={{ fontSize: '11px', color: '#0369a1', fontFamily: 'monospace', fontWeight: 'normal' }}>
                  🆔 {adm.patientNIC}
                </div>
              )}
              {adm.isMinor === 1 && (
                <div style={{ fontSize: '11px', color: '#d97706', fontWeight: 'normal' }}>
                  👶 Minor (Guardian: {adm.guardianNIC || 'N/A'})
                </div>
              )}
            </td>
            <td>{adm.wardName} {adm.bedNumber ? `(Bed ${adm.bedNumber})` : ''}</td>
            <td>{new Date(adm.admissionDate).toLocaleDateString()}</td>
            <td>
              <StatusBadge status={adm.status} />
            </td>
            <td>
              {/* Show clinical action buttons only if admission is active */}
              {adm.status === 'admitted' ? (
                <div className="table-actions">
                  {canLogVitals && (
                    <button
                      type="button"
                      className="action-btn"
                      title="Log Vitals"
                      onClick={() => navigate(getVitalsPath(adm.id))}
                    >
                      🩸
                    </button>
                  )}
                  {canInternalTransfer && (
                    <button
                      type="button"
                      className="action-btn"
                      title="Transfer"
                      onClick={() => navigate(getTransferPath(adm.id))}
                    >
                      🔄
                    </button>
                  )}
                  <button type="button" className="action-btn" title="Print QR" onClick={() => openQrModal(adm)}>🖨️</button>
                </div>
              ) : (
                <button type="button" className="action-btn" title="Print QR" onClick={() => openQrModal(adm)}>🖨️</button>
              )}
            </td>
          </tr>
        ))}
      </DataTable>

      {/* QR PRINT MODAL */}
      {qrModalData && (
        <QRPrintModal
          isOpen={!!qrModalData}
          onClose={() => setQrModalData(null)}
          admissionId={qrModalData.admissionId}
          patientName={qrModalData.patientName}
          wardName={qrModalData.wardName}
          bedNumber={qrModalData.bedNumber}
          admissionDate={qrModalData.admissionDate}
        />
      )}
    </div>
  );
};

// Inline styles for simple presentation (keeping it beginner friendly without massive CSS files)
const styles = {
  searchCard: {
    backgroundColor: '#ffffff',
    borderRadius: '8px',
    padding: '20px',
    boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
    border: '1px solid #e2e8f0',
    marginBottom: '20px'
  },
  tabContainer: {
    display: 'flex',
    gap: '8px',
    marginBottom: '16px',
    borderBottom: '1px solid #e2e8f0',
    paddingBottom: '12px'
  },
  tab: {
    padding: '8px 16px',
    backgroundColor: '#f8fafc',
    border: '1px solid #e2e8f0',
    borderRadius: '6px',
    cursor: 'pointer',
    color: '#64748b',
    fontWeight: 500
  },
  activeTab: {
    padding: '8px 16px',
    backgroundColor: 'var(--primary)',
    border: '1px solid var(--primary)',
    borderRadius: '6px',
    cursor: 'pointer',
    color: '#ffffff',
    fontWeight: 600
  },
  searchForm: {
    display: 'flex',
    gap: '12px',
    alignItems: 'flex-start'
  },
  searchInput: {
    flex: 1,
    padding: '10px 12px',
    border: '1px solid #cbd5e1',
    borderRadius: '6px',
    fontSize: '14px',
    outline: 'none'
  },
  textArea: {
    flex: 1,
    padding: '10px 12px',
    border: '1px solid #cbd5e1',
    borderRadius: '6px',
    fontSize: '14px',
    outline: 'none',
    resize: 'vertical',
    fontFamily: 'monospace'
  },
  searchBtn: {
    padding: '10px 20px',
    backgroundColor: '#0f172a',
    color: '#ffffff',
    border: 'none',
    borderRadius: '6px',
    fontWeight: 600,
    cursor: 'pointer',
    height: '40px'
  }
};

export default PatientLookupPage;
