import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../api/client.js';
import { LotMap } from '../../components/LotMap.jsx';
import { ErrorBanner, LoadingState, StatCard, SuccessBanner } from '../../components/StatCard.jsx';
import { normalizeAndValidatePlate, formatTime } from '../../utils/plate.js';

const SYNC_REASON_LABELS = {
  'lot-created': 'New parking lot added',
  'lot-updated': 'Lot details updated',
  'layout-saved': 'Parking layout updated',
  'space-added': 'New parking space added',
  'space-updated': 'Space status updated',
  'space-deleted': 'Parking space removed',
  'walkin-entry': 'Space occupied by walk-in arrival',
  'driver-entry': 'Space reserved by driver',
  'space-reassigned': 'Vehicle reassigned to another space',
  checkout: 'Space freed after checkout',
  'camera-auto-exit': 'Space freed by exit camera',
  'manager-confirmed-exit': 'Space freed by manager confirmation'
};

export function UserAvailability({ lots, selectedLotId, onSelectLot, onSessionCreated, realtimeTick = 0, lastSyncEvent = null }) {
  const [lot, setLot] = useState(null);
  const [spaces, setSpaces] = useState([]);
  const [registration, setRegistration] = useState('');
  const [vehicleType, setVehicleType] = useState('four');
  const [fuelType, setFuelType] = useState('petrol');
  const [mileageKmPerL, setMileageKmPerL] = useState(15);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [liveNotice, setLiveNotice] = useState('');

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const reqSeqRef = useRef(0);
  const lastEventIdRef = useRef('');

  const activeLot = lots.find(l => l._id === selectedLotId) || lots[0] || null;

  async function loadAvailability(silent = false) {
    const seq = ++reqSeqRef.current;
    if (!activeLot) {
      setLot(null);
      setSpaces([]);
      setError('');
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/api/lots/${activeLot._id}/spaces`);
      if (seq !== reqSeqRef.current) return;
      setLot(res.lot);
      setSpaces(res.spaces || []);
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      // Avoid flashing 404 when a lot was just deactivated or deleted by the Manager
      if (err.status === 404) {
        setLot(null);
        setSpaces([]);
        setError('');
      } else {
        setError(err.message);
      }
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    loadAvailability(Boolean(lot && lot._id === activeLot?._id));
  }, [activeLot?._id, realtimeTick]);

  // Show a brief live-sync confirmation when the Manager updates the lot the driver is viewing
  useEffect(() => {
    if (!lastSyncEvent || !activeLot || lastSyncEvent.lotId !== activeLot._id) return;
    const key = lastSyncEvent.eventId || `${lastSyncEvent.reason}:${lastSyncEvent.at}`;
    if (lastEventIdRef.current === key) return;
    lastEventIdRef.current = key;

    const label = SYNC_REASON_LABELS[lastSyncEvent.reason];
    if (!label) return;
    setLiveNotice(`${label} · ${formatTime(lastSyncEvent.at || Date.now())}`);
    const timer = setTimeout(() => setLiveNotice(''), 4500);
    return () => clearTimeout(timer);
  }, [lastSyncEvent, activeLot?._id]);

  async function handleRequestParking(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    const validPlate = normalizeAndValidatePlate(registration);
    if (!validPlate) {
      setError('Not valid: enter a valid number plate (e.g. KA 03 MN 4521 or 23 BH 1234 AB).');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch('/api/sessions/request', {
        method: 'POST',
        body: {
          lotId: activeLot._id,
          registration: validPlate,
          vehicleType,
          fuelType,
          mileageKmPerL: Number(mileageKmPerL)
        }
      });
      setSuccess(`Assigned nearest suitable space ${res.space.label} (${res.space.distanceMeters}m from entrance).`);
      setRegistration('');
      await loadAvailability();
      onSessionCreated(res.session);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const availableSpaces = spaces.filter(s => s.status === 'available');
  const openFour = availableSpaces.filter(s => s.vehicleType === 'four' || s.vehicleType === 'any').length;
  const openTwo = availableSpaces.filter(s => s.vehicleType === 'two' || s.vehicleType === 'any').length;
  const myActive = spaces.filter(s => s.isMine);

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">DRIVER AVAILABILITY &amp; BOOKING</div>
          <h1>Find an open <span>parking space.</span></h1>
          <p className="page-subtitle">Check open spaces by vehicle type and receive the nearest suitable bay automatically.</p>
        </div>
        {lots.length > 0 && (
          <select
            className="text-input select-compact"
            value={activeLot?._id || ''}
            onChange={e => onSelectLot(e.target.value)}
            aria-label="Select parking lot"
          >
            {lots.map(l => (
              <option key={l._id} value={l._id}>{l.name} ({l.summary?.available || 0} open)</option>
            ))}
          </select>
        )}
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      {liveNotice && (
        <div className="alert-banner success" role="status">
          <span><strong>Live update:</strong> {liveNotice}</span>
          <button type="button" className="alert-close" onClick={() => setLiveNotice('')} aria-label="Dismiss live update notice">×</button>
        </div>
      )}

      {lastSyncEvent?.lotId && activeLot && lastSyncEvent.lotId !== activeLot._id && lots.some(l => l._id === lastSyncEvent.lotId) && (
        <div className="alert-banner success" role="status">
          <span>
            Another lot (<strong>{lots.find(l => l._id === lastSyncEvent.lotId)?.name}</strong>) was just updated by its Manager.
          </span>
          <button type="button" className="btn-link" onClick={() => onSelectLot(lastSyncEvent.lotId)}>
            Switch to view →
          </button>
        </div>
      )}

      {lots.length > 0 && (
        <div className="live-lot-strip" role="tablist" aria-label="Live availability by lot">
          {lots.map(l => {
            const isSelected = activeLot?._id === l._id;
            const isRecentlyUpdated = lastSyncEvent?.lotId === l._id;
            const avail = l.summary?.available || 0;
            const total = l.summary?.totalSpaces || 0;
            const fourOpen = (l.summary?.availableFour || 0) + (l.summary?.availableAny || 0);
            const twoOpen = (l.summary?.availableTwo || 0) + (l.summary?.availableAny || 0);
            return (
              <button
                key={l._id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`live-lot-chip ${isSelected ? 'active' : ''} ${isRecentlyUpdated ? 'updated' : ''}`}
                onClick={() => onSelectLot(l._id)}
              >
                <div className="live-lot-chip-top">
                  <strong>{l.name}</strong>
                  <span className={`live-lot-count ${avail > 0 ? 'open' : 'full'}`}>
                    {avail}/{total} OPEN
                  </span>
                </div>
                <small>4W: {fourOpen} · 2W: {twoOpen}</small>
              </button>
            );
          })}
        </div>
      )}

      {loading ? <LoadingState text="Checking lot availability…" /> : !activeLot ? (
        <div className="panel empty-box">No active parking lots are currently available.</div>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard label="TOTAL OPEN" value={availableSpaces.length} sub={`out of ${spaces.length} configured spaces`} progress={spaces.length ? Math.round((availableSpaces.length / spaces.length) * 100) : 0} />
            <StatCard label="4-WHEELER COMPATIBLE" value={openFour} tone="blue" sub="Includes 4W & compatible (ANY) bays" />
            <StatCard label="2-WHEELER COMPATIBLE" value={openTwo} tone="amber" sub="Includes 2W & compatible (ANY) bays" />
            <StatCard label="MY ACTIVE SPACE" value={myActive.length ? myActive.map(s => s.label).join(', ') : '—'} tone="violet" sub={myActive.length ? 'Highlighted on lot map' : 'No active session in this lot'} />
          </div>

          <div className="ops-layout">
            <article className="panel">
              <div className="panel-heading">
                <div>
                  <div className="eyebrow">{lot?.name} · OTHER DRIVERS' PLATES HIDDEN</div>
                  <h2>Lot availability map</h2>
                </div>
                {lastSyncedAt && <span className="period-label">SYNCED {formatTime(lastSyncedAt)}</span>}
              </div>
              <LotMap lot={lot} spaces={spaces} role="user" />
            </article>

            <article className="panel">
              <div className="panel-heading">
                <div>
                  <div className="eyebrow">SMART ALLOCATION</div>
                  <h2>Request parking space</h2>
                </div>
              </div>
              <p className="muted-copy">
                EcoPark assigns the nearest open space compatible with your vehicle type from {lot?.entrance?.label || 'the entrance'}.
              </p>

              <form onSubmit={handleRequestParking}>
                <label className="field-label" htmlFor="user-reg">VEHICLE REGISTRATION</label>
                <input
                  id="user-reg"
                  className="text-input"
                  placeholder="e.g. KA 03 MN 4521"
                  value={registration}
                  onChange={e => setRegistration(e.target.value)}
                  maxLength={16}
                  required
                />

                <div className="form-row">
                  <div>
                    <label className="field-label" htmlFor="user-vtype">VEHICLE TYPE</label>
                    <select id="user-vtype" className="text-input" value={vehicleType} onChange={e => setVehicleType(e.target.value)}>
                      <option value="four">Four-wheeler</option>
                      <option value="two">Two-wheeler</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label" htmlFor="user-ftype">FUEL TYPE</label>
                    <select id="user-ftype" className="text-input" value={fuelType} onChange={e => setFuelType(e.target.value)}>
                      <option value="petrol">Petrol</option>
                      <option value="diesel">Diesel</option>
                    </select>
                  </div>
                </div>

                <label className="field-label" htmlFor="user-mil">AVERAGE MILEAGE (KM/L)</label>
                <input
                  id="user-mil"
                  type="number"
                  min={1}
                  max={150}
                  step={0.5}
                  className="text-input"
                  value={mileageKmPerL}
                  onChange={e => setMileageKmPerL(e.target.value)}
                  required
                />

                <button type="submit" className="btn btn-primary full-btn" disabled={submitting}>
                  {submitting ? 'Finding nearest space…' : 'Find & reserve nearest space →'}
                </button>
              </form>
            </article>
          </div>
        </>
      )}
    </div>
  );
}
