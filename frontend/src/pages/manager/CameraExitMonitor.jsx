import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client.js';
import { ErrorBanner, LoadingState, StatCard, SuccessBanner } from '../../components/StatCard.jsx';
import { formatDateTime } from '../../utils/plate.js';

const MATCH_LABELS = {
  matched_auto: 'Confident Match',
  low_confidence: 'Low Confidence',
  unreadable: 'Unreadable Plate',
  ambiguous: 'Ambiguous Match',
  unmatched: 'Unmatched Plate'
};

export function CameraExitMonitor({ lots, selectedLotId, onSelectLot, onChanged, realtimeTick = 0 }) {
  const [status, setStatus] = useState(null);
  const [detections, setDetections] = useState([]);
  const [activeSessions, setActiveSessions] = useState([]);
  const [reviewFilter, setReviewFilter] = useState('all');
  const [matchFilter, setMatchFilter] = useState('all');
  const [selectedMatchByDet, setSelectedMatchByDet] = useState({});
  const [noteByDet, setNoteByDet] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const activeLot = lots.find(l => l._id === selectedLotId) || lots[0] || null;

  async function loadCameraData(silent = false) {
    if (!silent) setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (selectedLotId) params.set('lotId', selectedLotId);
      if (reviewFilter !== 'all') params.set('reviewStatus', reviewFilter);
      if (matchFilter !== 'all') params.set('matchResult', matchFilter);
      const qs = params.toString() ? `?${params.toString()}` : '';

      const [stRes, detRes] = await Promise.all([
        apiFetch('/api/camera/status'),
        apiFetch(`/api/camera/detections${qs}`)
      ]);
      setStatus(stRes);
      setDetections(detRes.detections || []);
      setActiveSessions(detRes.activeSessions || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCameraData(realtimeTick > 0);
  }, [selectedLotId, reviewFilter, matchFilter, realtimeTick]);

  async function handleConfirm(detection) {
    const chosenSessionId =
      selectedMatchByDet[detection._id] ||
      detection.suggestedSessionIds?.[0]?._id ||
      '';
    if (!chosenSessionId) {
      setError('Select an active parking session to confirm this exit.');
      return;
    }

    setError('');
    setSuccess('');
    setBusyId(detection._id);
    try {
      const res = await apiFetch(`/api/camera/detections/${detection._id}/confirm`, {
        method: 'POST',
        body: { sessionId: chosenSessionId, note: noteByDet[detection._id] || '' }
      });
      setSuccess(`Confirmed exit for ${res.session.registration} (${res.session.spaceLabelSnapshot}).`);
      await loadCameraData(true);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  }

  async function handleReject(detection) {
    setError('');
    setSuccess('');
    setBusyId(detection._id);
    try {
      await apiFetch(`/api/camera/detections/${detection._id}/reject`, {
        method: 'POST',
        body: { note: noteByDet[detection._id] || '' }
      });
      setSuccess('Detection dismissed without altering any active parking session.');
      await loadCameraData(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  }

  async function handleFrameUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeLot) return;

    setError('');
    setSuccess('');
    setUploading(true);
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch('/api/camera/capture', {
        method: 'POST',
        body: { lotId: activeLot._id, imageBase64: base64 }
      });
      setSuccess(`Processed exit camera frame: ${res.detection.matchResult.replace('_', ' ')}.`);
      await loadCameraData(true);
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handlePurgeExpired() {
    setError('');
    setSuccess('');
    try {
      const qs = selectedLotId ? `?lotId=${selectedLotId}` : '';
      const res = await apiFetch(`/api/camera/detections/purge${qs}`, { method: 'DELETE' });
      setSuccess(`Purged ${res.purged} expired camera detection record(s) per lot retention policy.`);
      await loadCameraData(true);
    } catch (err) {
      setError(err.message);
    }
  }

  const needsReviewCount = detections.filter(d => d.reviewStatus === 'needs_review').length;
  const autoClosedCount = detections.filter(d => d.reviewStatus === 'auto_closed').length;
  const confirmedCount = detections.filter(d => d.reviewStatus === 'confirmed').length;
  const camCfg = activeLot?.cameraConfig;

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">EXIT ANPR &amp; AUDIT LOG</div>
          <h1>Camera exit <span>monitor.</span></h1>
          <p className="page-subtitle">Review real exit camera plate detections, confidence thresholds, and unresolved matches.</p>
        </div>
        <div className="heading-actions">
          <select
            className="text-input select-compact"
            value={selectedLotId || ''}
            onChange={e => onSelectLot(e.target.value)}
            aria-label="Filter detections by lot"
          >
            <option value="">All owned lots</option>
            {lots.map(l => <option key={l._id} value={l._id}>{l.name}</option>)}
          </select>
          <button type="button" className="btn btn-secondary" onClick={handlePurgeExpired}>
            Purge expired records
          </button>
          {activeLot && (
            <label className={`btn btn-primary ${(!camCfg?.enabled || !status?.plateRecognizerConfigured || uploading) ? 'disabled-label' : ''}`}>
              {uploading ? 'Recognizing…' : 'Send camera frame'}
              <input
                type="file"
                accept="image/*"
                hidden
                disabled={!camCfg?.enabled || !status?.plateRecognizerConfigured || uploading}
                onChange={handleFrameUpload}
              />
            </label>
          )}
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      {status && status.missingRequirements?.length > 0 && (
        <div className="setup-notice">
          <strong>Exit Camera / ANPR Provider Setup Required</strong>
          <p>
            Configure in <code>backend/.env</code> before live automatic detection can run:{' '}
            {status.missingRequirements.join(' · ')}. EcoPark never simulates plate detections when unconfigured.
          </p>
        </div>
      )}

      {activeLot && (
        <div className="panel camera-status-bar">
          <div>
            <span className="eyebrow">ACTIVE LOT CAMERA CONFIGURATION</span>
            <b>{camCfg?.cameraName || 'Exit ANPR Camera'} ({camCfg?.cameraId || 'No Camera ID set'})</b>
          </div>
          <div className="camera-pills">
            <span className={`status-pill ${camCfg?.enabled ? 'available' : 'maintenance'}`}>
              {camCfg?.enabled ? 'CAMERA ENABLED' : 'CAMERA DISABLED'}
            </span>
            <span className="period-label">
              THRESHOLD: {Math.round((camCfg?.confidenceThreshold ?? 0.85) * 100)}%
            </span>
            <span className="period-label">
              RETENTION: {camCfg?.retentionDays ?? 30} DAYS
            </span>
          </div>
        </div>
      )}

      <div className="stat-grid">
        <StatCard label="NEEDS REVIEW" value={needsReviewCount} tone="amber" sub="Low confidence, unreadable, ambiguous, or unmatched" />
        <StatCard label="CAMERA AUTO-EXITS" value={autoClosedCount} tone="green" sub="Confident unique matches closed automatically" />
        <StatCard label="MANAGER CONFIRMED" value={confirmedCount} tone="blue" sub="Verified by Manager decision" />
        <StatCard label="TOTAL DETECTIONS" value={detections.length} tone="violet" sub="Stored audit records" />
      </div>

      <div className="driver-filter-row">
        <select className="text-input select-compact" value={reviewFilter} onChange={e => setReviewFilter(e.target.value)}>
          <option value="all">All review statuses</option>
          <option value="needs_review">Needs review</option>
          <option value="auto_closed">Auto-closed</option>
          <option value="confirmed">Manager confirmed</option>
          <option value="rejected">Rejected</option>
        </select>
        <select className="text-input select-compact" value={matchFilter} onChange={e => setMatchFilter(e.target.value)}>
          <option value="all">All match outcomes</option>
          <option value="matched_auto">Confident Match</option>
          <option value="low_confidence">Low Confidence</option>
          <option value="unreadable">Unreadable</option>
          <option value="ambiguous">Ambiguous</option>
          <option value="unmatched">Unmatched</option>
        </select>
      </div>

      {loading ? <LoadingState text="Loading camera detections…" /> : !detections.length ? (
        <div className="panel empty-panel">
          <h3>No camera detections recorded</h3>
          <p>Configure your lot’s exit camera in Settings and connect a Plate Recognizer key or signed ANPR webhook in backend/.env.</p>
        </div>
      ) : (
        <div className="detection-list">
          {detections.map(det => {
            const pct = Math.round((det.confidence || 0) * 100);
            const thrPct = Math.round((det.thresholdUsed || 0.85) * 100);
            const candidateList = det.suggestedSessionIds?.length ? det.suggestedSessionIds : activeSessions.filter(s => String(s.lotId) === String(det.lotId));
            const chosenId = selectedMatchByDet[det._id] ?? (det.suggestedSessionIds?.[0]?._id || '');

            return (
              <article key={det._id} className={`panel detection-card ${det.reviewStatus === 'needs_review' ? 'needs-review' : ''}`}>
                <div className="detection-header">
                  <div>
                    <div className="eyebrow">{det.lotNameSnapshot} · CAMERA {det.cameraId} · {formatDateTime(det.detectedAt)}</div>
                    <div className="detection-plate-row">
                      <strong className="plate-mono">{det.normalizedPlate || det.rawPlateText || 'UNREADABLE'}</strong>
                      <span className={`status-pill ${det.reviewStatus === 'needs_review' ? 'occupied' : det.reviewStatus === 'auto_closed' ? 'available' : 'reserved'}`}>
                        {MATCH_LABELS[det.matchResult] || det.matchResult}
                      </span>
                      <span className="period-label">{det.reviewStatus.replace('_', ' ').toUpperCase()}</span>
                    </div>
                  </div>
                  <div className="confidence-box">
                    <span>CONFIDENCE {pct}% (MIN {thrPct}%)</span>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${pct}%`, background: pct >= thrPct ? '#168a62' : '#c58c2c' }} />
                    </div>
                  </div>
                </div>

                {det.matchedSessionId && (
                  <p className="muted-copy">
                    Resolved session: <strong>{det.matchedSessionId.registration}</strong> in space <strong>{det.matchedSessionId.spaceLabelSnapshot}</strong>
                    {det.matchedSessionId.exitSource ? ` (${det.matchedSessionId.exitSource})` : ''}
                  </p>
                )}

                {det.reviewStatus === 'needs_review' && (
                  <div className="review-controls">
                    <select
                      className="text-input"
                      value={chosenId}
                      onChange={e => setSelectedMatchByDet(prev => ({ ...prev, [det._id]: e.target.value }))}
                    >
                      <option value="">Select active session in lot to match…</option>
                      {candidateList.map(s => (
                        <option key={s._id} value={s._id}>
                          {s.registration} · Space {s.spaceLabelSnapshot} ({s.vehicleType})
                        </option>
                      ))}
                    </select>
                    <input
                      className="text-input"
                      placeholder="Manager note (optional)"
                      value={noteByDet[det._id] || ''}
                      onChange={e => setNoteByDet(prev => ({ ...prev, [det._id]: e.target.value }))}
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busyId === det._id}
                      onClick={() => handleConfirm(det)}
                    >
                      Confirm exit
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={busyId === det._id}
                      onClick={() => handleReject(det)}
                    >
                      Reject
                    </button>
                  </div>
                )}

                {det.auditLog?.length > 0 && (
                  <div className="audit-list">
                    {det.auditLog.map((entry, idx) => (
                      <div key={idx} className="audit-item">
                        <span>{formatDateTime(entry.at)} · {entry.actorRole.toUpperCase()}</span>
                        <span>{entry.details}</span>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
