import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axiosInstance from '../../../api/axiosInstance';
import { useAuth } from '../../../context/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { MAX_BULK_BEDS, MAX_BED_NUMBER_LENGTH } from '../../../constants';
import FormField from '../../../components/ui/FormField';
import FormPageLayout from '../../../components/ui/FormPageLayout';

// =============================================================================
// AddBedPage.jsx
// =============================================================================
// Purpose:
//   Ward Admin interface to add one bed or multiple beds at once.
//   Supports three modes:
//     1. Single Bed (one bedNumber, with Save & Add Another option)
//     2. Number Range (prefix + start..end auto-generates bed numbers)
//     3. Custom List (comma or line-separated bed numbers)
//   Flags duplicates and allows removing specific beds before saving.
//   Route: GET /ward-admin/beds/new
// =============================================================================

// Creation mode constants
const CREATE_MODES = {
  SINGLE: 'single',
  RANGE: 'range',
  LIST: 'list'
};

// Helper: Generate sequential bed numbers from prefix, start, end, and zero-padding
const generateRangeBedNumbers = (prefix, startText, endText, useZeroPadding) => {
  if (startText === '' || endText === '') {
    return { beds: [], rangeError: 'Enter both a Start Number and End Number.' };
  }

  const startNumber = Number(startText);
  const endNumber = Number(endText);

  if (!Number.isInteger(startNumber) || !Number.isInteger(endNumber) || startNumber < 0) {
    return { beds: [], rangeError: 'Start and End numbers must be 0 or positive whole numbers.' };
  }

  if (endNumber < startNumber) {
    return { beds: [], rangeError: 'End Number must be greater than or equal to Start Number.' };
  }

  const totalRequested = endNumber - startNumber + 1;
  if (totalRequested > MAX_BULK_BEDS) {
    return {
      beds: [],
      rangeError: `Range generates ${totalRequested} beds, which exceeds the maximum of ${MAX_BULK_BEDS} beds at once.`
    };
  }

  const cleanPrefix = prefix.trim();
  const minDigits = useZeroPadding ? Math.max(2, String(endNumber).length) : 0;
  const generated = [];

  for (let i = startNumber; i <= endNumber; i++) {
    const numberPart = useZeroPadding
      ? String(i).padStart(minDigits, '0')
      : String(i);
    generated.push(`${cleanPrefix}${numberPart}`);
  }

  return { beds: generated, rangeError: '' };
};

// Helper: Parse comma-separated or line-separated text into clean bed numbers
const parseCustomBedList = (rawText) => {
  if (!rawText || !rawText.trim()) {
    return [];
  }
  const parts = rawText.split(/[\n,]+/);
  const cleaned = [];
  for (let i = 0; i < parts.length; i++) {
    const token = parts[i].trim();
    if (token) {
      cleaned.push(token);
    }
  }
  return cleaned;
};

const AddBedPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { addToast } = useToast();

  // Shared ward & section selections
  const [wardId, setWardId] = useState(
    user?.assignedWardId ? user.assignedWardId.toString() : ''
  );
  const [sectionId, setSectionId] = useState('');

  // Active creation mode ('single' | 'range' | 'list')
  const [createMode, setCreateMode] = useState(CREATE_MODES.SINGLE);

  // Single-bed field
  const [singleBedNumber, setSingleBedNumber] = useState('');

  // Auto-range fields
  const [rangePrefix, setRangePrefix] = useState('');
  const [rangeStart, setRangeStart] = useState('1');
  const [rangeEnd, setRangeEnd] = useState('10');
  const [useZeroPadding, setUseZeroPadding] = useState(true);
  const [excludedRangeBeds, setExcludedRangeBeds] = useState([]);

  // Custom list textarea
  const [customListText, setCustomListText] = useState('');

  // Fetched reference data & existing ward beds for instant duplicate detection
  const [wards, setWards] = useState([]);
  const [sections, setSections] = useState([]);
  const [existingBeds, setExistingBeds] = useState([]);
  const [serverDuplicates, setServerDuplicates] = useState([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Load wards, sections, and existing beds on mount
  const fetchInitialData = async () => {
    try {
      const [wardsRes, sectionsRes, bedsRes] = await Promise.all([
        axiosInstance.get('/wards'),
        axiosInstance.get('/sections'),
        axiosInstance.get('/beds')
      ]);

      const wardList = Array.isArray(wardsRes.data.wards)
        ? wardsRes.data.wards
        : (Array.isArray(wardsRes.data) ? wardsRes.data : []);
      const sectionList = Array.isArray(sectionsRes.data.sections)
        ? sectionsRes.data.sections
        : (Array.isArray(sectionsRes.data) ? sectionsRes.data : []);
      const bedList = Array.isArray(bedsRes.data.beds)
        ? bedsRes.data.beds
        : (Array.isArray(bedsRes.data) ? bedsRes.data : []);

      setWards(wardList);
      setSections(sectionList);
      setExistingBeds(bedList);

      const initialWardId = user?.assignedWardId
        ? user.assignedWardId.toString()
        : (wardList.length > 0 ? wardList[0].id.toString() : '');
      setWardId(initialWardId);
    } catch (err) {
      console.error('Error fetching wards, sections, and beds:', err);
      setError('Failed to load ward bed setup data');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchInitialData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.assignedWardId]);

  const wardOptions = wards.map((ward) => ({
    value: ward.id.toString(),
    label: ward.wardName || ward.name
  }));

  const availableSections = sections.filter(
    (section) => section.wardId && section.wardId.toString() === wardId.toString()
  );

  const sectionOptions = [
    { value: '', label: '-- None (No Section) --' },
    ...availableSections.map((section) => ({
      value: section.id.toString(),
      label: section.sectionName
    }))
  ];

  // Collect lowercase bed numbers already saved in the selected ward
  const existingBedKeySet = new Set();
  for (let i = 0; i < existingBeds.length; i++) {
    const bedItem = existingBeds[i];
    if (bedItem.wardId && bedItem.wardId.toString() === wardId.toString()) {
      existingBedKeySet.add(String(bedItem.bedNumber).trim().toLowerCase());
    }
  }
  for (let i = 0; i < serverDuplicates.length; i++) {
    existingBedKeySet.add(String(serverDuplicates[i]).trim().toLowerCase());
  }

  // Build preview bed list and inline validation message for Range / Custom List modes
  let previewBedNumbers = [];
  let generationError = '';

  if (createMode === CREATE_MODES.RANGE) {
    const rangeResult = generateRangeBedNumbers(
      rangePrefix,
      rangeStart,
      rangeEnd,
      useZeroPadding
    );
    generationError = rangeResult.rangeError;
    previewBedNumbers = rangeResult.beds.filter(
      (bedName) => !excludedRangeBeds.includes(bedName)
    );
  } else if (createMode === CREATE_MODES.LIST) {
    previewBedNumbers = parseCustomBedList(customListText);
    if (previewBedNumbers.length > MAX_BULK_BEDS) {
      generationError = `You entered ${previewBedNumbers.length} beds, which exceeds the maximum of ${MAX_BULK_BEDS} beds at once.`;
    }
  }

  // Analyze preview items for duplicates (in ward or repeated in input) and length issues
  const previewOccurrences = new Map();
  for (let i = 0; i < previewBedNumbers.length; i++) {
    const key = previewBedNumbers[i].toLowerCase();
    previewOccurrences.set(key, (previewOccurrences.get(key) || 0) + 1);
  }

  const duplicateNames = [];
  const tooLongNames = [];
  for (let i = 0; i < previewBedNumbers.length; i++) {
    const bedName = previewBedNumbers[i];
    const normalized = bedName.toLowerCase();
    const isInWard = existingBedKeySet.has(normalized);
    const isRepeated = (previewOccurrences.get(normalized) || 0) > 1;
    if ((isInWard || isRepeated) && !duplicateNames.includes(bedName)) {
      duplicateNames.push(bedName);
    }
    if (bedName.length > MAX_BED_NUMBER_LENGTH && !tooLongNames.includes(bedName)) {
      tooLongNames.push(bedName);
    }
  }

  // Handle switching creation modes cleanly
  const handleModeChange = (nextMode) => {
    setCreateMode(nextMode);
    setError('');
    setServerDuplicates([]);
  };

  // Reset range exclusions whenever any range generator setting changes
  const handleRangeFieldChange = (setter, nextValue) => {
    setter(nextValue);
    setExcludedRangeBeds([]);
    setServerDuplicates([]);
    setError('');
  };

  // Remove one specific bed chip from Range or Custom List preview
  const handleRemovePreviewBed = (targetIndex, targetName) => {
    setError('');
    if (createMode === CREATE_MODES.RANGE) {
      setExcludedRangeBeds((prev) => [...prev, targetName]);
      return;
    }

    if (createMode === CREATE_MODES.LIST) {
      const updatedList = [];
      for (let i = 0; i < previewBedNumbers.length; i++) {
        if (i !== targetIndex) {
          updatedList.push(previewBedNumbers[i]);
        }
      }
      setCustomListText(updatedList.join(', '));
    }
  };

  // Remove all duplicate or already-existing beds in one click
  const handleRemoveAllDuplicates = () => {
    setError('');
    setServerDuplicates([]);

    if (createMode === CREATE_MODES.RANGE) {
      const conflictingBeds = previewBedNumbers.filter((bedName) =>
        existingBedKeySet.has(bedName.toLowerCase())
      );
      setExcludedRangeBeds((prev) => {
        const merged = [...prev];
        for (let i = 0; i < conflictingBeds.length; i++) {
          if (!merged.includes(conflictingBeds[i])) {
            merged.push(conflictingBeds[i]);
          }
        }
        return merged;
      });
      return;
    }

    if (createMode === CREATE_MODES.LIST) {
      const seenClean = new Set();
      const keptBeds = [];
      for (let i = 0; i < previewBedNumbers.length; i++) {
        const bedName = previewBedNumbers[i];
        const normalized = bedName.toLowerCase();
        if (!existingBedKeySet.has(normalized) && !seenClean.has(normalized)) {
          seenClean.add(normalized);
          keptBeds.push(bedName);
        }
      }
      setCustomListText(keptBeds.join(', '));
    }
  };

  // Submit either Single Bed or Bulk Beds to backend API
  const submitBeds = async (stayOnPage = false) => {
    if (!wardId) {
      setError('Assigned Ward is required.');
      return;
    }

    if (createMode === CREATE_MODES.SINGLE) {
      const cleanSingle = singleBedNumber.trim();
      if (!cleanSingle) {
        setError('Bed Number is required.');
        return;
      }
      if (cleanSingle.length > MAX_BED_NUMBER_LENGTH) {
        setError(`Bed Number cannot exceed ${MAX_BED_NUMBER_LENGTH} characters.`);
        return;
      }

      setIsSubmitting(true);
      setError('');
      try {
        await axiosInstance.post('/beds', {
          bedNumber: cleanSingle,
          wardId: parseInt(wardId, 10),
          sectionId: sectionId ? parseInt(sectionId, 10) : null
        });
        addToast(`Bed "${cleanSingle}" created successfully`, 'success');

        if (stayOnPage) {
          setSingleBedNumber('');
          await fetchInitialData();
        } else {
          navigate('/ward-admin/beds');
        }
      } catch (err) {
        console.error('Save bed error:', err);
        setError(err.response?.data?.message || 'Failed to create bed.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Bulk validation checks for Range and Custom List modes
    if (generationError) {
      setError(generationError);
      return;
    }

    if (previewBedNumbers.length === 0) {
      setError('Please enter or generate at least one bed number.');
      return;
    }

    if (tooLongNames.length > 0) {
      setError(
        `These bed numbers exceed ${MAX_BED_NUMBER_LENGTH} characters: ${tooLongNames.join(', ')}`
      );
      return;
    }

    if (duplicateNames.length > 0) {
      setError(
        `Please remove duplicate or existing bed numbers before saving: ${duplicateNames.join(', ')}`
      );
      return;
    }

    setIsSubmitting(true);
    setError('');
    setServerDuplicates([]);

    try {
      const response = await axiosInstance.post('/beds/bulk', {
        wardId: parseInt(wardId, 10),
        sectionId: sectionId ? parseInt(sectionId, 10) : null,
        bedNumbers: previewBedNumbers
      });
      const createdCount = response.data?.count || previewBedNumbers.length;
      addToast(`${createdCount} beds created successfully`, 'success');
      navigate('/ward-admin/beds');
    } catch (err) {
      console.error('Bulk save beds error:', err);
      const apiDuplicates = err.response?.data?.duplicates;
      if (Array.isArray(apiDuplicates) && apiDuplicates.length > 0) {
        setServerDuplicates(apiDuplicates);
      }
      setError(err.response?.data?.message || 'Failed to create beds.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    await submitBeds(false);
  };

  if (isLoading) {
    return (
      <FormPageLayout title="Add New Beds" backTo="/ward-admin/beds" backLabel="Back to Beds">
        <p style={{ textAlign: 'center', color: '#64748b' }}>Loading...</p>
      </FormPageLayout>
    );
  }

  return (
    <FormPageLayout
      title="Add New Beds"
      subtitle={
        user?.assignedWardName
          ? `Add a single bed or multiple beds at once in ${user.assignedWardName}.`
          : 'Add one or multiple beds to your assigned ward and optional section.'
      }
      icon="🛏️"
      backTo="/ward-admin/beds"
      backLabel="Back to Beds"
    >
      <form onSubmit={handleSubmit}>
        {/* Creation Mode Tabs */}
        <div className="bulk-mode-tabs" role="tablist" aria-label="Bed creation mode">
          <button
            type="button"
            className={`bulk-mode-tab ${createMode === CREATE_MODES.SINGLE ? 'active' : ''}`}
            onClick={() => handleModeChange(CREATE_MODES.SINGLE)}
            disabled={isSubmitting}
          >
            Single Bed
          </button>
          <button
            type="button"
            className={`bulk-mode-tab ${createMode === CREATE_MODES.RANGE ? 'active' : ''}`}
            onClick={() => handleModeChange(CREATE_MODES.RANGE)}
            disabled={isSubmitting}
          >
            Number Range
          </button>
          <button
            type="button"
            className={`bulk-mode-tab ${createMode === CREATE_MODES.LIST ? 'active' : ''}`}
            onClick={() => handleModeChange(CREATE_MODES.LIST)}
            disabled={isSubmitting}
          >
            Custom List
          </button>
        </div>

        {error && (
          <div className="alert alert-error" style={{ marginBottom: '16px' }}>
            <span>⚠️</span> {error}
          </div>
        )}

        {/* Shared Ward and Section Selection */}
        <FormField
          id="wardId"
          type="select"
          label="Assigned Ward"
          value={wardId}
          onChange={(e) => {
            setWardId(e.target.value);
            setSectionId('');
          }}
          options={wardOptions}
          required
          disabled={isSubmitting || Boolean(user?.assignedWardId)}
          helperText={user?.assignedWardName ? `Locked to ${user.assignedWardName}.` : undefined}
        />

        <FormField
          id="sectionId"
          type="select"
          label="Assigned Section (Optional)"
          value={sectionId}
          onChange={(e) => setSectionId(e.target.value)}
          options={sectionOptions}
          disabled={isSubmitting}
        />

        {/* Mode 1: Single Bed Input */}
        {createMode === CREATE_MODES.SINGLE && (
          <FormField
            id="bedNumber"
            label="Bed Number / Identifier (e.g. GA-11)"
            value={singleBedNumber}
            onChange={(e) => {
              setSingleBedNumber(e.target.value);
              setError('');
            }}
            required
            disabled={isSubmitting}
          />
        )}

        {/* Mode 2: Number Range Auto-Generator */}
        {createMode === CREATE_MODES.RANGE && (
          <div>
            <div className="bulk-range-row">
              <FormField
                id="rangePrefix"
                label="Prefix (Optional, e.g. GA-)"
                value={rangePrefix}
                onChange={(e) => handleRangeFieldChange(setRangePrefix, e.target.value)}
                placeholder="e.g. GA-"
                disabled={isSubmitting}
              />
              <FormField
                id="rangeStart"
                type="number"
                label="Start Number"
                value={rangeStart}
                onChange={(e) => handleRangeFieldChange(setRangeStart, e.target.value)}
                min="0"
                required
                disabled={isSubmitting}
              />
              <FormField
                id="rangeEnd"
                type="number"
                label="End Number"
                value={rangeEnd}
                onChange={(e) => handleRangeFieldChange(setRangeEnd, e.target.value)}
                min="0"
                required
                disabled={isSubmitting}
              />
            </div>

            <label className="bulk-checkbox-label">
              <input
                type="checkbox"
                checked={useZeroPadding}
                onChange={(e) => handleRangeFieldChange(setUseZeroPadding, e.target.checked)}
                disabled={isSubmitting}
              />
              <span>Pad single digits with zero (e.g. 01, 02 ... 10)</span>
            </label>
          </div>
        )}

        {/* Mode 3: Custom Comma / Line-Separated List */}
        {createMode === CREATE_MODES.LIST && (
          <div style={{ marginBottom: '16px' }}>
            <label
              htmlFor="customListText"
              style={{
                display: 'block',
                fontSize: '13px',
                fontWeight: 600,
                color: '#334155',
                marginBottom: '6px'
              }}
            >
              Bed Numbers (separate by comma or new line, max {MAX_BULK_BEDS})
            </label>
            <textarea
              id="customListText"
              rows={4}
              value={customListText}
              onChange={(e) => {
                setCustomListText(e.target.value);
                setServerDuplicates([]);
                setError('');
              }}
              placeholder="GA-11, GA-12, ISO-01, ISO-02"
              disabled={isSubmitting}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                fontSize: '14px',
                fontFamily: 'inherit',
                boxSizing: 'border-box'
              }}
            />
          </div>
        )}

        {/* Interactive Preview Chips & Duplicate Removal (Range and Custom List modes) */}
        {createMode !== CREATE_MODES.SINGLE && (
          <div className="bulk-preview-box">
            <div className="bulk-preview-header">
              <span className="bulk-preview-title">
                Preview ({previewBedNumbers.length} bed{previewBedNumbers.length === 1 ? '' : 's'} ready)
              </span>

              {duplicateNames.length > 0 && (
                <button
                  type="button"
                  className="bulk-remove-dupes-btn"
                  onClick={handleRemoveAllDuplicates}
                  disabled={isSubmitting}
                >
                  Remove All Duplicates ({duplicateNames.length})
                </button>
              )}
            </div>

            {generationError && (
              <p style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#b91c1c', fontWeight: 500 }}>
                ⚠️ {generationError}
              </p>
            )}

            {!generationError && duplicateNames.length > 0 && (
              <p style={{ margin: '0 0 10px 0', fontSize: '13px', color: '#b91c1c', fontWeight: 500 }}>
                ⚠️ Duplicate or existing beds detected: {duplicateNames.join(', ')}. Click × on a bed or use &ldquo;Remove All Duplicates&rdquo;.
              </p>
            )}

            {!generationError && previewBedNumbers.length === 0 ? (
              <p style={{ margin: 0, fontSize: '13px', color: '#64748b' }}>
                No beds in preview yet. Adjust your range or list above.
              </p>
            ) : (
              <div className="bulk-chip-grid">
                {previewBedNumbers.map((bedName, index) => {
                  const normalized = bedName.toLowerCase();
                  const isDuplicate =
                    existingBedKeySet.has(normalized) ||
                    (previewOccurrences.get(normalized) || 0) > 1;

                  return (
                    <span
                      key={`${bedName}-${index}`}
                      className={`bulk-chip ${isDuplicate ? 'bulk-chip-duplicate' : ''}`}
                    >
                      <span>{bedName}</span>
                      {isDuplicate && <span className="bulk-chip-tag">Dup</span>}
                      <button
                        type="button"
                        className="bulk-chip-remove"
                        aria-label={`Remove ${bedName}`}
                        title={`Remove ${bedName}`}
                        onClick={() => handleRemovePreviewBed(index, bedName)}
                        disabled={isSubmitting}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Action Buttons */}
        <div className="bulk-form-actions">
          <button
            type="button"
            className="cancelBtn no-bg"
            onClick={() => navigate('/ward-admin/beds')}
            disabled={isSubmitting}
            style={{ padding: '10px 16px', cursor: 'pointer', border: '1px solid #cbd5e1', borderRadius: '8px' }}
          >
            Cancel
          </button>

          {createMode === CREATE_MODES.SINGLE && (
            <button
              type="button"
              className="secondary-action-btn"
              onClick={() => submitBeds(true)}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Saving...' : 'Save & Add Another'}
            </button>
          )}

          <button
            type="submit"
            className="submit-button"
            disabled={
              isSubmitting ||
              (createMode !== CREATE_MODES.SINGLE && (Boolean(generationError) || previewBedNumbers.length === 0))
            }
            style={{ width: 'auto', marginTop: 0 }}
          >
            {isSubmitting
              ? 'Saving...'
              : createMode === CREATE_MODES.SINGLE
              ? 'Save Bed'
              : `Save ${previewBedNumbers.length} Bed${previewBedNumbers.length === 1 ? '' : 's'}`}
          </button>
        </div>
      </form>
    </FormPageLayout>
  );
};

export default AddBedPage;
