import React, { useState } from 'react';
import {
  LayoutDashboard, Grid, CarFront, ClipboardList, Camera, BarChart3, FlaskConical, Settings,
  Menu, LogOut, HelpCircle, X
} from 'lucide-react';
import { ManagerOverview } from '../pages/manager/ManagerOverview.jsx';
import { LotSetupAndDesigner } from '../pages/manager/LotSetupAndDesigner.jsx';
import { SpaceOperations } from '../pages/manager/SpaceOperations.jsx';
import { ParkingRecords } from '../pages/manager/ParkingRecords.jsx';
import { CameraExitMonitor } from '../pages/manager/CameraExitMonitor.jsx';
import { ManagerAnalytics } from '../pages/manager/ManagerAnalytics.jsx';
import { ExperimentLab } from '../pages/manager/ExperimentLab.jsx';
import { LotSettings } from '../pages/manager/LotSettings.jsx';

export function ManagerWorkspace({
  user,
  lots,
  selectedLotId,
  onSelectLot,
  onLotsChanged,
  onUserUpdated,
  onLogout,
  socketStatus,
  realtimeTick
}) {
  const [activeTab, setActiveTab] = useState('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const totalOccupied = lots.reduce((sum, l) => sum + (l.summary?.occupied || 0), 0);

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'designer', label: 'Lot Designer', icon: Grid },
    { id: 'operations', label: 'Live Parking', icon: CarFront, badge: totalOccupied },
    { id: 'records', label: 'Vehicle Records', icon: ClipboardList },
    { id: 'camera', label: 'Camera Exit Monitor', icon: Camera },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'experiment', label: 'Experiments', icon: FlaskConical },
    { id: 'settings', label: 'Settings', icon: Settings }
  ];

  const currentItem = navItems.find(item => item.id === activeTab) || navItems[0];

  return (
    <div className="app-shell manager-shell">
      {mobileOpen && <div className="mobile-overlay" onClick={() => setMobileOpen(false)} />}

      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-top">
          <div className="brand">
            <span className="brand-mark">e</span>
            <span>
              ecopark<span className="brand-dot">.</span>
              <small>MANAGER OPERATIONS</small>
            </span>
          </div>
          <button
            type="button"
            className="mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <div className="side-label">LOT MANAGEMENT</div>

        <nav className="nav-list" aria-label="Manager navigation">
          {navItems.map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileOpen(false);
                }}
              >
                <Icon size={16} className="nav-icon" />
                <span>{item.label}</span>
                {item.badge !== undefined && <span className="nav-count">{item.badge}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="project-card">
            <span className="live-indicator" />
            <div>
              <b>{user.name}</b>
              <small>{user.email}</small>
            </div>
          </div>
          <button type="button" className="signout-btn" onClick={onLogout}>
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={18} />
            </button>
            <div className="breadcrumb">
              <button type="button" className="crumb-link" onClick={() => setActiveTab('overview')}>
                Manager Dashboard
              </button>
              <span>/</span>
              <b>{currentItem.label}</b>
            </div>
          </div>

          <div className="top-actions">
            <span className={`ws-pill ${socketStatus}`} title="Real-time WebSocket status (falls back to 5s polling when offline)">
              <i className="ws-dot" />
              {socketStatus === 'connected' ? 'LIVE SYNC' : socketStatus === 'reconnecting' ? 'RECONNECTING · POLL 5S' : 'POLLING 5S'}
            </span>
            <span className="role-pill manager">MANAGER</span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setHelpOpen(true)}
              title="Manager guide & estimation assumptions"
              aria-label="Help"
            >
              <HelpCircle size={16} />
            </button>
          </div>
        </header>

        <div className="page-wrap">
          {activeTab === 'overview' && (
            <ManagerOverview
              lots={lots}
              selectedLotId={selectedLotId}
              onSelectLot={onSelectLot}
              onNavigate={setActiveTab}
              realtimeTick={realtimeTick}
            />
          )}
          {activeTab === 'designer' && (
            <LotSetupAndDesigner
              lots={lots}
              selectedLotId={selectedLotId}
              onSelectLot={onSelectLot}
              onLotsChanged={onLotsChanged}
              realtimeTick={realtimeTick}
            />
          )}
          {activeTab === 'operations' && (
            <SpaceOperations
              lots={lots}
              selectedLotId={selectedLotId}
              onSelectLot={onSelectLot}
              onChanged={() => onLotsChanged(selectedLotId)}
              realtimeTick={realtimeTick}
            />
          )}
          {activeTab === 'records' && <ParkingRecords lots={lots} realtimeTick={realtimeTick} />}
          {activeTab === 'camera' && (
            <CameraExitMonitor
              lots={lots}
              selectedLotId={selectedLotId}
              onSelectLot={onSelectLot}
              onChanged={() => onLotsChanged(selectedLotId)}
              realtimeTick={realtimeTick}
            />
          )}
          {activeTab === 'analytics' && (
            <ManagerAnalytics
              lots={lots}
              selectedLotId={selectedLotId}
              onSelectLot={onSelectLot}
              realtimeTick={realtimeTick}
            />
          )}
          {activeTab === 'experiment' && <ExperimentLab lots={lots} />}
          {activeTab === 'settings' && (
            <LotSettings
              user={user}
              lots={lots}
              selectedLotId={selectedLotId}
              onSelectLot={onSelectLot}
              onLotsChanged={onLotsChanged}
              onUserUpdated={onUserUpdated}
            />
          )}
        </div>
      </main>

      {helpOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setHelpOpen(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="eyebrow">MANAGER WORKSPACE GUIDE</div>
                <h2>Lot Operations &amp; Estimates</h2>
              </div>
              <button type="button" className="close-modal" onClick={() => setHelpOpen(false)} aria-label="Close">×</button>
            </div>
            <div className="help-list">
              <div>
                <b>Real-Time Synchronization</b>
                <p>Layout changes, space status updates, and driver arrivals/exits are persisted to MongoDB and pushed via Socket.IO to authorized clients immediately.</p>
              </div>
              <div>
                <b>Active Session Protection</b>
                <p>Spaces with an active vehicle session cannot be deleted or disabled until the vehicle checks out.</p>
              </div>
              <div>
                <b>Modeled Emissions</b>
                <p>Fuel = Search distance (km) ÷ Mileage (km/L). CO₂ = Fuel × factor (Petrol <code>2.31 kg/L</code>, Diesel <code>2.68 kg/L</code>). Values are estimates, not direct measurements.</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
