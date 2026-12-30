import React, { useEffect, useState } from 'react';
import { apiFetch, downloadCsvWithAuth } from '../../api/client.js';
import { DisclaimerNote, ErrorBanner, LoadingState, SuccessBanner } from '../../components/StatCard.jsx';
import { formatDateTime } from '../../utils/plate.js';

export function ExperimentLab({ lots }) {
  const [runs, setRuns] = useState([]);
  const [lotId, setLotId] = useState(lots[0]?._id || '');
  const [vehicleCount, setVehicleCount] = useState(50);
  const [occupancyPct, setOccupancyPct] = useState(50);
  const [avgMileageKmPerL, setAvgMileageKmPerL] = useState(15);
  const [fuelType, setFuelType] = useState('petrol');
  const [latestRun, setLatestRun] = useState(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function loadRuns() {
    setLoading(true);
    try {
      const res = await apiFetch('/api/simulations');
      setRuns(res.runs || []);
      if (!latestRun && res.runs?.length) setLatestRun(res.runs[0]);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRuns();
  }, []);

  async function handleRun(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setRunning(true);
    try {
      const res = await apiFetch('/api/simulations', {
        method: 'POST',
        body: {
          lotId: lotId || undefined,
          vehicleCount: Number(vehicleCount),
          occupancyPct: Number(occupancyPct),
          avgMileageKmPerL: Number(avgMileageKmPerL),
          fuelType
        }
      });
      setLatestRun(res.run);
      setRuns(prev => [res.run, ...prev]);
      setSuccess('Simulation completed and saved separately from real parking records.');
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  }

  async function handleExport() {
    setError('');
    try {
      await downloadCsvWithAuth('/api/simulations?format=csv', 'ecopark-simulation-runs.csv');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">SIMULATION &amp; METHODOLOGY</div>
          <h1>Experiment <span>lab.</span></h1>
          <p className="page-subtitle">Test occupancy scenarios (25%, 50%, 75%, 90%) without affecting real parking sessions.</p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={handleExport}>
          ↓ Export simulations CSV
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      <div className="experiment-layout">
        <article className="panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">SCENARIO PARAMETERS</div>
              <h2>Configure simulation</h2>
            </div>
          </div>

          <form onSubmit={handleRun}>
            <label className="field-label" htmlFor="sim-lot">LOT MODEL REFERENCE</label>
            <select id="sim-lot" className="text-input" value={lotId} onChange={e => setLotId(e.target.value)}>
              <option value="">Standard baseline model</option>
              {lots.map(l => (
                <option key={l._id} value={l._id}>{l.name} ({l.summary?.totalSpaces || 0} spaces)</option>
              ))}
            </select>

            <label className="field-label" htmlFor="sim-vehicles">VEHICLES TO SIMULATE ({vehicleCount})</label>
            <input id="sim-vehicles" type="range" min={10} max={300} step={10} value={vehicleCount} onChange={e => setVehicleCount(Number(e.target.value))} className="range-input" />

            <label className="field-label">OCCUPANCY LEVEL ({occupancyPct}%)</label>
            <div className="occupancy-options">
              {[25, 50, 75, 90].map(pct => (
                <button
                  key={pct}
                  type="button"
                  className={`occupancy-option ${occupancyPct === pct ? 'selected' : ''}`}
                  onClick={() => setOccupancyPct(pct)}
                >
                  {pct}%
                </button>
              ))}
            </div>

            <div className="form-row">
              <div>
                <label className="field-label" htmlFor="sim-fuel">ASSUMED FUEL</label>
                <select id="sim-fuel" className="text-input" value={fuelType} onChange={e => setFuelType(e.target.value)}>
                  <option value="petrol">Petrol (2.31 kg/L)</option>
                  <option value="diesel">Diesel (2.68 kg/L)</option>
                </select>
              </div>
              <div>
                <label className="field-label" htmlFor="sim-mil">AVG MILEAGE (KM/L)</label>
                <input id="sim-mil" type="number" min={1} max={100} className="text-input" value={avgMileageKmPerL} onChange={e => setAvgMileageKmPerL(e.target.value)} />
              </div>
            </div>

            <button type="submit" className="btn btn-primary full-btn" disabled={running}>
              {running ? 'Running simulation…' : '▶ Run & save simulation'}
            </button>
          </form>
        </article>

        <article className="panel">
          <div className="panel-heading">
            <div>
              <div className="eyebrow">SIMULATION OUTPUT</div>
              <h2>{latestRun ? `${latestRun.vehicleCount} vehicles · ${latestRun.occupancyPct}% occupancy (${latestRun.lotNameSnapshot})` : 'No run selected'}</h2>
            </div>
            {latestRun && <span className="period-label">ESTIMATE</span>}
          </div>

          {!latestRun ? (
            <div className="empty-box">Configure parameters and click Run simulation.</div>
          ) : (
            <div className="sim-results">
              <div className="results-summary">
                <div className="result-tile">
                  <span>EST. FUEL SAVED</span>
                  <b>{latestRun.results.fuelSavedL.toFixed(2)} L</b>
                </div>
                <div className="result-tile">
                  <span>EST. CO₂ AVOIDED</span>
                  <b>{latestRun.results.co2AvoidedKg.toFixed(2)} kg</b>
                </div>
                <div className="result-tile">
                  <span>SEARCH REDUCTION</span>
                  <b>{latestRun.results.reductionPct}%</b>
                </div>
              </div>

              <div className="assumption-box">
                <strong>Stored simulation assumptions</strong>
                <p>
                  Lot capacity: {latestRun.assumptions.lotCapacity} spaces · Mileage: {latestRun.assumptions.avgMileageKmPerL} km/L · Fuel: {latestRun.assumptions.fuelType} ({latestRun.assumptions.emissionFactorKgPerL} kg CO₂/L).
                  <br />Smart model: {latestRun.assumptions.smartDistanceModel}. Traditional model: {latestRun.assumptions.traditionalDistanceModel}.
                </p>
              </div>
            </div>
          )}
        </article>
      </div>

      <article className="panel table-panel">
        <div className="panel-heading">
          <div>
            <div className="eyebrow">SAVED SIMULATION RUNS</div>
            <h2>Experiment history ({runs.length})</h2>
          </div>
        </div>
        {loading ? <LoadingState text="Loading simulations…" /> : !runs.length ? (
          <div className="empty-box">No simulation runs saved yet.</div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Lot Reference</th>
                  <th>Vehicles</th>
                  <th>Occupancy</th>
                  <th>Avg Search (Trad vs Smart)</th>
                  <th>Fuel Saved</th>
                  <th>CO₂ Avoided</th>
                </tr>
              </thead>
              <tbody>
                {runs.map(r => (
                  <tr key={r._id} onClick={() => setLatestRun(r)} className="clickable-row">
                    <td>{formatDateTime(r.createdAt)}</td>
                    <td>{r.lotNameSnapshot} ({r.assumptions.lotCapacity} cap)</td>
                    <td>{r.vehicleCount}</td>
                    <td>{r.occupancyPct}%</td>
                    <td>{r.results.traditionalAvgDistanceKm} km vs {r.results.smartAvgDistanceKm} km ({r.results.reductionPct}%)</td>
                    <td>{r.results.fuelSavedL.toFixed(2)} L</td>
                    <td>{r.results.co2AvoidedKg.toFixed(2)} kg</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>

      <DisclaimerNote />
    </div>
  );
}
