import React from 'react';

export function StatCard({ label, value, unit = '', sub = '', pill = '', tone = 'green', progress = null }) {
  return (
    <article className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <span className={`stat-dot ${tone}`} />
      </div>
      <div className="stat-value">
        <strong>{value}{unit ? <i> {unit}</i> : null}</strong>
        {pill ? <span className="pill positive">{pill}</span> : null}
      </div>
      {progress !== null && (
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </div>
      )}
      {sub ? <div className="stat-foot">{sub}</div> : null}
    </article>
  );
}

export function LoadingState({ text = 'Loading data…' }) {
  return (
    <div className="state-box loading" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div className="alert-banner error" role="alert">
      <span>{message}</span>
      {onDismiss && (
        <button type="button" className="alert-close" onClick={onDismiss} aria-label="Dismiss error">×</button>
      )}
    </div>
  );
}

export function SuccessBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div className="alert-banner success" role="status">
      <span>{message}</span>
      {onDismiss && (
        <button type="button" className="alert-close" onClick={onDismiss} aria-label="Dismiss notice">×</button>
      )}
    </div>
  );
}

export function DisclaimerNote({ text }) {
  return (
    <div className="method-banner">
      <span className="method-icon">ⓘ</span>
      <div>
        <strong>Estimated environmental metrics</strong>
        <p>{text || 'Fuel and CO₂ values are calculated estimates derived from modeled search distances, entered vehicle mileage, and documented fuel emission factors (petrol 2.31 kg/L, diesel 2.68 kg/L). Not direct tailpipe measurements.'}</p>
      </div>
    </div>
  );
}
