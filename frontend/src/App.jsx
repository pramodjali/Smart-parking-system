import React, { useEffect, useRef, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from './api/client.js';
import { createRealtimeClient } from './api/socket.js';
import { LoadingState } from './components/StatCard.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { ManagerWorkspace } from './workspaces/ManagerWorkspace.jsx';
import { DriverWorkspace } from './workspaces/DriverWorkspace.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [lots, setLots] = useState([]);
  const [selectedLotId, setSelectedLotId] = useState('');
  const [socketStatus, setSocketStatus] = useState('disconnected');
  const [realtimeTick, setRealtimeTick] = useState(0);
  const [lastSyncEvent, setLastSyncEvent] = useState(null);
  const socketRef = useRef(null);
  const selectedLotIdRef = useRef('');
  const lotsReqSeqRef = useRef(0);
  const seenEventIdsRef = useRef(new Set());

  useEffect(() => {
    selectedLotIdRef.current = selectedLotId;
  }, [selectedLotId]);

  async function refreshLots(preferredId = null) {
    const seq = ++lotsReqSeqRef.current;
    const res = await apiFetch('/api/lots');
    if (seq !== lotsReqSeqRef.current) return null;
    const list = res.lots || [];
    setLots(list);
    const savedId = localStorage.getItem('ecopark_selected_lot_id') || '';
    setSelectedLotId(prev => {
      if (preferredId && list.some(l => l._id === preferredId)) return preferredId;
      if (prev && list.some(l => l._id === prev)) return prev;
      if (savedId && list.some(l => l._id === savedId)) return savedId;
      return list[0]?._id || '';
    });
    return list;
  }

  function handleSelectLot(lotId) {
    setSelectedLotId(lotId);
    if (lotId) localStorage.setItem('ecopark_selected_lot_id', lotId);
    else localStorage.removeItem('ecopark_selected_lot_id');
  }

  function triggerLiveRefresh(payload = null, eventName = 'refresh') {
    if (payload?.lotId) {
      setLastSyncEvent({
        eventId: payload.eventId || `${eventName}:${payload.lotId}:${payload.at || Date.now()}`,
        lotId: payload.lotId,
        reason: payload.reason || eventName,
        at: payload.at || Date.now()
      });
    }
    // Wait for lot list refresh first so deleted/deactivated lots don't flash 404 in child views
    refreshLots()
      .catch(() => {})
      .finally(() => {
        setRealtimeTick(t => t + 1);
      });
  }

  useEffect(() => {
    let cancelled = false;
    async function init() {
      const token = getStoredToken();
      if (!token) {
        setBooting(false);
        return;
      }
      try {
        const res = await apiFetch('/api/auth/me');
        if (!cancelled) {
          setUser(res.user);
          await refreshLots();
        }
      } catch {
        setStoredToken('');
      } finally {
        if (!cancelled) setBooting(false);
      }
    }
    init();
    return () => { cancelled = true; };
  }, []);

  // Connect authenticated Socket.IO client for real-time updates
  useEffect(() => {
    if (!user) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocketStatus('disconnected');
      return;
    }

    const socket = createRealtimeClient({
      onStatus: setSocketStatus,
      onEvent: (eventName, payload) => {
        if (eventName === 'reconnected' && selectedLotIdRef.current) {
          socket.emit('lot:join', selectedLotIdRef.current);
        }
        if (payload?.eventId) {
          const seen = seenEventIdsRef.current;
          if (seen.has(payload.eventId)) return;
          seen.add(payload.eventId);
          if (seen.size > 120) {
            const first = seen.values().next().value;
            seen.delete(first);
          }
        }
        triggerLiveRefresh(payload, eventName);
      }
    });
    socketRef.current = socket;

    return () => {
      if (socket) socket.disconnect();
      socketRef.current = null;
    };
  }, [user?._id]);

  // Immediately re-sync when the browser tab wakes up or network reconnects
  useEffect(() => {
    if (!user) return undefined;
    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        const socket = socketRef.current;
        if (socket && socket.connected && selectedLotIdRef.current) {
          socket.emit('lot:join', selectedLotIdRef.current);
        }
        triggerLiveRefresh(null, 'resume');
      }
    };
    const handleOnline = () => triggerLiveRefresh(null, 'online');
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('online', handleOnline);
    };
  }, [user?._id]);

  // Join the currently selected lot room for scoped updates
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !selectedLotId || socketStatus !== 'connected') return;
    socket.emit('lot:join', selectedLotId);
  }, [selectedLotId, socketStatus]);

  // Fallback polling every 5s whenever WebSocket real-time sync is unavailable
  useEffect(() => {
    if (!user || socketStatus === 'connected') return undefined;
    const timer = setInterval(() => {
      triggerLiveRefresh(null, 'poll');
    }, 5000);
    return () => clearInterval(timer);
  }, [user?._id, socketStatus]);

  async function handleAuthSuccess(loggedInUser) {
    setUser(loggedInUser);
    try {
      await refreshLots();
    } catch {
      setLots([]);
    }
  }

  function handleLogout() {
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setStoredToken('');
    setUser(null);
    setLots([]);
    setSelectedLotId('');
    setSocketStatus('disconnected');
    setLastSyncEvent(null);
    seenEventIdsRef.current.clear();
  }

  if (booting) {
    return (
      <div className="boot-screen">
        <LoadingState text="Connecting to EcoPark…" />
      </div>
    );
  }

  if (!user) {
    return <AuthPage onAuthSuccess={handleAuthSuccess} />;
  }

  if (user.role === 'manager') {
    return (
      <ManagerWorkspace
        user={user}
        lots={lots}
        selectedLotId={selectedLotId}
        onSelectLot={handleSelectLot}
        onLotsChanged={refreshLots}
        onUserUpdated={setUser}
        onLogout={handleLogout}
        socketStatus={socketStatus}
        realtimeTick={realtimeTick}
      />
    );
  }

  return (
    <DriverWorkspace
      user={user}
      lots={lots}
      selectedLotId={selectedLotId}
      onSelectLot={handleSelectLot}
      onLotsChanged={refreshLots}
      onLogout={handleLogout}
      socketStatus={socketStatus}
      realtimeTick={realtimeTick}
      lastSyncEvent={lastSyncEvent}
    />
  );
}
