import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client.js';
import { ErrorBanner, SuccessBanner } from '../../components/StatCard.jsx';

export function LotSettings({ user, lots, selectedLotId, onSelectLot, onLotsChanged, onUserUpdated }) {
  const activeLot = lots.find(l => l._id === selectedLotId) || lots[0] || null;

  const [profileName, setProfileName] = useState(user.name || '');
  const [lotName, setLotName] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [entranceLabel, setEntranceLabel] = useState('Main Entrance');
  const [baseMeters, setBaseMeters] = useState(18);
  const [rowStepMeters, setRowStepMeters] = useState(16);
  const [colStepMeters, setColStepMeters] = useState(6);

  // Camera & plate recognition settings
  const [cameraId, setCameraId] = useState('');
  const [cameraName, setCameraName] = useState('Exit ANPR Camera');
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraProvider, setCameraProvider] = useState('plate_recognizer');
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.85);
  const [retentionDays, setRetentionDays] = useState(30);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setProfileName(user.name || '');
  }, [user.name]);

  useEffect(() => {
    if (!activeLot) return;
    setLotName(activeLot.name || '');
    setDescription(activeLot.description || '');
    setIsActive(activeLot.isActive !== false);
    setEntranceLabel(activeLot.entrance?.label || 'Main Entrance');
    setBaseMeters(activeLot.baseMeters ?? 18);
    setRowStepMeters(activeLot.rowStepMeters ?? 16);
    setColStepMeters(activeLot.colStepMeters ?? 6);
    setCameraId(activeLot.cameraConfig?.cameraId || '');
    setCameraName(activeLot.cameraConfig?.cameraName || 'Exit ANPR Camera');
    setCameraEnabled(Boolean(activeLot.cameraConfig?.enabled));
    setCameraProvider(activeLot.cameraConfig?.provider || 'plate_recognizer');
    setConfidenceThreshold(activeLot.cameraConfig?.confidenceThreshold ?? 0.85);
    setRetentionDays(activeLot.cameraConfig?.retentionDays ?? 30);
  }, [activeLot?._id]);

  async function handleSaveProfile(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const res = await apiFetch('/api/auth/me', {
        method: 'PATCH',
        body: { name: profileName }
      });
      onUserUpdated(res.user);
      setSuccess('Manager profile updated.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveLotSettings(e) {
    e.preventDefault();
    if (!activeLot) return;
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const res = await apiFetch(`/api/lots/${activeLot._id}`, {
        method: 'PATCH',
        body: {
          name: lotName,
          description,
          isActive,
          entrance: {
            row: activeLot.entrance?.row ?? 0,
            col: activeLot.entrance?.col ?? 0,
            label: entranceLabel
          },
          baseMeters: Number(baseMeters),
          rowStepMeters: Number(rowStepMeters),
          colStepMeters: Number(colStepMeters),
          cameraConfig: {
            cameraId,
            cameraName,
            enabled: cameraEnabled,
            provider: cameraProvider,
            confidenceThreshold: Number(confidenceThreshold),
            retentionDays: Number(retentionDays)
          }
        }
      });
      await onLotsChanged(res.lot._id);
      setSuccess(`Saved settings and exit camera configuration for "${res.lot.name}".`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">MANAGER SETTINGS</div>
          <h1>Lot, camera &amp; <span>account settings.</span></h1>
          <p className="page-subtitle">Configure distance calibration, driver visibility, and exit ANPR camera policies.</p>
        </div>
        {lots.length > 0 && (
          <select
            className="text-input select-compact"
            value={activeLot?._id || ''}
            onChange={e => onSelectLot(e.target.value)}
            aria-label="Select lot to configure"
          >
            {lots.map(l => <option key={l._id} value={l._id}>{l.name}</option>)}
          </select>
        )}
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      <div className="analytics-grid">
        <article className="panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">PARKING LOT &amp; EXIT CAMERA CONFIGURATION</div>
              <h2>{activeLot ? activeLot.name : 'No lot selected'}</h2>
            </div>
          </div>

          {!activeLot ? (
            <div className="empty-box">Create a lot in Lot Designer first to configure its settings.</div>
          ) : (
            <form onSubmit={handleSaveLotSettings}>
              <label className="field-label" htmlFor="set-lot-name">LOT NAME</label>
              <input id="set-lot-name" className="text-input" value={lotName} onChange={e => setLotName(e.target.value)} required minLength={2} />

              <label className="field-label" htmlFor="set-lot-desc">DESCRIPTION</label>
              <input id="set-lot-desc" className="text-input" value={description} onChange={e => setDescription(e.target.value)} placeholder="Campus zone or building details" />

              <label className="field-label" htmlFor="set-gate-label">ENTRANCE GATE LABEL</label>
              <input id="set-gate-label" className="text-input" value={entranceLabel} onChange={e => setEntranceLabel(e.target.value)} />

              <div className="form-row three-col">
                <div>
                  <label className="field-label" htmlFor="set-base-m">BASE DIST (M)</label>
                  <input id="set-base-m" type="number" min={1} max={500} className="text-input" value={baseMeters} onChange={e => setBaseMeters(e.target.value)} required />
                </div>
                <div>
                  <label className="field-label" htmlFor="set-row-m">ROW STEP (M)</label>
                  <input id="set-row-m" type="number" min={1} max={200} className="text-input" value={rowStepMeters} onChange={e => setRowStepMeters(e.target.value)} required />
                </div>
                <div>
                  <label className="field-label" htmlFor="set-col-m">COL STEP (M)</label>
                  <input id="set-col-m" type="number" min={1} max={200} className="text-input" value={colStepMeters} onChange={e => setColStepMeters(e.target.value)} required />
                </div>
              </div>

              <label className="check-row">
                <input type="checkbox" checked={isActive} onChange={e => setIsActive(e.target.checked)} />
                <span>Lot is active and visible to drivers in Find Parking</span>
              </label>

              <div className="divider-line" />
              <div className="eyebrow">EXIT CAMERA &amp; PLATE RECOGNITION</div>

              <div className="form-row">
                <div>
                  <label className="field-label" htmlFor="cam-id">EXIT CAMERA ID</label>
                  <input id="cam-id" className="text-input" placeholder="e.g. CAM-EXIT-01" value={cameraId} onChange={e => setCameraId(e.target.value)} />
                </div>
                <div>
                  <label className="field-label" htmlFor="cam-name">CAMERA LABEL</label>
                  <input id="cam-name" className="text-input" value={cameraName} onChange={e => setCameraName(e.target.value)} />
                </div>
              </div>

              <div className="form-row three-col">
                <div>
                  <label className="field-label" htmlFor="cam-prov">PROVIDER</label>
                  <select id="cam-prov" className="text-input" value={cameraProvider} onChange={e => setCameraProvider(e.target.value)}>
                    <option value="plate_recognizer">Plate Recognizer API</option>
                    <option value="webhook_anpr">Signed ANPR Webhook</option>
                  </select>
                </div>
                <div>
                  <label className="field-label" htmlFor="cam-thresh">CONFIDENCE THRESHOLD</label>
                  <input id="cam-thresh" type="number" min={0.1} max={0.99} step={0.05} className="text-input" value={confidenceThreshold} onChange={e => setConfidenceThreshold(e.target.value)} required />
                </div>
                <div>
                  <label className="field-label" htmlFor="cam-ret">PLATE RETENTION (DAYS)</label>
                  <input id="cam-ret" type="number" min={1} max={3650} className="text-input" value={retentionDays} onChange={e => setRetentionDays(e.target.value)} required />
                </div>
              </div>

              <label className="check-row">
                <input type="checkbox" checked={cameraEnabled} onChange={e => setCameraEnabled(e.target.checked)} />
                <span>Enable automatic exit camera detection for this lot</span>
              </label>

              <p className="helper-text">
                Provider API keys (<code>PLATE_RECOGNIZER_API_KEY</code>) and webhook secrets (<code>CAMERA_WEBHOOK_SECRET</code>) are stored strictly in <code>backend/.env</code>, never in the browser.
              </p>

              <button type="submit" className="btn btn-primary full-btn" disabled={saving}>
                {saving ? 'Saving…' : 'Save lot & camera settings'}
              </button>
            </form>
          )}
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">OPERATOR ACCOUNT</div>
              <h2>Manager profile</h2>
            </div>
          </div>

          <form onSubmit={handleSaveProfile}>
            <label className="field-label" htmlFor="set-mgr-name">DISPLAY NAME</label>
            <input id="set-mgr-name" className="text-input" value={profileName} onChange={e => setProfileName(e.target.value)} required minLength={2} />

            <label className="field-label" htmlFor="set-mgr-email">EMAIL ADDRESS</label>
            <input id="set-mgr-email" className="text-input" value={user.email} disabled />

            <label className="field-label">ASSIGNED ROLE</label>
            <div className="role-readonly">Manager (Lot Operations, Camera Review &amp; Analytics)</div>

            <button type="submit" className="btn btn-secondary full-btn" disabled={saving}>
              Update profile name
            </button>
          </form>
        </article>
      </div>
    </div>
  );
}
