import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client.js';
import { ErrorBanner, LoadingState, SuccessBanner } from '../../components/StatCard.jsx';
import { computeDraftDistanceMeters } from '../../utils/layoutHelpers.js';

export function LotSetupAndDesigner({ lots, selectedLotId, onSelectLot, onLotsChanged, realtimeTick = 0 }) {
  const [mode, setMode] = useState(lots.length ? 'edit' : 'create');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [rows, setRows] = useState(4);
  const [cols, setCols] = useState(6);
  const [entranceRow, setEntranceRow] = useState(0);
  const [entranceCol, setEntranceCol] = useState(0);
  const [entranceLabel, setEntranceLabel] = useState('Main Gate');
  const [baseMeters, setBaseMeters] = useState(16);
  const [rowStepMeters, setRowStepMeters] = useState(16);
  const [colStepMeters, setColStepMeters] = useState(6);

  const [spaces, setSpaces] = useState([]);
  const [selectedCoord, setSelectedCoord] = useState(null);
  const [toolMode, setToolMode] = useState('select'); // 'select' | 'move' | 'set-entrance'
  const [genCount, setGenCount] = useState(12);
  const [genTwo, setGenTwo] = useState(3);
  const [genAny, setGenAny] = useState(2);

  // Space inspector fields
  const [editLabel, setEditLabel] = useState('');
  const [editType, setEditType] = useState('four');
  const [editStatus, setEditStatus] = useState('available');

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [remoteChanged, setRemoteChanged] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const activeLot = lots.find(l => l._id === selectedLotId) || lots[0] || null;

  async function reloadSavedLot(targetId = activeLot?._id, silent = false) {
    if (!targetId) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await apiFetch(`/api/lots/${targetId}/spaces`);
      const l = res.lot;
      setName(l.name);
      setDescription(l.description || '');
      setRows(l.rows);
      setCols(l.cols);
      setEntranceRow(l.entrance?.row ?? 0);
      setEntranceCol(l.entrance?.col ?? 0);
      setEntranceLabel(l.entrance?.label || 'Main Gate');
      setBaseMeters(l.baseMeters ?? 18);
      setRowStepMeters(l.rowStepMeters ?? 16);
      setColStepMeters(l.colStepMeters ?? 6);
      setSpaces(res.spaces || []);
      if (!silent) setSelectedCoord(null);
      setIsDirty(false);
      setRemoteChanged(false);
    } catch (err) {
      setError(err.message);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    if (mode === 'create' || !activeLot) return;
    reloadSavedLot(activeLot._id, false);
  }, [mode, activeLot?._id]);

  // Keep designer synced with live occupancy/layout updates when manager has no unsaved edits
  useEffect(() => {
    if (realtimeTick === 0 || mode === 'create' || !activeLot || saving) return;
    if (isDirty) {
      setRemoteChanged(true);
      return;
    }
    reloadSavedLot(activeLot._id, true);
  }, [realtimeTick]);

  function startNewLot() {
    setMode('create');
    setName('New EcoPark Lot');
    setDescription('');
    setRows(4);
    setCols(6);
    setEntranceRow(0);
    setEntranceCol(0);
    setEntranceLabel('Main Entrance');
    setBaseMeters(16);
    setRowStepMeters(16);
    setColStepMeters(6);
    setSpaces([]);
    setSelectedCoord(null);
    setIsDirty(false);
    setRemoteChanged(false);
    setError('');
    setSuccess('');
  }

  function nextAvailableLabel(list) {
    const used = new Set(list.map(s => s.label.toUpperCase()));
    let num = list.length + 1;
    while (used.has(`S${String(num).padStart(2, '0')}`)) num += 1;
    return `S${String(num).padStart(2, '0')}`;
  }

  function handleGenerateSpaces() {
    setError('');
    const maxCells = rows * cols;
    const count = Math.min(maxCells, Math.max(1, Number(genCount) || 1));
    const safeAny = Math.min(count, Math.max(0, Number(genAny) || 0));
    const safeTwo = Math.min(count - safeAny, Math.max(0, Number(genTwo) || 0));

    // Preserve currently occupied spaces so manager doesn't lose active sessions
    const occupied = spaces.filter(s => s.status === 'occupied');
    const occupiedCoords = new Set(occupied.map(s => `${s.row}:${s.col}`));
    const result = [...occupied];

    let needed = Math.max(0, count - occupied.length);
    let idx = 0;
    while (needed > 0 && idx < maxCells) {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      idx += 1;
      if (occupiedCoords.has(`${r}:${c}`)) continue;
      let vType = 'four';
      const createdIdx = result.length - occupied.length;
      if (createdIdx < safeAny) vType = 'any';
      else if (createdIdx < safeAny + safeTwo) vType = 'two';
      result.push({
        label: nextAvailableLabel(result),
        row: r,
        col: c,
        vehicleType: vType,
        status: 'available'
      });
      needed -= 1;
    }
    setSpaces(result);
    setSelectedCoord(null);
    setIsDirty(true);
    setSuccess(`Generated ${result.length} spaces in the ${rows}×${cols} draft. Click "Save lot" to persist.`);
  }

  const spaceAtCoord = (r, c) => spaces.find(s => s.row === r && s.col === c);

  function handleCellClick(r, c) {
    setError('');
    if (toolMode === 'set-entrance') {
      setEntranceRow(r);
      setEntranceCol(c);
      setToolMode('select');
      setIsDirty(true);
      setSuccess(`Entrance moved to Row ${r + 1}, Col ${c + 1}.`);
      return;
    }

    const existing = spaceAtCoord(r, c);
    if (toolMode === 'move' && selectedCoord) {
      if (existing) {
        setError('Choose an empty cell to move the selected space into.');
        return;
      }
      setSpaces(prev =>
        prev.map(sp =>
          sp.row === selectedCoord.row && sp.col === selectedCoord.col
            ? { ...sp, row: r, col: c }
            : sp
        )
      );
      setSelectedCoord({ row: r, col: c });
      setToolMode('select');
      setIsDirty(true);
      return;
    }

    setSelectedCoord({ row: r, col: c });
    if (existing) {
      setEditLabel(existing.label);
      setEditType(existing.vehicleType);
      setEditStatus(existing.status);
    } else {
      setEditLabel(nextAvailableLabel(spaces));
      setEditType('four');
      setEditStatus('available');
    }
  }

  const selectedSpace = selectedCoord ? spaceAtCoord(selectedCoord.row, selectedCoord.col) : null;

  function handleAddOrUpdateSpace(e) {
    e.preventDefault();
    if (!selectedCoord) return;
    setError('');
    const label = editLabel.trim().toUpperCase();
    if (!label) {
      setError('Space label is required.');
      return;
    }
    const duplicate = spaces.find(
      s => s.label.toUpperCase() === label && (s.row !== selectedCoord.row || s.col !== selectedCoord.col)
    );
    if (duplicate) {
      setError(`Label "${label}" is already used at Row ${duplicate.row + 1}, Col ${duplicate.col + 1}.`);
      return;
    }

    if (selectedSpace) {
      if (selectedSpace.status === 'occupied' && editStatus !== 'occupied') {
        setError('Cannot change status of a space with an active parking session.');
        return;
      }
      setSpaces(prev =>
        prev.map(s =>
          s.row === selectedCoord.row && s.col === selectedCoord.col
            ? { ...s, label, vehicleType: editType, status: selectedSpace.status === 'occupied' ? 'occupied' : editStatus }
            : s
        )
      );
    } else {
      setSpaces(prev => [
        ...prev,
        {
          label,
          row: selectedCoord.row,
          col: selectedCoord.col,
          vehicleType: editType,
          status: editStatus
        }
      ]);
    }
    setIsDirty(true);
  }

  function handleRemoveSelectedSpace() {
    if (!selectedSpace) return;
    if (selectedSpace.status === 'occupied') {
      setError(`Cannot remove ${selectedSpace.label} while a vehicle is actively parked there.`);
      return;
    }
    setSpaces(prev => prev.filter(s => !(s.row === selectedSpace.row && s.col === selectedSpace.col)));
    setSelectedCoord(null);
    setIsDirty(true);
  }

  async function handleSaveLot() {
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const safeERow = Math.min(rows - 1, Math.max(0, Number(entranceRow) || 0));
      const safeECol = Math.min(cols - 1, Math.max(0, Number(entranceCol) || 0));

      if (mode === 'create') {
        const res = await apiFetch('/api/lots', {
          method: 'POST',
          body: {
            name,
            description,
            rows: Number(rows),
            cols: Number(cols),
            entrance: { row: safeERow, col: safeECol, label: entranceLabel },
            baseMeters: Number(baseMeters),
            rowStepMeters: Number(rowStepMeters),
            colStepMeters: Number(colStepMeters),
            spaces
          }
        });
        setSuccess(`Created "${res.lot.name}" with ${res.spaces.length} spaces.`);
        setIsDirty(false);
        setRemoteChanged(false);
        await onLotsChanged(res.lot._id);
        setMode('edit');
      } else if (activeLot) {
        const res = await apiFetch(`/api/lots/${activeLot._id}/layout`, {
          method: 'PUT',
          body: {
            name,
            description,
            rows: Number(rows),
            cols: Number(cols),
            entrance: { row: safeERow, col: safeECol, label: entranceLabel },
            baseMeters: Number(baseMeters),
            rowStepMeters: Number(rowStepMeters),
            colStepMeters: Number(colStepMeters),
            spaces
          }
        });
        setSpaces(res.spaces || []);
        setIsDirty(false);
        setRemoteChanged(false);
        setSuccess(`Saved layout for "${res.lot.name}" (${res.spaces.length} spaces). Live-synced to Driver portal.`);
        await onLotsChanged(res.lot._id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteLot() {
    if (!activeLot) return;
    setError('');
    setSaving(true);
    try {
      await apiFetch(`/api/lots/${activeLot._id}`, { method: 'DELETE' });
      setSuccess(`Deleted lot "${activeLot.name}". Historical sessions were preserved.`);
      await onLotsChanged(null);
      setMode(lots.length > 1 ? 'edit' : 'create');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page-stack">
      <div className="page-heading">
        <div>
          <div className="eyebrow">PARKING LOT SETUP &amp; DESIGNER</div>
          <h1>Design custom <span>parking layouts.</span></h1>
          <p className="page-subtitle">Choose your own number of spaces, configure compatibility (2W, 4W, or both), move spaces, and place the entrance.</p>
        </div>
        <div className="heading-actions">
          {lots.length > 0 && (
            <select
              className="text-input select-compact"
              value={mode === 'create' ? '__new__' : (activeLot?._id || '')}
              onChange={e => {
                if (e.target.value === '__new__') startNewLot();
                else {
                  setMode('edit');
                  onSelectLot(e.target.value);
                }
              }}
            >
              {lots.map(l => (
                <option key={l._id} value={l._id}>{l.name} ({l.summary?.totalSpaces || 0} spaces)</option>
              ))}
              <option value="__new__">+ Create New Lot</option>
            </select>
          )}
          <button type="button" className="btn btn-secondary" onClick={startNewLot}>
            + New lot
          </button>
          {mode === 'edit' && activeLot && (
            <button type="button" className="btn btn-secondary" onClick={() => { setSuccess(''); reloadSavedLot(activeLot._id); }} disabled={saving || loading}>
              Revert to saved
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={handleSaveLot} disabled={saving}>
            {saving ? 'Saving…' : mode === 'create' ? 'Create & save lot' : isDirty ? 'Save & sync live *' : 'Save layout changes'}
          </button>
        </div>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} onDismiss={() => setSuccess('')} />

      {mode === 'edit' && isDirty && (
        <div className="alert-banner success" role="status">
          <span>
            <strong>Unsaved draft changes.</strong> Click <strong>Save &amp; sync live</strong> to push these updates to the Driver portal immediately.
            {remoteChanged && ' (Note: this lot changed live while you were editing.)'}
          </span>
          {activeLot && (
            <button type="button" className="btn-link" onClick={() => reloadSavedLot(activeLot._id, false)}>
              Reload latest
            </button>
          )}
        </div>
      )}

      {loading ? <LoadingState text="Loading layout designer…" /> : (
        <div className="designer-layout">
          <div className="designer-sidebar-col">
            <article className="panel">
              <div className="panel-heading">
                <div>
                  <div className="eyebrow">1. LOT SETTINGS</div>
                  <h2>{mode === 'create' ? 'New lot details' : 'Lot configuration'}</h2>
                </div>
                {mode === 'edit' && activeLot && (
                  <button type="button" className="btn-link danger" onClick={handleDeleteLot} disabled={saving}>
                    Delete lot
                  </button>
                )}
              </div>

              <label className="field-label" htmlFor="lot-name">LOT NAME</label>
              <input id="lot-name" className="text-input" value={name} onChange={e => { setName(e.target.value); setIsDirty(true); }} placeholder="e.g. South Annex" />

              <div className="form-row">
                <div>
                  <label className="field-label" htmlFor="lot-rows">GRID ROWS</label>
                  <input id="lot-rows" type="number" min={1} max={20} className="text-input" value={rows} onChange={e => { setRows(Math.max(1, Math.min(20, Number(e.target.value) || 1))); setIsDirty(true); }} />
                </div>
                <div>
                  <label className="field-label" htmlFor="lot-cols">GRID COLUMNS</label>
                  <input id="lot-cols" type="number" min={1} max={20} className="text-input" value={cols} onChange={e => { setCols(Math.max(1, Math.min(20, Number(e.target.value) || 1))); setIsDirty(true); }} />
                </div>
              </div>

              <label className="field-label" htmlFor="gate-label">ENTRANCE LABEL</label>
              <div className="inline-group">
                <input id="gate-label" className="text-input" value={entranceLabel} onChange={e => { setEntranceLabel(e.target.value); setIsDirty(true); }} />
                <button
                  type="button"
                  className={`btn ${toolMode === 'set-entrance' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setToolMode(toolMode === 'set-entrance' ? 'select' : 'set-entrance')}
                >
                  {toolMode === 'set-entrance' ? 'Click grid…' : 'Place gate'}
                </button>
              </div>
              <small className="helper-text">Current gate: Row {Number(entranceRow) + 1}, Col {Number(entranceCol) + 1}</small>

              <div className="divider-line" />

              <div className="eyebrow">2. AUTO-FILL VARIABLE SPACE COUNT</div>
              <div className="form-row three-col">
                <div>
                  <label className="field-label" htmlFor="gen-total">SPACES</label>
                  <input id="gen-total" type="number" min={1} max={rows * cols} className="text-input" value={genCount} onChange={e => setGenCount(e.target.value)} />
                </div>
                <div>
                  <label className="field-label" htmlFor="gen-two">2W</label>
                  <input id="gen-two" type="number" min={0} max={rows * cols} className="text-input" value={genTwo} onChange={e => setGenTwo(e.target.value)} />
                </div>
                <div>
                  <label className="field-label" htmlFor="gen-any">ANY</label>
                  <input id="gen-any" type="number" min={0} max={rows * cols} className="text-input" value={genAny} onChange={e => setGenAny(e.target.value)} />
                </div>
              </div>
              <button type="button" className="btn btn-secondary full-btn" onClick={handleGenerateSpaces}>
                Fill {genCount} spaces into grid
              </button>
            </article>

            <article className="panel">
              <div className="panel-heading">
                <div>
                  <div className="eyebrow">3. SPACE INSPECTOR</div>
                  <h2>
                    {selectedCoord
                      ? selectedSpace
                        ? `Edit ${selectedSpace.label}`
                        : `Add space at R${selectedCoord.row + 1}:C${selectedCoord.col + 1}`
                      : 'Select any grid cell'}
                  </h2>
                </div>
              </div>

              {!selectedCoord ? (
                <p className="muted-copy">Click any space to edit, move, or remove it, or click an empty cell to add a new space.</p>
              ) : (
                <form onSubmit={handleAddOrUpdateSpace}>
                  <label className="field-label" htmlFor="sp-label">SPACE LABEL</label>
                  <input id="sp-label" className="text-input" value={editLabel} onChange={e => setEditLabel(e.target.value)} maxLength={16} required />

                  <div className="form-row">
                    <div>
                      <label className="field-label" htmlFor="sp-type">VEHICLE TYPE</label>
                      <select id="sp-type" className="text-input" value={editType} onChange={e => setEditType(e.target.value)}>
                        <option value="four">4-Wheeler</option>
                        <option value="two">2-Wheeler</option>
                        <option value="any">Compatible (Either)</option>
                      </select>
                    </div>
                    <div>
                      <label className="field-label" htmlFor="sp-status">STATUS</label>
                      <select
                        id="sp-status"
                        className="text-input"
                        value={editStatus}
                        disabled={selectedSpace?.status === 'occupied'}
                        onChange={e => setEditStatus(e.target.value)}
                      >
                        <option value="available">Available</option>
                        <option value="reserved">Reserved</option>
                        <option value="maintenance">Maintenance</option>
                        {selectedSpace?.status === 'occupied' && <option value="occupied">Occupied</option>}
                      </select>
                    </div>
                  </div>

                  <div className="inspector-actions">
                    <button type="submit" className="btn btn-primary">
                      {selectedSpace ? 'Update space' : '+ Add space'}
                    </button>
                    {selectedSpace && (
                      <>
                        <button
                          type="button"
                          className={`btn ${toolMode === 'move' ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => setToolMode(toolMode === 'move' ? 'select' : 'move')}
                        >
                          {toolMode === 'move' ? 'Click target cell…' : 'Move'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger"
                          disabled={selectedSpace.status === 'occupied'}
                          onClick={handleRemoveSelectedSpace}
                        >
                          Remove
                        </button>
                      </>
                    )}
                  </div>
                </form>
              )}
            </article>
          </div>

          <article className="panel">
            <div className="panel-heading">
              <div>
                <div className="eyebrow">VISUAL PREVIEW ({spaces.length} CONFIGURED SPACES)</div>
                <h2>{name || 'Parking Layout Preview'}</h2>
              </div>
              <span className="period-label">{rows}×{cols} GRID · {spaces.length} SPACES</span>
            </div>

            <div className="designer-stats">
              <div><span>Total Spaces</span><b>{spaces.length}</b></div>
              <div><span>4-Wheeler</span><b>{spaces.filter(s => s.vehicleType === 'four').length}</b></div>
              <div><span>2-Wheeler</span><b>{spaces.filter(s => s.vehicleType === 'two').length}</b></div>
              <div><span>Any (2W/4W)</span><b>{spaces.filter(s => s.vehicleType === 'any').length}</b></div>
              <div><span>Maint / Res</span><b>{spaces.filter(s => s.status === 'maintenance' || s.status === 'reserved').length}</b></div>
            </div>

            <div className="lot-grid-scroll">
              <div
                className="lot-grid designer-mode"
                style={{ gridTemplateColumns: `repeat(${cols}, minmax(66px, 1fr))` }}
              >
                {Array.from({ length: rows * cols }, (_, idx) => {
                  const r = Math.floor(idx / cols);
                  const c = idx % cols;
                  const sp = spaceAtCoord(r, c);
                  const isGate = Number(entranceRow) === r && Number(entranceCol) === c;
                  const isSel = selectedCoord && selectedCoord.row === r && selectedCoord.col === c;
                  const dist = computeDraftDistanceMeters({ baseMeters, rowStepMeters, colStepMeters, entrance: { row: entranceRow, col: entranceCol } }, r, c);

                  if (!sp) {
                    return (
                      <button
                        key={`${r}:${c}`}
                        type="button"
                        className={`cell-empty clickable ${isGate ? 'is-entrance' : ''} ${isSel ? 'selected' : ''}`}
                        onClick={() => handleCellClick(r, c)}
                      >
                        {isGate ? <span className="gate-badge">GATE</span> : <span className="lane-mark">+</span>}
                        <small>{isGate ? entranceLabel : `R${r + 1}:C${c + 1}`}</small>
                      </button>
                    );
                  }

                  return (
                    <button
                      key={`${r}:${c}`}
                      type="button"
                      className={`slot-card ${sp.status} type-${sp.vehicleType} ${isSel ? 'selected' : ''}`}
                      onClick={() => handleCellClick(r, c)}
                    >
                      <div className="slot-top">
                        <span className="slot-code">{sp.label}</span>
                        <span className="slot-status-pill">{sp.status.slice(0, 3).toUpperCase()}</span>
                      </div>
                      <div className="slot-mid">
                        <span className="slot-type-tag">{sp.vehicleType === 'any' ? 'ANY' : sp.vehicleType === 'two' ? '2W' : '4W'}</span>
                        <span className="slot-dist">{dist}m</span>
                      </div>
                      {isGate && <span className="gate-corner">GATE</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}
