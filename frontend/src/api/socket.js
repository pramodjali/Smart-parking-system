import { io } from 'socket.io-client';
import { getStoredToken } from './client.js';

export function createRealtimeClient({ onStatus, onEvent }) {
  const token = getStoredToken();
  if (!token) return null;

  onStatus('connecting');
  const socket = io({
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000
  });

  socket.on('connect', () => {
    onStatus('connected');
    onEvent('reconnected', {});
  });

  socket.on('disconnect', () => {
    onStatus('disconnected');
  });

  socket.io.on('reconnect_attempt', () => {
    onStatus('reconnecting');
  });

  socket.on('connect_error', () => {
    onStatus('disconnected');
  });

  socket.on('lot:updated', payload => onEvent('lot:updated', payload));
  socket.on('lots:changed', payload => onEvent('lots:changed', payload));
  socket.on('sessions:updated', payload => onEvent('sessions:updated', payload));
  socket.on('lots:public-refresh', payload => onEvent('lots:public-refresh', payload));
  socket.on('camera:detection', payload => onEvent('camera:detection', payload));

  return socket;
}
