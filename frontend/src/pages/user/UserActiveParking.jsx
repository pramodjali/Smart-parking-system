import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../api/client.js';
import { LotMap } from '../../components/LotMap.jsx';
import { DisclaimerNote, ErrorBanner, LoadingState, SuccessBanner } from '../../components/StatCard.jsx';
import { formatDateTime, formatTime, vehicleTypeLabel } from '../../utils/plate.js';

export function UserActiveParking({ onGoBook, realtimeTick = 0 }) {
  const [activeSessions, setActiveSessions] = useState([]);
  const [lotMaps, setLotMaps] = useState({});
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const reqSeqRef = useRef(0);

  async function loadActive(silent = false) {
    const seq = ++reqSeqRef.current;
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/api/sessions/my');
      if (seq !== reqSeqRef.current) return;
      const active = (res.sessions || []).filter(s => s.status === 'active');
      setActiveSessions(active);

      const uniqueLotIds = [...new Set(active.map(s => String(s.lotId)))];
      const mapEntries = await Promise.all(
        uniqueLotIds.map(async id => {
          try {
            const data = await apiFetch(`/api/lots/${id}/spaces`);
            return [id, data];
          } catch {
            return [id, null];
          }
        })
      );
      if (seq !== reqSeqRef.current) return;
      setLotMaps(Object.fromEntries(mapEntries));
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setError(err.message);
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    loadActive(realtimeTick > 0);
  }, [realtimeTick]);

  async function handleCheckout(session) {
    setError('');
    setSuccess('');
    setBusyId(session._id);
    try {
      await apiFetch(`/api/sessions/${session._id}/checkout`, { method: 'POST' });
      setSuccess(`Checked out ${session.registration} from space ${session.spaceLabelSnapshot}.`);
      await loadActive();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">ACTIVE PARKING SESSION</div>
          <h1>My active <span>parking.</span></h1>
          <p className="page-subtitle">View your assigned space on the lot map and check out when leaving.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onGoBook}>
          + Request another space
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      {loading ? <LoadingState text="Loading your active sessions…" /> : !activeSessions.length ? (
        <div className="panel empty-panel">
          <h3>No active parking sessions</h3>
          <p>Request a parking space from the Availability tab to receive your nearest open bay.</p>
          <button type="button" className="btn btn-primary" onClick={onGoBook}>
            Find an open space
          </button>
        </div>
      ) : (
        <div className="active-session-stack">
          {activeSessions.map(session => {
            const lotInfo = lotMaps[String(session.lotId)];
            return (
              <div key={session._id} className="ops-layout">
                <article className="panel pass-panel">
                  <div className="pass-header">
                    <div>
                      <div className="eyebrow">{session.lotNameSnapshot}</div>
                      <h2>{session.registration}</h2>
                      <p className="muted-copy">
                        {vehicleTypeLabel(session.vehicleType)} · {session.fuelType} ({session.mileageKmPerL} km/L)
                      </p>
                    </div>
                    <span className="pass-slot-badge">{session.spaceLabelSnapshot}</span>
                  </div>

                  <div className="pass-meta">
                    <div><span>ENTRY TIME</span><b>{formatDateTime(session.enteredAt)}</b></div>
                    <div><span>ENTRANCE DISTANCE</span><b>{session.distanceMetersSnapshot} m</b></div>
                    <div><span>EST. DISTANCE SAVED</span><b>{session.distanceSavedKm} km</b></div>
                    <div><span>EST. CO₂ AVOIDED</span><b>{session.co2AvoidedKg} kg</b></div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-danger full-btn"
                    disabled={busyId === session._id}
                    onClick={() => handleCheckout(session)}
                  >
                    {busyId === session._id ? 'Checking out…' : `Check out & release ${session.spaceLabelSnapshot}`}
                  </button>
                </article>

                <article className="panel">
                  <div className="panel-heading">
                    <div>
                      <div className="eyebrow">ASSIGNED LOCATION ON LOT MAP</div>
                      <h2>Space {session.spaceLabelSnapshot}</h2>
                    </div>
                    {lastSyncedAt && <span className="period-label">SYNCED {formatTime(lastSyncedAt)}</span>}
                  </div>
                  {lotInfo ? (
                    <LotMap
                      lot={lotInfo.lot}
                      spaces={lotInfo.spaces}
                      role="user"
                      selectedSpaceId={session.spaceId}
                    />
                  ) : (
                    <div className="empty-box">Lot map preview unavailable.</div>
                  )}
                </article>
              </div>
            );
          })}
          <DisclaimerNote />
        </div>
      )}
    </div>
  );
}
