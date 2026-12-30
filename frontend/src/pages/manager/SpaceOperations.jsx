import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../api/client.js';
import { LotMap } from '../../components/LotMap.jsx';
import { ErrorBanner, LoadingState, SuccessBanner } from '../../components/StatCard.jsx';
import { normalizeAndValidatePlate, vehicleTypeLabel } from '../../utils/plate.js';

export function SpaceOperations({ lots, selectedLotId, onSelectLot, onChanged, realtimeTick = 0 }) {
  const [lot, setLot] = useState(null);
  const [spaces, setSpaces] = useState([]);
  const [selectedSpace, setSelectedSpace] = useState(null);
  const [reassignTargetId, setReassignTargetId] = useState('');

  // Walk-in vehicle form
  const [registration, setRegistration] = useState('');
  const [driverName, setDriverName] = useState('');
  const [vehicleType, setVehicleType] = useState('four');
  const [fuelType, setFuelType] = useState('petrol');
  const [mileageKmPerL, setMileageKmPerL] = useState(15);
  const [preferredSpaceId, setPreferredSpaceId] = useState('');

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const reqSeqRef = useRef(0);

  const activeLot = lots.find(l => l._id === selectedLotId) || lots[0] || null;

  async function refresh(silent = false) {
    const seq = ++reqSeqRef.current;
    if (!activeLot) {
      setLot(null);
      setSpaces([]);
      setSelectedSpace(null);
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    try {
      const res = await apiFetch(`/api/lots/${activeLot._id}/spaces`);
      if (seq !== reqSeqRef.current) return;
      const nextSpaces = res.spaces || [];
      setLot(res.lot);
      setSpaces(nextSpaces);
      setSelectedSpace(prev => (prev ? nextSpaces.find(s => s._id === prev._id) || null : null));
    } catch (err) {
      if (seq !== reqSeqRef.current) return;
      setError(err.message);
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    refresh(Boolean(lot && lot._id === activeLot?._id));
  }, [activeLot?._id, realtimeTick]);

  async function handleStatusChange(space, newStatus) {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await apiFetch(`/api/lots/${activeLot._id}/spaces/${space._id}`, {
        method: 'PATCH',
        body: { status: newStatus }
      });
      setSuccess(`Updated ${space.label} to ${newStatus}.`);
      await refresh();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckout(sessionId, reg) {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await apiFetch(`/api/sessions/${sessionId}/checkout`, { method: 'POST' });
      setSuccess(`Checked out ${reg}. Space is now available.`);
      await refresh();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleReassign(sessionId) {
    if (!reassignTargetId) return;
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await apiFetch(`/api/sessions/${sessionId}/reassign`, {
        method: 'PATCH',
        body: { targetSpaceId: reassignTargetId }
      });
      setSuccess('Vehicle reassigned to new space.');
      setReassignTargetId('');
      await refresh();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleWalkIn(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    const validPlate = normalizeAndValidatePlate(registration);
    if (!validPlate) {
      setError('Not valid: enter a valid plate (e.g. KA 03 MN 4521 or 23 BH 1234 AB).');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch('/api/sessions/walkin', {
        method: 'POST',
        body: {
          lotId: activeLot._id,
          registration: validPlate,
          driverName,
          vehicleType,
          fuelType,
          mileageKmPerL: Number(mileageKmPerL),
          preferredSpaceId: preferredSpaceId || undefined
        }
      });
      setSuccess(`Assigned ${res.session.registration} to space ${res.space.label}.`);
      setRegistration('');
      setDriverName('');
      setPreferredSpaceId('');
      await refresh();
      onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const availableSpaces = spaces.filter(s => s.status === 'available');

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">SPACE &amp; VEHICLE OPERATIONS</div>
          <h1>Live space <span>management.</span></h1>
          <p className="page-subtitle">Update space statuses, register walk-in arrivals, reassign spaces, and process exits.</p>
        </div>
        {lots.length > 0 && (
          <select
            className="text-input select-compact"
            value={activeLot?._id || ''}
            onChange={e => onSelectLot(e.target.value)}
          >
            {lots.map(l => <option key={l._id} value={l._id}>{l.name}</option>)}
          </select>
        )}
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      {loading ? <LoadingState text="Loading spaces…" /> : !activeLot ? (
        <div className="panel empty-box">Create a lot in Lot Designer first.</div>
      ) : (
        <div className="ops-layout">
          <article className="panel">
            <div className="panel-heading">
              <div>
                <div className="eyebrow">{lot?.name} · CLICK ANY SPACE TO OPERATE</div>
                <h2>Live parking map ({spaces.length} spaces)</h2>
              </div>
            </div>
            <LotMap
              lot={lot}
              spaces={spaces}
              role="manager"
              selectedSpaceId={selectedSpace?._id}
              onSpaceClick={sp => {
                setSelectedSpace(sp);
                if (sp.status === 'available') setPreferredSpaceId(sp._id);
              }}
            />
          </article>

          <div className="ops-side-col">
            <article className="panel">
              <div className="panel-heading">
                <div>
                  <div className="eyebrow">SELECTED SPACE</div>
                  <h2>{selectedSpace ? `${selectedSpace.label} (${selectedSpace.status.toUpperCase()})` : 'Select a space'}</h2>
                </div>
              </div>

              {!selectedSpace ? (
                <p className="muted-copy">Click any space on the map or list to inspect, change status, reassign, or check out.</p>
              ) : (
                <div className="space-detail-box">
                  <p className="muted-copy">
                    {vehicleTypeLabel(selectedSpace.vehicleType)} · {selectedSpace.distanceMeters}m from gate
                  </p>

                  {selectedSpace.status === 'occupied' && selectedSpace.activeSession ? (
                    <div className="active-veh-box">
                      <b>{selectedSpace.activeSession.registration}</b>
                      <small>
                        {selectedSpace.activeSession.driverNameSnapshot} · {selectedSpace.activeSession.fuelType} ({selectedSpace.activeSession.mileageKmPerL} km/L)
                      </small>
                      <div className="inline-group">
                        <select
                          className="text-input"
                          value={reassignTargetId}
                          onChange={e => setReassignTargetId(e.target.value)}
                        >
                          <option value="">Reassign to…</option>
                          {availableSpaces
                            .filter(s => s.vehicleType === 'any' || s.vehicleType === selectedSpace.activeSession.vehicleType)
                            .map(s => (
                              <option key={s._id} value={s._id}>{s.label} ({s.distanceMeters}m)</option>
                            ))}
                        </select>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={!reassignTargetId || busy}
                          onClick={() => handleReassign(selectedSpace.activeSession._id)}
                        >
                          Move
                        </button>
                      </div>
                      <button
                        type="button"
                        className="btn btn-danger full-btn"
                        disabled={busy}
                        onClick={() => handleCheckout(selectedSpace.activeSession._id, selectedSpace.activeSession.registration)}
                      >
                        Check out vehicle
                      </button>
                    </div>
                  ) : (
                    <div className="status-btn-row">
                      {['available', 'reserved', 'maintenance'].map(st => (
                        <button
                          key={st}
                          type="button"
                          disabled={busy || selectedSpace.status === st}
                          className={`btn ${selectedSpace.status === st ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => handleStatusChange(selectedSpace, st)}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </article>

            <article className="panel">
              <div className="panel-heading">
                <div>
                  <div className="eyebrow">WALK-IN ENTRY</div>
                  <h2>Register vehicle</h2>
                </div>
              </div>
              <form onSubmit={handleWalkIn}>
                <label className="field-label" htmlFor="wk-reg">REGISTRATION PLATE</label>
                <input id="wk-reg" className="text-input" placeholder="e.g. KA 03 MN 4521" value={registration} onChange={e => setRegistration(e.target.value)} required />

                <label className="field-label" htmlFor="wk-driver">DRIVER NAME (OPTIONAL)</label>
                <input id="wk-driver" className="text-input" placeholder="Walk-in Driver" value={driverName} onChange={e => setDriverName(e.target.value)} />

                <div className="form-row">
                  <div>
                    <label className="field-label" htmlFor="wk-type">VEHICLE</label>
                    <select id="wk-type" className="text-input" value={vehicleType} onChange={e => setVehicleType(e.target.value)}>
                      <option value="four">4-Wheeler</option>
                      <option value="two">2-Wheeler</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label" htmlFor="wk-fuel">FUEL</label>
                    <select id="wk-fuel" className="text-input" value={fuelType} onChange={e => setFuelType(e.target.value)}>
                      <option value="petrol">Petrol</option>
                      <option value="diesel">Diesel</option>
                    </select>
                  </div>
                </div>

                <div className="form-row">
                  <div>
                    <label className="field-label" htmlFor="wk-mil">MILEAGE (KM/L)</label>
                    <input id="wk-mil" type="number" min={1} max={150} step={0.5} className="text-input" value={mileageKmPerL} onChange={e => setMileageKmPerL(e.target.value)} required />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="wk-space">SPACE (OPTIONAL)</label>
                    <select id="wk-space" className="text-input" value={preferredSpaceId} onChange={e => setPreferredSpaceId(e.target.value)}>
                      <option value="">Nearest available</option>
                      {availableSpaces
                        .filter(s => s.vehicleType === 'any' || s.vehicleType === vehicleType)
                        .map(s => <option key={s._id} value={s._id}>{s.label} ({s.distanceMeters}m)</option>)}
                    </select>
                  </div>
                </div>

                <button type="submit" className="btn btn-primary full-btn" disabled={busy}>
                  {busy ? 'Assigning…' : 'Assign & park vehicle →'}
                </button>
              </form>
            </article>
          </div>
        </div>
      )}
    </div>
  );
}
