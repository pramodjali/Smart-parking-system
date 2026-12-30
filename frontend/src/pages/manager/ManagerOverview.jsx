import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client.js';
import { DisclaimerNote, ErrorBanner, LoadingState, StatCard } from '../../components/StatCard.jsx';
import { LotMap } from '../../components/LotMap.jsx';
import { formatTime, vehicleTypeLabel } from '../../utils/plate.js';

export function ManagerOverview({ lots, selectedLotId, onSelectLot, onNavigate, realtimeTick = 0 }) {
  const [analytics, setAnalytics] = useState(null);
  const [spaces, setSpaces] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const activeLot = lots.find(l => l._id === selectedLotId) || lots[0] || null;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!analytics) setLoading(true);
      setError('');
      try {
        const query = activeLot ? `?lotId=${activeLot._id}` : '';
        const [anaRes, spRes] = await Promise.all([
          apiFetch(`/api/analytics/manager${query}`),
          activeLot ? apiFetch(`/api/lots/${activeLot._id}/spaces`) : Promise.resolve({ spaces: [] })
        ]);
        if (!cancelled) {
          setAnalytics(anaRes);
          setSpaces(spRes.spaces || []);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [activeLot?._id, lots.length, realtimeTick]);

  if (loading) return <LoadingState text="Loading manager overview…" />;

  const counts = analytics?.spaceCounts || { total: 0, available: 0, occupied: 0, reserved: 0, maintenance: 0 };
  const impact = analytics?.impact || { fuelSavedL: 0, co2AvoidedKg: 0, distanceSavedKm: 0 };

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">MANAGER DASHBOARD</div>
          <h1>A clearer view of <span>every space.</span></h1>
          <p className="page-subtitle">Monitor owned lots, space availability, and estimated fuel &amp; CO₂ impact.</p>
        </div>
        <div className="heading-actions">
          {lots.length > 0 && (
            <select
              className="text-input select-compact"
              value={activeLot?._id || ''}
              onChange={e => onSelectLot(e.target.value)}
              aria-label="Select parking lot"
            >
              {lots.map(lot => (
                <option key={lot._id} value={lot._id}>{lot.name} ({lot.summary?.totalSpaces || 0} spaces)</option>
              ))}
            </select>
          )}
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('designer')}>
            + Lot setup &amp; designer
          </button>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {!lots.length ? (
        <div className="panel empty-panel">
          <h3>No parking lots yet</h3>
          <p>Create your first configurable parking lot in the Lot Designer (any number of spaces).</p>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('designer')}>
            Create parking lot
          </button>
        </div>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard
              label="LOT OCCUPANCY"
              value={`${analytics?.occupancyPct ?? 0}%`}
              sub={`${counts.occupied} occupied · ${counts.available} available · ${counts.reserved} reserved · ${counts.maintenance} maint`}
              progress={analytics?.occupancyPct ?? 0}
            />
            <StatCard
              label="VEHICLES ENTERED TODAY"
              value={analytics?.vehiclesToday ?? 0}
              sub={`${counts.total} total configured spaces`}
              tone="blue"
            />
            <StatCard
              label="EST. FUEL SAVED"
              value={impact.fuelSavedL.toFixed(2)}
              unit="L"
              pill="MODELED ESTIMATE"
              sub={`${impact.distanceSavedKm} km search distance saved`}
              tone="amber"
            />
            <StatCard
              label="EST. CO₂ AVOIDED"
              value={impact.co2AvoidedKg.toFixed(2)}
              unit="kg"
              pill="CALCULATED"
              sub="Based on fuel type & mileage"
              tone="violet"
            />
          </div>

          <div className="content-grid">
            <article className="panel">
              <div className="panel-heading">
                <div>
                  <div className="eyebrow">LIVE LOT STATUS</div>
                  <h2>{activeLot?.name} ({counts.total} spaces)</h2>
                </div>
                <button type="button" className="btn-link" onClick={() => onNavigate('operations')}>
                  Manage spaces →
                </button>
              </div>
              <LotMap
                lot={activeLot}
                spaces={spaces}
                role="manager"
                onSpaceClick={() => onNavigate('operations')}
              />
            </article>

            <article className="panel">
              <div className="panel-heading">
                <div>
                  <div className="eyebrow">RECENT ACTIVITY</div>
                  <h2>Arrivals &amp; exits</h2>
                </div>
                <button type="button" className="btn-link" onClick={() => onNavigate('records')}>
                  All records →
                </button>
              </div>
              {!analytics?.recentActivity?.length ? (
                <div className="empty-box">No parking sessions recorded yet.</div>
              ) : (
                <div className="activity-list">
                  {analytics.recentActivity.map(s => (
                    <div key={s._id} className="activity-row">
                      <span className={`activity-icon ${s.status === 'completed' ? 'exit' : ''}`}>
                        {s.status === 'completed' ? '↙' : '↗'}
                      </span>
                      <div className="activity-copy">
                        <b>{s.registration}</b>
                        <small>
                          {s.status === 'completed' ? 'Checked out from' : 'Parked at'} {s.spaceLabelSnapshot} · {vehicleTypeLabel(s.vehicleType)}
                        </small>
                      </div>
                      <span className="activity-time">
                        {formatTime(s.exitedAt || s.enteredAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </div>

          <DisclaimerNote text={analytics?.assumptions?.disclaimer} />
        </>
      )}
    </div>
  );
}
