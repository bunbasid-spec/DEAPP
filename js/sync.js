/**
 * Google Apps Script Web App Çift Yönlü Senkronizasyon Motoru (Seçenek A)
 * - CORS preflight tetiklememek için text/plain;charset=utf-8 POST kullanır
 * - Offline değişiklik kuyruğunu tek istekte (batchSync) gönderir
 * - İlk gerçek bağlantıda demo kayıtları temizler, asla Google Tablosuna yüklemez
 */

import {
  clearAppliedOps,
  clearDemoDataAndQueue,
  getMeta,
  getQueue,
  replaceAllFromServer,
  setMeta,
} from './db.js';
import { nowIso } from './utils.js';

let isSyncing = false;
let syncTimer = null;
let listeners = [];
let statusState = {
  state: 'demo', // 'demo' | 'synced' | 'syncing' | 'pending' | 'offline' | 'error'
  pendingCount: 0,
  lastSyncedAt: '',
  lastError: '',
};

export function onSyncStatusChange(fn) {
  listeners.push(fn);
  fn({ ...statusState });
}

function emitStatus(patch) {
  statusState = { ...statusState, ...patch };
  for (const fn of listeners) {
    try {
      fn({ ...statusState });
    } catch (_e) {}
  }
}

export function getSyncStatus() {
  return { ...statusState };
}

export async function refreshSyncStatus() {
  const config = await getMeta('connectionConfig', null);
  const queue = await getQueue();
  const lastSyncedAt = await getMeta('lastSyncedAt', '');
  const isDemo = await getMeta('isDemoMode', false);

  if (!config || !config.scriptUrl || !config.pin) {
    emitStatus({
      state: navigator.onLine ? 'demo' : 'offline',
      pendingCount: 0,
      lastSyncedAt,
      lastError: '',
    });
    return;
  }

  if (!navigator.onLine) {
    emitStatus({
      state: 'offline',
      pendingCount: queue.length,
      lastSyncedAt,
      lastError: '',
    });
    return;
  }

  emitStatus({
    state: queue.length > 0 ? 'pending' : isDemo ? 'demo' : 'synced',
    pendingCount: queue.length,
    lastSyncedAt,
    lastError: '',
  });
}

