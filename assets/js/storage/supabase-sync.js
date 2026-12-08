(function () {
  const ALLOWED_EMAIL = 'swaraje.maratha@gmail.com';
  const SESSION_KEY = 'supabase-session';
  const REFRESH_MARGIN_MS = 60 * 1000;

  const state = {
    configured: false,
    status: 'Local only',
    accessToken: null,
    refreshToken: null,
    expiresAt: 0,
    userId: null,
    email: null
  };

  function config() {
    return window.SUPABASE_CONFIG || {};
  }

  function isConfigured() {
    const cfg = config();
    return Boolean(cfg.url && cfg.anonKey);
  }

  function setStatus(status) {
    state.status = status;
    document.dispatchEvent(new CustomEvent('sync-status-change', { detail: status }));
  }

  function emitAuthState() {
    document.dispatchEvent(new CustomEvent('auth-state-change', {
      detail: { email: state.email, authenticated: Boolean(state.accessToken && state.userId) }
    }));
  }

  function headers(extra = {}) {
    const cfg = config();
    return {
      apikey: cfg.anonKey,
      Authorization: `Bearer ${state.accessToken || cfg.anonKey}`,
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates',
      ...extra
    };
  }

  function redirectUrl() {
    return `${location.origin}${location.pathname}`;
  }

  async function saveSession() {
    await WorkoutDB.put('settings', {
      key: SESSION_KEY,
      value: {
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        expiresAt: state.expiresAt,
        userId: state.userId,
        email: state.email
      },
      updatedAt: new Date().toISOString()
    });
  }

  async function clearSession() {
    state.accessToken = null;
    state.refreshToken = null;
    state.expiresAt = 0;
    state.userId = null;
    state.email = null;
    await WorkoutDB.remove('settings', SESSION_KEY);
    emitAuthState();
  }

  async function fetchUser() {
    if (!state.accessToken) return null;
    const response = await fetch(`${config().url}/auth/v1/user`, { headers: headers() });
    if (!response.ok) return null;
    return response.json();
  }

  async function acceptUser(user) {
    const email = String(user?.email || '').toLowerCase();
    if (email !== ALLOWED_EMAIL) {
      await logout({ remote: true });
      throw new Error(`This dashboard only accepts ${ALLOWED_EMAIL}.`);
    }
    state.userId = user.id;
    state.email = email;
    await saveSession();
    emitAuthState();
  }

  async function applyTokenPayload(payload) {
    state.accessToken = payload.access_token || state.accessToken;
    state.refreshToken = payload.refresh_token || state.refreshToken;
    const expiresAtSeconds = Number(payload.expires_at || 0);
    const expiresInSeconds = Number(payload.expires_in || 0);
    if (expiresAtSeconds) state.expiresAt = expiresAtSeconds * 1000;
    else if (expiresInSeconds) state.expiresAt = Date.now() + expiresInSeconds * 1000;

    const user = await fetchUser();
    if (!user) throw new Error('Could not verify the signed-in Google account.');
    await acceptUser(user);
  }

  async function refreshSession() {
    if (!state.refreshToken || !navigator.onLine) return false;
    const cfg = config();
    const response = await fetch(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        apikey: cfg.anonKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ refresh_token: state.refreshToken })
    });
    if (!response.ok) return false;
    await applyTokenPayload(await response.json());
    return true;
  }

  async function ensureValidSession() {
    if (!state.accessToken) return false;
    if (state.expiresAt && Date.now() >= state.expiresAt - REFRESH_MARGIN_MS) {
      return refreshSession();
    }
    const user = await fetchUser();
    if (user) {
      await acceptUser(user);
      return true;
    }
    return refreshSession();
  }

  async function init() {
    state.configured = isConfigured();
    const stored = await WorkoutDB.get('settings', SESSION_KEY);
    state.accessToken = stored?.value?.accessToken || null;
    state.refreshToken = stored?.value?.refreshToken || null;
    state.expiresAt = Number(stored?.value?.expiresAt || 0);
    state.userId = stored?.value?.userId || null;
    state.email = stored?.value?.email || null;

    if (!state.configured) {
      setStatus(navigator.onLine ? 'Local only' : 'Offline');
      emitAuthState();
      return state;
    }

    if (state.accessToken && navigator.onLine) {
      try {
        const valid = await ensureValidSession();
        if (!valid) await clearSession();
      } catch (error) {
        await clearSession();
      }
    }

    setStatus(!navigator.onLine ? 'Offline' : (state.accessToken ? 'Synced' : 'Supabase ready'));
    emitAuthState();
    if (state.accessToken && navigator.onLine) syncPendingChanges();
    return state;
  }

  function signInWithGoogle() {
    if (!isConfigured()) throw new Error('Supabase is not configured.');
    const url = new URL(`${config().url}/auth/v1/authorize`);
    url.searchParams.set('provider', 'google');
    url.searchParams.set('redirect_to', redirectUrl());
    location.assign(url.toString());
  }

  async function sendMagicLink(email = ALLOWED_EMAIL) {
    if (!isConfigured()) throw new Error('Supabase is not configured.');
    if (String(email).toLowerCase() !== ALLOWED_EMAIL) {
      throw new Error(`Use ${ALLOWED_EMAIL}.`);
    }
    setStatus('Sending login link');
    const cfg = config();
    const response = await fetch(`${cfg.url}/auth/v1/otp`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        email: ALLOWED_EMAIL,
        create_user: true,
        options: { email_redirect_to: redirectUrl() }
      })
    });
    if (!response.ok) throw new Error('Could not send the magic link.');
    setStatus('Check email');
  }

  async function captureAuthFromUrl() {
    const hashParams = new URLSearchParams(location.hash.slice(1));
    const queryParams = new URLSearchParams(location.search);
    const errorMessage = hashParams.get('error_description') || queryParams.get('error_description');
    const accessToken = hashParams.get('access_token');

    if (errorMessage) {
      history.replaceState(null, document.title, redirectUrl());
      throw new Error(errorMessage.replace(/\+/g, ' '));
    }
    if (!accessToken) return false;

    setStatus('Signing in');
    await applyTokenPayload({
      access_token: accessToken,
      refresh_token: hashParams.get('refresh_token'),
      expires_at: hashParams.get('expires_at'),
      expires_in: hashParams.get('expires_in')
    });

    history.replaceState(null, document.title, redirectUrl());
    setStatus('Synced');
    await syncPendingChanges();
    return true;
  }

  async function logout(options = {}) {
    const token = state.accessToken;
    if (options.remote !== false && token && isConfigured() && navigator.onLine) {
      try {
        await fetch(`${config().url}/auth/v1/logout`, {
          method: 'POST',
          headers: headers()
        });
      } catch (error) {
        // Local logout must still complete if the network request fails.
      }
    }
    await clearSession();
    setStatus(isConfigured() ? 'Supabase ready' : 'Local only');
  }

  function tableForStore(storeName) {
    return {
      workoutSessions: 'workout_sessions',
      setLogs: 'set_logs',
      weightLogs: 'weight_logs',
      settings: 'user_settings'
    }[storeName];
  }

  function remotePayload(storeName, record) {
    if (!state.userId) return null;
    if (storeName === 'workoutSessions') {
      return {
        id: record.id,
        user_id: state.userId,
        workout_day: record.workoutDay,
        started_at: record.startedAt,
        completed_at: record.completedAt,
        status: record.status,
        total_sets: record.totalSets,
        total_reps: record.totalReps,
        notes: record.notes || '',
        created_at: record.createdAt,
        updated_at: record.updatedAt
      };
    }
    if (storeName === 'setLogs') {
      return {
        id: record.id,
        user_id: state.userId,
        session_id: record.sessionId,
        workout_day: record.workoutDay,
        exercise_id: record.exerciseId,
        exercise_name: record.exerciseName,
        set_number: record.setNumber,
        reps: record.reps,
        prescribed_rest_seconds: record.prescribedRestSeconds,
        completed_at: record.completedAt,
        created_at: record.createdAt,
        updated_at: record.updatedAt
      };
    }
    if (storeName === 'weightLogs') {
      return {
        id: record.id,
        user_id: state.userId,
        weight_kg: record.weightKg,
        recorded_at: record.recordedAt,
        note: record.note || '',
        created_at: record.createdAt,
        updated_at: record.updatedAt
      };
    }
    return null;
  }

  async function markQueueItem(item, status, errorMessage = '', countAttempt = true) {
    await WorkoutDB.put('syncQueue', {
      ...item,
      status,
      attempts: Number(item.attempts || 0) + (countAttempt ? 1 : 0),
      errorMessage,
      updatedAt: new Date().toISOString()
    });
  }

  async function compactAndOrderQueue(queue) {
    const byRecord = new Map();
    const chronological = [...queue].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    for (const item of chronological) {
      const key = `${item.storeName}:${item.recordId}`;
      const previous = byRecord.get(key);
      if (previous) await markQueueItem(previous, 'ignored', 'Superseded by a newer local change.', false);
      byRecord.set(key, item);
    }

    const order = item => {
      if (item.operation !== 'delete') return { workoutSessions: 1, setLogs: 2, weightLogs: 3 }[item.storeName] || 4;
      return { setLogs: 5, weightLogs: 6, workoutSessions: 7 }[item.storeName] || 8;
    };
    return [...byRecord.values()].sort((a, b) => order(a) - order(b));
  }

  async function syncPendingChanges() {
    if (!isConfigured()) {
      setStatus(navigator.onLine ? 'Local only' : 'Offline');
      return;
    }
    if (!navigator.onLine) {
      setStatus('Offline');
      return;
    }
    if (!state.accessToken || !await ensureValidSession()) {
      setStatus('Supabase ready');
      return;
    }

    const queue = await compactAndOrderQueue(await StorageAdapter.getSyncQueue());
    if (!queue.length) {
      setStatus('Synced');
      return;
    }

    setStatus('Syncing');
    for (const item of queue) {
      const table = tableForStore(item.storeName);
      const payload = remotePayload(item.storeName, item.payload);
      if (!table || (!payload && item.operation !== 'delete')) {
        await markQueueItem(item, 'ignored', '', false);
        continue;
      }

      try {
        let response;
        if (item.operation === 'delete') {
          response = await fetch(`${config().url}/rest/v1/${table}?id=eq.${encodeURIComponent(item.recordId)}`, {
            method: 'DELETE',
            headers: headers()
          });
        } else {
          response = await fetch(`${config().url}/rest/v1/${table}?on_conflict=id`, {
            method: 'POST',
            headers: headers(),
            body: JSON.stringify(payload)
          });
        }
        if (!response.ok) throw new Error(await response.text());
        await markQueueItem(item, 'synced');
      } catch (error) {
        await markQueueItem(item, 'error', error.message);
        setStatus('Sync error');
        return;
      }
    }

    setStatus('Synced');
  }

  window.addEventListener('online', () => {
    setStatus(isConfigured() ? 'Syncing' : 'Local only');
    syncPendingChanges();
  });
  window.addEventListener('offline', () => setStatus('Offline'));

  window.SupabaseSync = {
    ALLOWED_EMAIL,
    state,
    init,
    captureAuthFromUrl,
    signInWithGoogle,
    sendMagicLink,
    logout,
    syncPendingChanges
  };
})();
