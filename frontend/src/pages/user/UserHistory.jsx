import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client.js';
import { ErrorBanner, LoadingState } from '../../components/StatCard.jsx';
import { formatDateTime, vehicleTypeLabel, exitSourceLabel } from '../../utils/plate.js';

export function UserHistory({ onGoActive, onGoFind, realtimeTick = 0 }) {
  const [sessions, setSessions] = useState([]);
  const [filterStatus, setFilterStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!sessions.length && realtimeTick === 0) setLoading(true);
      setError('');
      try {
        const res = await apiFetch('/api/sessions/my');
        if (!cancelled) setSessions(res.sessions || []);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [realtimeTick]);

  if (loading) return <LoadingState text="Loading your parking history…" />;

  const q = search.trim().toLowerCase();
  const filtered = sessions.filter(s => {
    if (filterStatus !== 'all' && s.status !== filterStatus) return false;
    if (!q) return true;
    return `${s.registration} ${s.spaceLabelSnapshot} ${s.lotNameSnapshot}`.toLowerCase().includes(q);
  });

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">MY PARKING HISTORY</div>
          <h1>My previous <span>sessions.</span></h1>
          <p className="page-subtitle">Only your own parking sessions are listed here. Other drivers’ records remain private.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={onGoFind}>
          + Find parking
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      <div className="driver-filter-row">
        <input
          type="search"
          className="text-input"
          placeholder="Search your plate, lot, or space…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <select className="text-input select-compact" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="all">All my sessions</option>
          <option value="active">Active only</option>
          <option value="completed">Completed only</option>
        </select>
      </div>

      <article className="panel table-panel">
        <div className="panel-heading">
          <div>
            <div className="eyebrow">PERSONAL SESSION LOG</div>
            <h2>{filtered.length} session{filtered.length === 1 ? '' : 's'}</h2>
          </div>
        </div>

        {!filtered.length ? (
          <div className="empty-box">
            {sessions.length ? 'No sessions match your filter.' : 'You have not logged any parking sessions yet.'}
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Vehicle</th>
                  <th>Lot &amp; Space</th>
                  <th>Entry Time</th>
                  <th>Exit Time</th>
                  <th>Est. Search Distance</th>
                  <th>Status &amp; Exit Source</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(s => (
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
                    <td>{s.smartDistanceKm} km (saved {s.distanceSavedKm} km)</td>
                    <td>
                      <span className={`status-pill ${s.status === 'active' ? 'available' : 'completed'}`}>
                        {s.status.toUpperCase()}
                      </span>
                      {s.exitSource && <div className="sub-cell">{exitSourceLabel(s.exitSource)}</div>}
                    </td>
                    <td>
                      {s.status === 'active' ? (
                        <button type="button" className="btn-link" onClick={onGoActive}>
                          Manage exit →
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
