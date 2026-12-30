import React, { useEffect, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  AreaChart, Area, Legend
} from 'recharts';
import { apiFetch } from '../../api/client.js';
import { DisclaimerNote, ErrorBanner, LoadingState, StatCard } from '../../components/StatCard.jsx';

export function ManagerAnalytics({ lots, selectedLotId, onSelectLot, realtimeTick = 0 }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!data) setLoading(true);
      setError('');
      try {
        const qs = selectedLotId ? `?lotId=${selectedLotId}` : '';
        const res = await apiFetch(`/api/analytics/manager${qs}`);
        if (!cancelled) setData(res);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [selectedLotId, realtimeTick]);

  if (loading) return <LoadingState text="Calculating impact analytics…" />;

  const impact = data?.impact || {};
  const comparisonData = [
    {
      metric: 'Search Distance (km)',
      Traditional: impact.traditionalDistanceKm || 0,
      Smart: impact.smartDistanceKm || 0
    },
    {
      metric: 'Fuel Used (L)',
      Traditional: impact.traditionalFuelL || 0,
      Smart: impact.fuelUsedL || 0
    },
    {
      metric: 'CO₂ Emissions (kg)',
      Traditional: impact.traditionalCo2Kg || 0,
      Smart: impact.co2Kg || 0
    }
  ];

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">RESEARCH &amp; IMPACT ANALYTICS</div>
          <h1>Measure the <span>difference.</span></h1>
          <p className="page-subtitle">Traditional unguided search versus smart nearest-slot allocation estimates.</p>
        </div>
        <select
          className="text-input select-compact"
          value={selectedLotId || ''}
          onChange={e => onSelectLot(e.target.value)}
        >
          <option value="">All owned lots</option>
          {lots.map(l => <option key={l._id} value={l._id}>{l.name}</option>)}
        </select>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      <div className="stat-grid">
        <StatCard label="DISTANCE SAVED" value={(impact.distanceSavedKm || 0).toFixed(2)} unit="km" sub="Estimated search distance reduction" />
        <StatCard label="FUEL SAVED" value={(impact.fuelSavedL || 0).toFixed(2)} unit="L" tone="amber" sub="Distance saved ÷ entered mileage" />
        <StatCard label="CO₂ AVOIDED" value={(impact.co2AvoidedKg || 0).toFixed(2)} unit="kg" tone="violet" sub="Fuel saved × emission factor" />
        <StatCard label="AVG REDUCTION" value={`${impact.reductionPct ?? 0}%`} tone="blue" sub={`Across ${impact.totalSessions || 0} real sessions`} />
      </div>

      <div className="analytics-grid">
        <article className="panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">COMPARISON</div>
              <h2>Traditional vs. smart allocation (Estimates)</h2>
            </div>
          </div>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height={270}>
              <BarChart data={comparisonData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e9ede9" />
                <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#6c7971' }} />
                <YAxis tick={{ fontSize: 11, fill: '#6c7971' }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Traditional" fill="#d89b87" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Smart" fill="#198a62" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">TREND OVER TIME</div>
              <h2>Daily arrivals &amp; CO₂ avoided</h2>
            </div>
          </div>
          {!data?.dailyTrend?.length ? (
            <div className="empty-box">No session history yet to plot daily trends.</div>
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={270}>
                <AreaChart data={data.dailyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e9ede9" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#6c7971' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6c7971' }} />
                  <Tooltip />
                  <Legend />
                  <Area type="monotone" dataKey="arrivals" name="Arrivals" stroke="#4f89b8" fill="#dbeaf7" />
                  <Area type="monotone" dataKey="co2AvoidedKg" name="Est. CO₂ Avoided (kg)" stroke="#198a62" fill="#d9f1e4" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>
      </div>

      <DisclaimerNote text={data?.assumptions?.disclaimer} />
    </div>
  );
}
