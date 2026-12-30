import React, { useState } from 'react';
import { MapPin, Car, History, Leaf, LogOut, HelpCircle, Menu, X } from 'lucide-react';
import { UserAvailability } from '../pages/user/UserAvailability.jsx';
import { UserActiveParking } from '../pages/user/UserActiveParking.jsx';
import { UserHistory } from '../pages/user/UserHistory.jsx';
import { UserImpact } from '../pages/user/UserImpact.jsx';

export function DriverWorkspace({
  user,
  lots,
  selectedLotId,
  onSelectLot,
  onLotsChanged,
  onLogout,
  socketStatus,
  realtimeTick,
  lastSyncEvent
}) {
  const [activeTab, setActiveTab] = useState('find');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const totalOpen = lots.reduce((sum, l) => sum + (l.summary?.available || 0), 0);

  const navItems = [
    { id: 'find', label: 'Find Parking', icon: MapPin, badge: totalOpen },
    { id: 'active', label: 'My Active Parking', icon: Car },
    { id: 'history', label: 'My History', icon: History },
    { id: 'impact', label: 'My Impact', icon: Leaf }
  ];

  return (
    <div className="driver-shell">
      <header className="driver-topbar">
        <div className="driver-topbar-inner">
          <div className="driver-brand-group">
            <div className="driver-brand">
              <span className="brand-mark">e</span>
              <div>
                <strong>ecopark.</strong>
                <small>DRIVER SELF-SERVICE</small>
              </div>
            </div>
          </div>

          <nav className="driver-nav" aria-label="Driver navigation">
            {navItems.map(item => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`driver-nav-btn ${activeTab === item.id ? 'active' : ''}`}
                  onClick={() => setActiveTab(item.id)}
                >
                  <Icon size={15} />
                  <span>{item.label}</span>
                  {item.badge !== undefined && <span className="driver-badge">{item.badge}</span>}
                </button>
              );
            })}
          </nav>

          <div className="driver-actions">
            <span className={`ws-pill ${socketStatus}`} title="Real-time WebSocket status (falls back to 5s polling when offline)">
              <i className="ws-dot" />
              {socketStatus === 'connected' ? 'LIVE SYNC' : socketStatus === 'reconnecting' ? 'SYNCING · POLL 5S' : 'POLLING 5S'}
            </span>
            <span className="role-pill user">DRIVER · {user.name}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setHelpOpen(true)}
              title="Driver help & assumptions"
              aria-label="Help"
            >
              <HelpCircle size={16} />
            </button>
            <button type="button" className="btn btn-secondary driver-signout" onClick={onLogout}>
              <LogOut size={14} />
              <span>Sign out</span>
            </button>
            <button
              type="button"
              className="menu-btn driver-menu-btn"
              onClick={() => setMobileMenuOpen(v => !v)}
              aria-label="Toggle driver navigation"
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="driver-mobile-drawer">
            {navItems.map(item => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`driver-nav-btn ${activeTab === item.id ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                >
                  <Icon size={15} />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button type="button" className="btn btn-secondary full-btn" onClick={onLogout}>
              Sign out ({user.name})
            </button>
          </div>
        )}
      </header>

      <main className="driver-main">
        <div className="page-wrap">
          {activeTab === 'find' && (
            <UserAvailability
              lots={lots}
              selectedLotId={selectedLotId}
              onSelectLot={onSelectLot}
              onSessionCreated={() => {
                onLotsChanged(selectedLotId);
                setActiveTab('active');
              }}
              realtimeTick={realtimeTick}
              lastSyncEvent={lastSyncEvent}
            />
          )}
          {activeTab === 'active' && (
            <UserActiveParking
              onGoBook={() => setActiveTab('find')}
              realtimeTick={realtimeTick}
            />
          )}
          {activeTab === 'history' && (
            <UserHistory
              onGoActive={() => setActiveTab('active')}
              onGoFind={() => setActiveTab('find')}
              realtimeTick={realtimeTick}
            />
          )}
          {activeTab === 'impact' && <UserImpact realtimeTick={realtimeTick} />}
        </div>
      </main>

      {helpOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setHelpOpen(false)}>
          <div className="modal" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="eyebrow">DRIVER GUIDE</div>
                <h2>How Driver Self-Service Works</h2>
              </div>
              <button type="button" className="close-modal" onClick={() => setHelpOpen(false)} aria-label="Close">×</button>
            </div>
            <div className="help-list">
              <div>
                <b>Live Availability &amp; Nearest Space</b>
                <p>Availability updates in real time. Enter your registration plate (e.g. <code>KA 03 MN 4521</code> or <code>23 BH 1234 AB</code>), vehicle type, fuel, and mileage to claim the closest open compatible bay.</p>
              </div>
              <div>
                <b>Privacy &amp; Checkout</b>
                <p>Other drivers’ license plates are hidden. You can view and check out only your own active parking sessions.</p>
              </div>
              <div>
                <b>Estimated personal impact</b>
                <p>Fuel and CO₂ metrics are modeled estimates comparing your assigned slot distance against an unguided search baseline.</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
