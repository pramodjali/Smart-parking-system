import React, { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from 'recharts';
import { apiFetch } from '../../api/client.js';
import { DisclaimerNote, ErrorBanner, LoadingState, StatCard } from '../../components/StatCard.jsx';

export function UserImpact({ realtimeTick = 0 }) {
  const [impact, setImpact] = useState(null);
  const [disclaimer, setDisclaimer] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!impact) setLoading(true);
      setError('');
      try {
        const res = await apiFetch('/api/analytics/user');
        if (!cancelled) {
          setImpact(res.impact || {});
          setDisclaimer(res.assumptions?.disclaimer || '');
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [realtimeTick]);

  if (loading) return <LoadingState text="Calculating your personal eco-impact…" />;

  const chartData = [
    {
      name: 'Search Distance (km)',
      Traditional: impact?.traditionalDistanceKm || 0,
      Smart: impact?.smartDistanceKm || 0
    },
    {
      name: 'Fuel Used (L)',
      Traditional: impact?.traditionalFuelL || 0,
      Smart: impact?.fuelUsedL || 0
    },
    {
      name: 'CO₂ (kg)',
      Traditional: impact?.traditionalCo2Kg || 0,
      Smart: impact?.co2Kg || 0
    }
  ];

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">PERSONAL ENVIRONMENTAL IMPACT</div>
          <h1>My estimated <span>eco-impact.</span></h1>
          <p className="page-subtitle">Personal fuel and CO₂ savings estimated solely from your own parking sessions.</p>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      <div className="stat-grid">
        <StatCard label="MY TRIPS" value={impact?.totalSessions || 0} tone="blue" sub={`${impact?.activeSessions || 0} active now`} />
        <StatCard label="DISTANCE SAVED" value={(impact?.distanceSavedKm || 0).toFixed(2)} unit="km" sub={`${impact?.reductionPct || 0}% avg search reduction`} />
        <StatCard label="EST. FUEL SAVED" value={(impact?.fuelSavedL || 0).toFixed(2)} unit="L" tone="amber" pill="ESTIMATE" sub="Distance saved ÷ your mileage" />
        <StatCard label="EST. CO₂ AVOIDED" value={(impact?.co2AvoidedKg || 0).toFixed(2)} unit="kg" tone="violet" pill="ESTIMATE" sub="Based on your fuel type" />
      </div>

      <div className="analytics-grid">
        <article className="panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">SMART VS. TRADITIONAL SEARCH</div>
              <h2>Personal impact comparison</h2>
            </div>
          </div>
          {!impact?.totalSessions ? (
            <div className="empty-box">Park a vehicle in Find Parking to see your personal impact chart.</div>
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e9ede9" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6c7971' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#6c7971' }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="Traditional" fill="#d89b87" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Smart" fill="#198a62" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">HOW IT IS ESTIMATED</div>
              <h2>Methodology &amp; assumptions</h2>
            </div>
          </div>
          <div className="help-list">
            <div>
              <b>1. Search distance</b>
              <p>Smart distance uses the modeled distance from the lot’s entrance to your assigned bay. Traditional distance is an illustrative baseline that scales with lot crowding.</p>
            </div>
            <div>
              <b>2. Fuel consumption</b>
              <p><code>Fuel (L) = Search distance (km) ÷ Your vehicle mileage (km/L)</code></p>
            </div>
            <div>
              <b>3. Estimated CO₂ impact</b>
              <p><code>CO₂ (kg) = Fuel (L) × Emission factor</code> (Petrol: <code>2.31 kg/L</code>, Diesel: <code>2.68 kg/L</code>).</p>
            </div>
          </div>
        </article>
      </div>

      <DisclaimerNote text={disclaimer} />
    </div>
  );
}