async function postToAppsScript(scriptUrl, payload) {
  const cleanUrl = String(scriptUrl || '').trim();
  if (!cleanUrl.startsWith('https://')) {
    throw new Error('Geçerli bir HTTPS Apps Script Web App adresi girin.');
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  try {
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Sunucu yanıt hatası (HTTP ${res.status}).`);
    }

    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch (_e) {
      throw new Error(
        'Geçersiz yanıt alındı. Web Uygulaması erişiminin "Herkes" olarak dağıtıldığından emin olun.'
      );
    }

    if (!json.ok) {
      throw new Error(json.message || json.error || 'Senkronizasyon başarısız.');
    }
    return json;
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Bağlantı zaman aşımına uğradı.');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export async function testConnection(scriptUrl, pin) {
  try {
    const result = await postToAppsScript(scriptUrl, {
      action: 'ping',
      pin: String(pin || '').trim(),
    });
    return {
      ok: true,
      spreadsheetName: result.spreadsheetName || '',
      listsCount: result.listsCount ?? 0,
      cardsCount: result.cardsCount ?? 0,
      serverTime: result.serverTime || nowIso(),
    };
  } catch (err) {
    return {
      ok: false,
      error: err.message || 'Bağlantı kurulamadı.',
    };
  }
}

export function scheduleSync(delayMs = 1500) {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncNow().catch(() => {});
  }, delayMs);
}

export async function syncNow({ forcePull = false, onDataUpdated = null, isFirstConnect = false } = {}) {
  if (isSyncing) return { ok: false, skipped: true };

  const config = await getMeta('connectionConfig', null);
  if (!config || !config.scriptUrl || !config.pin) {
    await refreshSyncStatus();
    return { ok: false, unconfigured: true };
  }

  if (!navigator.onLine) {
    const queue = await getQueue();
    emitStatus({ state: 'offline', pendingCount: queue.length, lastError: '' });
    return { ok: false, offline: true };
  }

  isSyncing = true;
  emitStatus({ state: 'syncing', lastError: '' });

  try {
    const isDemo = await getMeta('isDemoMode', false);

    // Gerçek Google Tablosuna ilk bağlantıda demo verileri temizle (asla tabloya gönderme)
    if (isDemo || isFirstConnect) {
      const pullRes = await postToAppsScript(config.scriptUrl, {
        action: 'syncPull',
        pin: config.pin,
      });
      if (isDemo) {
        await clearDemoDataAndQueue();
      }
      const merged = await replaceAllFromServer(pullRes.lists, pullRes.cards, []);
      await adoptServerSessionIfNewer(pullRes.session);
      const ts = pullRes.serverTime || nowIso();
      await setMeta('lastSyncedAt', ts);
      emitStatus({ state: 'synced', pendingCount: 0, lastSyncedAt: ts, lastError: '' });
      if (onDataUpdated) await onDataUpdated(merged, pullRes.session);
      return { ok: true, ...merged, session: pullRes.session };
    }

    const queue = forcePull ? [] : await getQueue();
    let res;
    if (queue.length > 0) {
      res = await postToAppsScript(config.scriptUrl, {
        action: 'batchSync',
        pin: config.pin,
        ops: queue,
      });
      const sentIds = queue.map((o) => o.opId);
      const applied = Array.isArray(res.appliedOpIds) && res.appliedOpIds.length > 0
        ? res.appliedOpIds
        : sentIds;
      await clearAppliedOps(applied);
    } else {
      res = await postToAppsScript(config.scriptUrl, {
        action: 'syncPull',
        pin: config.pin,
      });
    }

    // Uçuş sırasında yeni eklenen yerel kuyruk işlemlerini koru
    const remainingQueue = await getQueue();
    const merged = await replaceAllFromServer(res.lists, res.cards, remainingQueue);
    const adoptedSession = await adoptServerSessionIfNewer(res.session);

    const ts = res.serverTime || nowIso();
    await setMeta('lastSyncedAt', ts);
    emitStatus({
      state: remainingQueue.length > 0 ? 'pending' : 'synced',
      pendingCount: remainingQueue.length,
      lastSyncedAt: ts,
      lastError: '',
    });

    if (onDataUpdated) await onDataUpdated(merged, adoptedSession ? res.session : null);
    return { ok: true, ...merged, sessionAdopted: adoptedSession };
  } catch (err) {
    const queue = await getQueue();
    emitStatus({
      state: navigator.onLine ? 'error' : 'offline',
      pendingCount: queue.length,
      lastError: err.message || 'Eşitleme hatası',
    });
    return { ok: false, error: err.message };
  } finally {
    isSyncing = false;
  }
}

async function adoptServerSessionIfNewer(serverSession) {
  if (!serverSession || typeof serverSession !== 'object') return false;
  let adopted = false;

  const localSession = await getMeta('sessionState', null);
  const srvMs = Date.parse(serverSession.updatedAt || '') || 0;
  const locMs = Date.parse(localSession?.updatedAt || '') || 0;

  if (srvMs > locMs && serverSession.lastCardId) {
    const srvStats = serverSession.stats && typeof serverSession.stats === 'object'
      ? {
          good: Number(serverSession.stats.good || 0),
          hard: Number(serverSession.stats.hard || 0),
          again: Number(serverSession.stats.again || 0),
        }
      : { good: 0, hard: 0, again: 0 };
    await setMeta('sessionState', {
      selectedLists: Array.isArray(serverSession.selectedLists) ? serverSession.selectedLists : [],
      direction: serverSession.direction || 'DE_TR',
      studyFilter: serverSession.studyFilter || 'all',
      shuffle: Boolean(serverSession.shuffle),
      queue: Array.isArray(serverSession.queue) ? serverSession.queue : [],
      currentIndex: Number(serverSession.currentIndex || 0),
      lastCardId: serverSession.lastCardId || '',
      studyMode: serverSession.studyMode || serverSession.direction || 'DE_TR',
      stats: srvStats,
      againIds: Array.isArray(serverSession.againIds) ? serverSession.againIds : [],
      updatedAt: serverSession.updatedAt,
    });
    adopted = true;
  }

  // Günlük geçmişi maksimum değerlerle birleştir
  if (serverSession.dailyHistory && typeof serverSession.dailyHistory === 'object') {
    const localHist = (await getMeta('dailyHistory', {})) || {};
    const merged = { ...localHist };
    for (const [k, v] of Object.entries(serverSession.dailyHistory)) {
      merged[k] = Math.max(Number(merged[k] || 0), Number(v || 0));
    }
    await setMeta('dailyHistory', merged);
  }

  // Günlük seriyi birleştir
  if (serverSession.streak && serverSession.streak.lastDate) {
    const localStreak = (await getMeta('streak', { count: 0, lastDate: '' })) || { count: 0, lastDate: '' };
    if (String(serverSession.streak.lastDate) > String(localStreak.lastDate || '')) {
      await setMeta('streak', serverSession.streak);
    } else if (serverSession.streak.lastDate === localStreak.lastDate) {
      await setMeta('streak', {
        count: Math.max(Number(localStreak.count || 0), Number(serverSession.streak.count || 0)),
        lastDate: localStreak.lastDate,
      });
    }
  }

  return adopted;
}

export function bindAutoSyncListeners(onDataUpdated) {
  window.addEventListener('online', () => {
    refreshSyncStatus();
    syncNow({ onDataUpdated }).catch(() => {});
  });
  window.addEventListener('offline', () => {
    refreshSyncStatus();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && navigator.onLine) {
      syncNow({ onDataUpdated }).catch(() => {});
    }
  });
}
