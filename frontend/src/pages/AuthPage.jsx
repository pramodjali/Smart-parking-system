import React, { useEffect, useRef, useState } from 'react';
import { apiFetch, setStoredToken } from '../api/client.js';
import { ErrorBanner, SuccessBanner } from '../components/StatCard.jsx';

export function AuthPage({ onAuthSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'manager'
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [googleConfig, setGoogleConfig] = useState({ checked: false, googleEnabled: false, googleClientId: null });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const googleBtnRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/auth/config', { token: '' })
      .then(cfg => {
        if (!cancelled) {
          setGoogleConfig({
            checked: true,
            googleEnabled: Boolean(cfg.googleEnabled),
            googleClientId: cfg.googleClientId || null
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGoogleConfig({ checked: true, googleEnabled: false, googleClientId: null });
        }
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!googleConfig.googleEnabled || !googleConfig.googleClientId || !googleBtnRef.current) return;
    if (mode === 'manager') return;
    const gsi = window.google?.accounts?.id;
    if (!gsi) return;

    gsi.initialize({
      client_id: googleConfig.googleClientId,
      callback: async response => {
        if (!response?.credential) return;
        setError('');
        setLoading(true);
        try {
          const data = await apiFetch('/api/auth/google', {
            method: 'POST',
            body: { idToken: response.credential },
            token: ''
          });
          setStoredToken(data.token);
          onAuthSuccess(data.user);
        } catch (err) {
          setError(err.message);
        } finally {
          setLoading(false);
        }
      }
    });

    googleBtnRef.current.innerHTML = '';
    gsi.renderButton(googleBtnRef.current, {
      theme: 'outline',
      size: 'large',
      width: '100%',
      text: 'continue_with'
    });
  }, [googleConfig, mode]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      if (mode === 'login' || mode === 'manager') {
        const data = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: { email, password },
          token: ''
        });
        if (mode === 'manager' && data.user?.role !== 'manager') {
          throw new Error('This account is a Driver account. Use the Sign in tab for Driver access.');
        }
        setStoredToken(data.token);
        onAuthSuccess(data.user);
      } else {
        const data = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: { name, email, password },
          token: ''
        });
        setStoredToken(data.token);
        onAuthSuccess(data.user);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="brand-mark">e</span>
          <div>
            <strong>ecopark.</strong>
            <small>SMART PARKING &amp; EMISSIONS PLATFORM</small>
          </div>
        </div>

        <div className="auth-tabs auth-tabs-three" role="tablist">
          <button
            type="button"
            className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => { setMode('login'); setError(''); setNotice(''); }}
          >
            Sign in
          </button>
          <button
            type="button"
            className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => { setMode('register'); setError(''); setNotice(''); }}
          >
            Driver sign-up
          </button>
          <button
            type="button"
            className={`auth-tab ${mode === 'manager' ? 'active' : ''}`}
            onClick={() => { setMode('manager'); setError(''); setNotice(''); }}
          >
            Manager
          </button>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError('')} />
        <SuccessBanner message={notice} onDismiss={() => setNotice('')} />

        <form onSubmit={handleSubmit} className="auth-form">
          {mode === 'register' && (
            <>
              <label className="field-label" htmlFor="auth-name">FULL NAME</label>
              <input
                id="auth-name"
                className="text-input"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                required
                minLength={2}
              />
            </>
          )}

          <label className="field-label" htmlFor="auth-email">EMAIL ADDRESS</label>
          <input
            id="auth-email"
            type="email"
            className="text-input"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="you@example.com"
            required
          />

          <label className="field-label" htmlFor="auth-password">PASSWORD</label>
          <input
            id="auth-password"
            type="password"
            className="text-input"
            value={password}
            onChange={e => setPassword(e.target.value)}
            placeholder="Minimum 6 characters"
            minLength={6}
            required
          />

          <button type="submit" className="btn btn-primary full-btn" disabled={loading}>
            {loading
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign in →'
                : mode === 'register'
                  ? 'Create Driver account →'
                  : 'Sign in as Manager →'}
          </button>
        </form>

        {mode !== 'manager' && googleConfig.googleEnabled && (
          <div className="oauth-section">
            <div className="oauth-divider"><span>OR DRIVER SIGN-IN</span></div>
            <div ref={googleBtnRef} className="google-btn-host" />
          </div>
        )}
      </div>
    </div>
  );
}
