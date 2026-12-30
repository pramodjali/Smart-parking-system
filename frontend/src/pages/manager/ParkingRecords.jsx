import React, { useEffect, useState } from 'react';
import { apiFetch, downloadCsvWithAuth } from '../../api/client.js';
import { ErrorBanner, LoadingState, SuccessBanner } from '../../components/StatCard.jsx';
import { formatDateTime, vehicleTypeLabel, exitSourceLabel } from '../../utils/plate.js';

export function ParkingRecords({ lots, realtimeTick = 0 }) {
  const [sessions, setSessions] = useState([]);
  const [lotId, setLotId] = useState('');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  function buildQuery(extra = {}) {
    const params = new URLSearchParams();
    if (lotId) params.set('lotId', lotId);
    if (status !== 'all') params.set('status', status);
    if (search.trim()) params.set('search', search.trim());
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    Object.entries(extra).forEach(([k, v]) => params.set(k, v));
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  }

  async function loadRecords(silent = false) {
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/api/sessions${buildQuery()}`);
      setSessions(res.sessions || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRecords(realtimeTick > 0);
  }, [lotId, status, fromDate, toDate, realtimeTick]);

  async function handleCheckout(sessionId, reg) {
    setError('');
    setSuccess('');
    try {
      await apiFetch(`/api/sessions/${sessionId}/checkout`, { method: 'POST' });
      setSuccess(`Checked out ${reg}.`);
      await loadRecords();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleExport() {
    setError('');
    try {
      await downloadCsvWithAuth(`/api/sessions${buildQuery({ format: 'csv' })}`, 'ecopark-parking-records.csv');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">PARKING RECORDS</div>
          <h1>Session <span>history.</span></h1>
          <p className="page-subtitle">Filter sessions across your lots by date, vehicle, or status. Historical records persist after layout edits.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={handleExport}>
          ↓ Export CSV
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      <div className="filter-bar">
        <input
          type="search"
          className="text-input"
          placeholder="Search registration, space, or driver…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && loadRecords()}
        />
        <select className="text-input" value={lotId} onChange={e => setLotId(e.target.value)}>
          <option value="">All owned lots</option>
          {lots.map(l => <option key={l._id} value={l._id}>{l.name}</option>)}
        </select>
        <select className="text-input" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="completed">Completed</option>
        </select>
        <input type="date" className="text-input" value={fromDate} onChange={e => setFromDate(e.target.value)} aria-label="From date" />
        <input type="date" className="text-input" value={toDate} onChange={e => setToDate(e.target.value)} aria-label="To date" />
        <button type="button" className="btn btn-primary" onClick={loadRecords}>Filter</button>
      </div>

      <article className="panel table-panel">
        {loading ? <LoadingState text="Loading parking records…" /> : !sessions.length ? (
          <div className="empty-box">No matching parking sessions found.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Vehicle</th>
                  <th>Lot &amp; Space</th>
                  <th>Arrival</th>
                  <th>Exit</th>
                  <th>Est. Search</th>
                  <th>Est. CO₂ Avoided</th>
                  <th>Status</th>
                  <th>Exit Source</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map(s => (
                  <tr key={s._id}>
                    <td>
                      <strong>{s.registration}</strong>
                      <div className="sub-cell">{vehicleTypeLabel(s.vehicleType)} · {s.fuelType} ({s.mileageKmPerL} km/L)</div>
                    </td>
                    <td>
                      <strong>{s.spaceLabelSnapshot}</strong>
                      <div className="sub-cell">{s.lotNameSnapshot}</div>
                    </td>
                    <td>{formatDateTime(s.enteredAt)}</td>
                    <td>{s.exitedAt ? formatDateTime(s.exitedAt) : '—'}</td>
                    <td>{s.smartDistanceKm} km (vs {s.traditionalDistanceKm} km)</td>
                    <td>{s.co2AvoidedKg} kg</td>
                    <td>
                      <span className={`status-pill ${s.status === 'active' ? 'available' : 'completed'}`}>
                        {s.status.toUpperCase()}
                      </span>
                    </td>
                    <td>{exitSourceLabel(s.exitSource)}</td>
                    <td>
                      {s.status === 'active' ? (
                        <button type="button" className="btn-link" onClick={() => handleCheckout(s._id, s.registration)}>
                          Check out
                        </button>
                      ) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </div>
  );
}
