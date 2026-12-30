import React, { useState } from 'react';
import { statusShort, vehicleTypeLabel, vehicleTypeShort } from '../utils/plate.js';

export function LotMap({
  lot,
  spaces,
  role = 'user',
  selectedSpaceId = null,
  onSpaceClick = null,
  emptyMessage = 'No parking spaces configured for this lot yet.'
}) {
  const [viewMode, setViewMode] = useState('grid');

  if (!lot) return null;

  const coordMap = new Map(spaces.map(sp => [`${sp.row}:${sp.col}`, sp]));
  const totalCells = lot.rows * lot.cols;

  return (
    <div className="lot-map-wrap">
      <div className="lot-map-toolbar">
        <div className="legend">
          <span><i className="legend-dot available" />Available (AVL)</span>
          <span><i className="legend-dot occupied" />Occupied (OCC)</span>
          <span><i className="legend-dot reserved" />Reserved (RES)</span>
          <span><i className="legend-dot maintenance" />Maintenance (MNT)</span>
          {role === 'user' && <span><i className="legend-dot mine" />Your Space (MINE)</span>}
        </div>
        <div className="view-toggle" role="group" aria-label="Lot display mode">
          <button
            type="button"
            className={`toggle-btn ${viewMode === 'grid' ? 'active' : ''}`}
            onClick={() => setViewMode('grid')}
          >
            Grid map
          </button>
          <button
            type="button"
            className={`toggle-btn ${viewMode === 'list' ? 'active' : ''}`}
            onClick={() => setViewMode('list')}
          >
            Text list
          </button>
        </div>
      </div>

      {!spaces.length ? (
        <div className="empty-box">{emptyMessage}</div>
      ) : viewMode === 'grid' ? (
        <div className="lot-grid-scroll">
          <div
            className="lot-grid"
            style={{ gridTemplateColumns: `repeat(${lot.cols}, minmax(66px, 1fr))` }}
            role="grid"
            aria-label={`${lot.name} parking layout`}
          >
            {Array.from({ length: totalCells }, (_, idx) => {
              const row = Math.floor(idx / lot.cols);
              const col = idx % lot.cols;
              const isEntrance = lot.entrance?.row === row && lot.entrance?.col === col;
              const space = coordMap.get(`${row}:${col}`);

              if (!space) {
                return (
                  <div
                    key={`${row}:${col}`}
                    className={`cell-empty ${isEntrance ? 'is-entrance' : ''}`}
                    title={isEntrance ? `Entrance: ${lot.entrance?.label || 'Main Gate'}` : `Row ${row + 1}, Col ${col + 1} (Lane / Open)`}
                  >
                    {isEntrance ? (
                      <>
                        <span className="gate-badge">GATE</span>
                        <small>{lot.entrance?.label || 'Entrance'}</small>
                      </>
                    ) : (
                      <span className="lane-mark">·</span>
                    )}
                  </div>
                );
              }

              const isMine = Boolean(space.isMine);
              const isSelected = selectedSpaceId && String(selectedSpaceId) === String(space._id);
              const stateCls = isMine ? 'mine' : space.status;
              const typeCls = `type-${space.vehicleType}`;
              const interactive = Boolean(onSpaceClick);
              const plateInfo = role === 'manager' && space.activeSession
                ? ` · ${space.activeSession.registration}`
                : '';

              return (
                <button
                  key={space._id}
                  type="button"
                  disabled={!interactive}
                  className={`slot-card ${stateCls} ${typeCls} ${isSelected ? 'selected' : ''} ${isEntrance ? 'near-gate' : ''}`}
                  onClick={() => onSpaceClick && onSpaceClick(space)}
                  title={`${space.label} · ${vehicleTypeLabel(space.vehicleType)} · ${space.status.toUpperCase()} · ${space.distanceMeters}m${plateInfo}`}
                  aria-label={`Space ${space.label}, ${vehicleTypeLabel(space.vehicleType)}, ${isMine ? 'Your active space' : space.status}, ${space.distanceMeters} meters from entrance`}
                >
                  <div className="slot-top">
                    <span className="slot-code">{space.label}</span>
                    <span className="slot-status-pill">{statusShort(space.status, isMine)}</span>
                  </div>
                  <div className="slot-mid">
                    <span className="slot-type-tag">{vehicleTypeShort(space.vehicleType)}</span>
                    <span className="slot-dist">{space.distanceMeters}m</span>
                  </div>
                  {isEntrance && <span className="gate-corner" title="Lot Entrance">GATE</span>}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Space</th>
                <th>Location</th>
                <th>Compatibility</th>
                <th>Distance</th>
                <th>Status</th>
                {role === 'manager' && <th>Active Vehicle</th>}
                {onSpaceClick && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {spaces.map(space => (
                <tr key={space._id}>
                  <td><strong>{space.label}</strong></td>
                  <td>Row {space.row + 1}, Col {space.col + 1}</td>
                  <td>{vehicleTypeLabel(space.vehicleType)}</td>
                  <td>{space.distanceMeters} m</td>
                  <td>
                    <span className={`status-pill ${space.isMine ? 'mine' : space.status}`}>
                      {space.isMine ? 'YOUR SPACE' : space.status.toUpperCase()}
                    </span>
                  </td>
                  {role === 'manager' && (
                    <td>{space.activeSession ? space.activeSession.registration : '—'}</td>
                  )}
                  {onSpaceClick && (
                    <td>
                      <button type="button" className="btn-link" onClick={() => onSpaceClick(space)}>
                        Select
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
