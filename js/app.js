/**
 * DE·TR Kartlar — Ana Uygulama Denetleyicisi
 */

import {
  deleteCardLocal,
  enqueueOp,
  getAllCards,
  getAllLists,
  getMeta,
  initDb,
  putCard,
  putList,
  setMeta,
} from './db.js';
import { icons } from './icons.js';
import { isCardDue, rateCard } from './srs.js';
import {
  bindAutoSyncListeners,
  onSyncStatusChange,
  refreshSyncStatus,
  scheduleSync,
  syncNow,
  testConnection,
} from './sync.js';
import { onSpeakingChange, speak, stopSpeaking } from './tts.js';
import {
  dateOffsetKey,
  downloadJson,
  escapeHtml,
  generateCardId,
  generateOpId,
  nowIso,
  shuffleArray,
  todayKey,
} from './utils.js';
import { renderCardFormHtml, renderCardsResultsHtml, renderCardsView } from './views/cards.js';
import { renderHomeView } from './views/home.js';
import { renderSettingsSheetHtml } from './views/settings.js';
import { renderStudyControlsHtml, renderStudyView, resolveCardDirection } from './views/study.js';
import { renderStatsView } from './views/stats.js';

const DEFAULT_PREFS = {
  theme: 'dark', // 'dark' | 'light' | 'system'
  autoResume: false,
  autoTts: 'off', // 'off' | 'front' | 'both'
  deVoiceUri: '',
  cardFontScale: 1,
  cardLineHeight: 1.3,
};

const state = {
  route: 'home', // 'home' | 'study' | 'cards' | 'stats'
  lists: [],
  cards: [],
  selectedLists: [],
  multiSelectMode: false,
  direction: 'DE_TR',
  studyFilter: 'all',
  savedSession: null,
  activeSession: null,
  cardsListFilter: 'ALL',
  cardsStatusFilter: 'all',
  cardsSearch: '',
  desktopEditCard: null,
  modal: null, // null | { type: 'settings' } | { type: 'card-form', draft }
  connectionConfig: null,
  connectionTestMsg: null,
  syncStatus: { state: 'demo', pendingCount: 0, lastSyncedAt: '', lastError: '' },
  prefs: { ...DEFAULT_PREFS },
  dailyHistory: {},
  streak: { count: 0, lastDate: '' },
  isDemoMode: false,
  speakingToken: null,
};

const appEl = document.getElementById('app');
const modalRootEl = document.getElementById('modal-root');
const toastRootEl = document.getElementById('toast-root');

const mediaDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function applyCardFontScale(scale) {
  const num = Number(scale);
  const clamped = Number.isFinite(num) ? Math.max(0.85, Math.min(1.65, Math.round(num * 20) / 20)) : 1;
  document.documentElement.style.setProperty('--card-font-scale', String(clamped));
  try {
    localStorage.setItem('detr_card_font_scale', String(clamped));
  } catch (_e) {}
  return clamped;
}

function applyCardLineHeight(lh) {
  const num = Number(lh);
  const clamped = Number.isFinite(num) ? Math.max(1.0, Math.min(2.0, Math.round(num * 20) / 20)) : 1.3;
  document.documentElement.style.setProperty('--card-line-height', String(clamped));
  try {
    localStorage.setItem('detr_card_line_height', String(clamped));
  } catch (_e) {}
  return clamped;
}

function applyTheme(themePref) {
  const pref = themePref || 'dark';
  const resolved =
    pref === 'system' ? (mediaDark && mediaDark.matches ? 'dark' : 'light') : pref;
  document.documentElement.setAttribute('data-theme', resolved);
  try {
    localStorage.setItem('detr_theme', pref);
  } catch (_e) {}
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolved === 'dark' ? '#0A0C10' : '#F4F6FA');
  }
}

if (mediaDark) {
  mediaDark.addEventListener('change', () => {
    if (state.prefs.theme === 'system') applyTheme('system');
  });
}

function showToast(message, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type === 'ok' ? 'is-ok' : type === 'err' ? 'is-err' : ''}`;
  el.textContent = message;
  toastRootEl.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 2600);
}

function syncBadgeText(st) {
  switch (st.state) {
    case 'synced':
      return 'Senkronize';
    case 'syncing':
      return 'Eşitleniyor…';
    case 'pending':
      return `${st.pendingCount} bekliyor`;
    case 'offline':
      return st.pendingCount > 0 ? `Çevrimdışı (${st.pendingCount})` : 'Çevrimdışı';
    case 'error':
      return 'Bağlantı hatası';
    default:
      return 'Demo';
  }
}

function renderHeaderHtml() {
  const isDark =
    state.prefs.theme === 'dark' ||
    (state.prefs.theme === 'system' && mediaDark && mediaDark.matches);

  return `
    <header class="top-header">
      <button type="button" class="brand" data-action="nav" data-route="home" aria-label="DE·TR Kartlar Ana Sayfa">
        <span class="brand-mark"><img src="./icons/icon-192.png" alt="" width="28" height="28"></span>
        <span>DE·TR <span class="brand-ext">Kartlar</span></span>
      </button>

      <nav class="desktop-nav" aria-label="Ana menü">
        <button type="button" class="desktop-nav-btn ${state.route === 'home' ? 'is-active' : ''}" id="nav-desk-home" data-action="nav" data-route="home">${icons.home(17)} Ana Sayfa</button>
        <button type="button" class="desktop-nav-btn ${state.route === 'cards' ? 'is-active' : ''}" id="nav-desk-cards" data-action="nav" data-route="cards">${icons.cards(17)} Kartlarım</button>
        <button type="button" class="desktop-nav-btn ${state.route === 'stats' ? 'is-active' : ''}" id="nav-desk-stats" data-action="nav" data-route="stats">${icons.stats(17)} İstatistik</button>
      </nav>

      <div class="header-actions">
        <button type="button" class="sync-pill is-${state.syncStatus.state}" id="btn-sync-pill" title="Senkronizasyon ayarları ve durumu">
          <span class="sync-dot" aria-hidden="true"></span>
          <span>${escapeHtml(syncBadgeText(state.syncStatus))}</span>
        </button>
        <button type="button" class="icon-btn" id="btn-quick-theme" aria-label="Temayı değiştir">
          ${isDark ? icons.sun(18) : icons.moon(18)}
        </button>
        <button type="button" class="icon-btn" id="btn-open-settings" aria-label="Ayarlar">
          ${icons.settings(18)}
        </button>
      </div>
    </header>
  `;
}

function renderBottomTabbarHtml() {
  return `
    <nav class="bottom-tabbar" aria-label="Alt menü">
      <button type="button" class="tab-btn ${state.route === 'home' ? 'is-active' : ''}" id="nav-mob-home" data-action="nav" data-route="home">
        ${icons.home(21)}
        <span>Ana Sayfa</span>
      </button>
      <button type="button" class="tab-btn ${state.route === 'cards' ? 'is-active' : ''}" id="nav-mob-cards" data-action="nav" data-route="cards">
        ${icons.cards(21)}
        <span>Kartlarım</span>
      </button>
      <button type="button" class="tab-btn is-add" id="nav-mob-add" data-action="quick-add">
        <span class="tab-add-circle">${icons.plus(18)}</span>
        <span>Ekle</span>
      </button>
      <button type="button" class="tab-btn ${state.route === 'stats' ? 'is-active' : ''}" id="nav-mob-stats" data-action="nav" data-route="stats">
        ${icons.stats(21)}
        <span>İstatistik</span>
      </button>
    </nav>
  `;
}

function render() {
  const isStudy = state.route === 'study';
  let mainHtml = '';
  if (state.route === 'home') mainHtml = renderHomeView(state);
  else if (state.route === 'study') mainHtml = renderStudyView(state);
  else if (state.route === 'cards') mainHtml = renderCardsView(state);
  else if (state.route === 'stats') mainHtml = renderStatsView(state);

  const mainClass = `main-view ${isStudy ? 'is-study' : ''} ${state.route === 'cards' ? 'is-cards' : ''} ${
    state.route === 'home' && state.multiSelectMode ? 'has-sticky-cta' : ''
  }`;

  appEl.innerHTML = `
    <div class="app-shell">
      ${isStudy ? '' : renderHeaderHtml()}
      <main class="${mainClass}">
        ${mainHtml}
      </main>
      ${isStudy ? '' : renderBottomTabbarHtml()}
    </div>
  `;

  renderModal();
  if (isStudy) bindCardSwipe();
}

function renderModal() {
  if (!state.modal) {
    modalRootEl.innerHTML = '';
    return;
  }

  if (state.modal.type === 'settings') {
    modalRootEl.innerHTML = renderSettingsSheetHtml(state);
    return;
  }

  if (state.modal.type === 'card-form') {
    const isEdit = Boolean(state.modal.draft?.id);
    modalRootEl.innerHTML = `
      <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop">
        <div class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="card-modal-title">
          <div class="sheet-handle"></div>
          <div class="sheet-header">
            <h2 id="card-modal-title">${isEdit ? 'Cümleyi Düzenle' : 'Yeni Cümle Ekle'}</h2>
            <button type="button" class="icon-btn is-ghost" data-action="close-modal" aria-label="Kapat">${icons.close(20)}</button>
          </div>
          <div class="sheet-body">
            ${renderCardFormHtml(state.lists, state.modal.draft, { isModal: true })}
          </div>
        </div>
      </div>
    `;
  }
}

/* ---------- Veri Yükleme ve Kalıcılık ---------- */
async function reloadFromDb() {
  state.lists = await getAllLists();
  state.cards = await getAllCards();
  state.isDemoMode = await getMeta('isDemoMode', false);
  state.savedSession = await getMeta('sessionState', null);
  state.dailyHistory = (await getMeta('dailyHistory', {})) || {};
  state.streak = (await getMeta('streak', { count: 0, lastDate: '' })) || { count: 0, lastDate: '' };
  state.connectionConfig = await getMeta('connectionConfig', null);

  const savedPrefs = (await getMeta('prefs', {})) || {};
  state.prefs = { ...DEFAULT_PREFS, ...savedPrefs };
  applyCardFontScale(state.prefs.cardFontScale);
  applyCardLineHeight(state.prefs.cardLineHeight);

  const existingListNames = new Set(state.lists.map((l) => l.name));
  const storedSel = await getMeta('selectedLists', null);
  if (Array.isArray(storedSel) && storedSel.some((n) => existingListNames.has(n))) {
    state.selectedLists = storedSel.filter((n) => existingListNames.has(n));
  } else if (state.savedSession?.selectedLists?.some((n) => existingListNames.has(n))) {
    state.selectedLists = state.savedSession.selectedLists.filter((n) => existingListNames.has(n));
  } else {
    state.selectedLists = state.lists.map((l) => l.name);
  }

  state.direction = state.savedSession?.direction || (await getMeta('direction', 'DE_TR'));
  state.studyFilter = state.savedSession?.studyFilter || (await getMeta('studyFilter', 'all'));
}

async function persistSessionSnapshot(overrideSession = null) {
  const s = overrideSession || state.activeSession;
  if (!s) return;

  const ts = nowIso();
  const payload = {
    selectedLists: s.selectedLists.slice(),
    direction: s.direction,
    studyFilter: s.studyFilter,
    shuffle: Boolean(s.shuffle),
    queue: s.completed ? [] : s.queue.slice(),
    currentIndex: s.completed ? 0 : s.currentIndex,
    lastCardId: s.completed ? '' : s.queue[s.currentIndex] || '',
    studyMode: s.direction,
    stats: s.completed
      ? { good: 0, hard: 0, again: 0 }
      : {
          good: Number(s.stats?.good || 0),
          hard: Number(s.stats?.hard || 0),
          again: Number(s.stats?.again || 0),
        },
    againIds: s.completed ? [] : Array.isArray(s.againIds) ? s.againIds.slice() : [],
    dailyHistory: state.dailyHistory,
    streak: state.streak,
    updatedAt: ts,
  };

  state.savedSession = payload;
  await setMeta('sessionState', payload);
  await setMeta('dailyHistory', state.dailyHistory);
  await setMeta('streak', state.streak);

  if (state.connectionConfig?.scriptUrl && state.connectionConfig?.pin) {
    await enqueueOp({
      opId: generateOpId(),
      type: 'saveSession',
      session: payload,
      updatedAt: ts,
    });
    await refreshSyncStatus();
    scheduleSync(2000);
  }
}

function recordDailyActivity() {
  const key = todayKey();
  state.dailyHistory = { ...state.dailyHistory, [key]: Number(state.dailyHistory[key] || 0) + 1 };

  const yesterday = dateOffsetKey(1);
  if (state.streak.lastDate === key) {
    // Seri bugün zaten güncellendi
  } else if (state.streak.lastDate === yesterday) {
    state.streak = { count: Number(state.streak.count || 0) + 1, lastDate: key };
  } else {
    state.streak = { count: 1, lastDate: key };
  }
}

/* ---------- Çalışma Oturumu İşlemleri ---------- */
function buildMixedMap(ids) {
  const map = {};
  for (const id of ids) {
    map[id] = Math.random() < 0.5 ? 'DE_TR' : 'TR_DE';
  }
  return map;
}

async function startStudy({ lists = state.selectedLists, filter = state.studyFilter, dir = state.direction, customIds = null, shuffle = false } = {}) {
  const listSet = new Set(lists);
  const now = new Date();
  let pool;

  if (Array.isArray(customIds) && customIds.length > 0) {
    const idSet = new Set(customIds);
    pool = state.cards.filter((c) => idSet.has(c.id));
  } else {
    pool = state.cards.filter((c) => {
      if (!listSet.has(c.listName)) return false;
      if (filter === 'due' && !isCardDue(c, now)) return false;
      if (filter === 'fav' && !c.favorite) return false;
      return true;
    });
  }

  let ids = pool.map((c) => c.id);
  if (shuffle) ids = shuffleArray(ids);

  if (ids.length === 0) {
    showToast('Bu seçimde çalışılacak kart bulunamadı.', 'err');
    return;
  }

  stopSpeaking();
  state.activeSession = {
    selectedLists: lists.slice(),
    direction: dir,
    studyFilter: filter,
    shuffle,
    queue: ids,
    currentIndex: 0,
    flipped: false,
    completed: false,
    againIds: [],
    mixedMap: dir === 'MIXED' ? buildMixedMap(ids) : {},
    stats: { good: 0, hard: 0, again: 0 },
  };
  state.route = 'study';
  render();
  await persistSessionSnapshot();
  maybeAutoSpeak('front');
}

function resumeSavedSession() {
  const s = state.savedSession;
  if (!s || !Array.isArray(s.queue) || s.queue.length === 0) return;

  const existingIds = new Set(state.cards.map((c) => c.id));
  const validQueue = s.queue.filter((id) => existingIds.has(id));
  if (validQueue.length === 0) {
    showToast('Önceki oturumdaki kartlar artık mevcut değil.', 'err');
    return;
  }

  let idx = Number(s.currentIndex || 0);
  if (s.lastCardId) {
    const foundIdx = validQueue.indexOf(s.lastCardId);
    if (foundIdx >= 0) idx = foundIdx;
  }
  idx = Math.max(0, Math.min(validQueue.length - 1, idx));

  const savedStats = s.stats && typeof s.stats === 'object'
    ? {
        good: Number(s.stats.good || 0),
        hard: Number(s.stats.hard || 0),
        again: Number(s.stats.again || 0),
      }
    : { good: 0, hard: 0, again: 0 };
  const savedAgainIds = Array.isArray(s.againIds)
    ? s.againIds.filter((id) => existingIds.has(id))
    : [];

  stopSpeaking();
  state.activeSession = {
    selectedLists: Array.isArray(s.selectedLists) ? s.selectedLists.slice() : [],
    direction: s.direction || 'DE_TR',
    studyFilter: s.studyFilter || 'all',
    shuffle: Boolean(s.shuffle),
    queue: validQueue,
    currentIndex: idx,
    flipped: false,
    completed: false,
    againIds: savedAgainIds,
    mixedMap: s.direction === 'MIXED' ? buildMixedMap(validQueue) : {},
    stats: savedStats,
  };
  state.route = 'study';
  render();
  maybeAutoSpeak('front');
}

function flipCurrentCard() {
  if (!state.activeSession || state.activeSession.completed) return;
  const session = state.activeSession;
  session.flipped = !session.flipped;

  const cardEl = document.getElementById('study-flip-card');
  if (cardEl) {
    cardEl.classList.toggle('is-flipped', session.flipped);
  }

  const slot = document.getElementById('study-controls-slot');
  const cardId = session.queue[session.currentIndex];
  const card = state.cards.find((c) => c.id === cardId);
  if (slot && card) {
    slot.innerHTML = renderStudyControlsHtml(session, card);
  } else {
    render();
  }

  if (session.flipped) {
    maybeAutoSpeak('back');
  }
}

function maybeAutoSpeak(side) {
  const mode = state.prefs.autoTts || 'off';
  if (mode === 'off') return;
  if (!state.activeSession || state.activeSession.completed) return;
  const cardId = state.activeSession.queue[state.activeSession.currentIndex];
  const card = state.cards.find((c) => c.id === cardId);
  if (!card) return;

  const dir = resolveCardDirection(state.activeSession, card.id);
  const isDeFront = dir === 'DE_TR';

  if (side === 'front' && isDeFront) {
    speak(card.de, 'de-DE', 1.0, state.prefs.deVoiceUri, 'front-normal');
  } else if (side === 'back' && mode === 'both' && !isDeFront) {
    speak(card.de, 'de-DE', 1.0, state.prefs.deVoiceUri, 'back-normal');
  }
}

async function handleRateCard(rating) {
  const session = state.activeSession;
  if (!session || session.completed) return;
  const cardId = session.queue[session.currentIndex];
  const idxInAll = state.cards.findIndex((c) => c.id === cardId);
  if (idxInAll === -1) return;

  stopSpeaking();
  const updated = rateCard(state.cards[idxInAll], rating);
  state.cards[idxInAll] = updated;
  await putCard(updated);

  if (state.connectionConfig?.scriptUrl && state.connectionConfig?.pin) {
    await enqueueOp({
      opId: generateOpId(),
      type: 'upsertCard',
      card: updated,
      ts: updated.updatedAt,
    });
  }

  recordDailyActivity();
  session.stats[rating] = (session.stats[rating] || 0) + 1;

  if (rating === 'again') {
    if (!session.againIds.includes(cardId)) session.againIds.push(cardId);
    // Aynı oturumda birkaç kart sonra tekrar sor
    const insertAt = Math.min(session.queue.length, session.currentIndex + 4);
    session.queue.splice(insertAt, 0, cardId);
  }

  session.flipped = false;
  if (session.currentIndex < session.queue.length - 1) {
    session.currentIndex++;
  } else {
    session.completed = true;
  }

  render();
  await persistSessionSnapshot();
  await refreshSyncStatus();
  if (!session.completed) maybeAutoSpeak('front');
}

async function toggleCardStar(cardId) {
  const idx = state.cards.findIndex((c) => c.id === cardId);
  if (idx === -1) return;
  const updated = {
    ...state.cards[idx],
    favorite: !state.cards[idx].favorite,
    updatedAt: nowIso(),
  };
  state.cards[idx] = updated;
  await putCard(updated);
  if (state.connectionConfig?.scriptUrl && state.connectionConfig?.pin) {
    await enqueueOp({
      opId: generateOpId(),
      type: 'upsertCard',
      card: updated,
      ts: updated.updatedAt,
    });
    await refreshSyncStatus();
    scheduleSync(1500);
  }
  showToast(updated.favorite ? 'Favorilere eklendi' : 'Favorilerden çıkarıldı');
  render();
}

/* ---------- CRUD (Cümle Ekleme / Düzenleme / Silme) ---------- */
async function saveCardFromForm(formEl) {
  const fd = new FormData(formEl);
  const idRaw = String(fd.get('id') || '').trim();
  const previousListName = String(fd.get('previousListName') || '').trim();
  let listName = String(fd.get('listName') || '').trim();
  const newListName = String(fd.get('newListName') || '').trim();
  const de = String(fd.get('de') || '').trim();
  const tr = String(fd.get('tr') || '').trim();
  const note = String(fd.get('note') || '').trim();
  const favorite = String(fd.get('favorite') || 'false') === 'true';

  if (listName === '__NEW__') {
    if (!newListName) {
      showToast('Lütfen yeni liste adı girin.', 'err');
      return;
    }
    if (newListName.startsWith('_')) {
      showToast('Liste adı "_" ile başlayamaz.', 'err');
      return;
    }
    listName = newListName;
    if (!state.lists.some((l) => l.name === listName)) {
      const listObj = { name: listName, order: state.lists.length };
      state.lists.push(listObj);
      await putList(listObj);
      if (!state.selectedLists.includes(listName)) {
        state.selectedLists.push(listName);
        await setMeta('selectedLists', state.selectedLists);
      }
      if (state.connectionConfig?.scriptUrl && state.connectionConfig?.pin) {
        await enqueueOp({ opId: generateOpId(), type: 'createList', name: listName, ts: nowIso() });
      }
    }
  }

  if (!de || !tr) {
    showToast('Almanca ve Türkçe alanları zorunludur.', 'err');
    return;
  }

  const ts = nowIso();
  const isEdit = Boolean(idRaw);
  const existing = isEdit ? state.cards.find((c) => c.id === idRaw) : null;

  const cardObj = existing
    ? {
        ...existing,
        listName,
        de,
        tr,
        note,
        favorite,
        updatedAt: ts,
      }
    : {
        id: generateCardId(listName),
        listName,
        de,
        tr,
        note,
        favorite,
        srsReps: 0,
        srsInterval: 0,
        srsEase: 2.5,
        nextReview: '',
        updatedAt: ts,
        isDemo: state.isDemoMode,
      };

  await putCard(cardObj);
  if (isEdit && existing) {
    const idx = state.cards.findIndex((c) => c.id === idRaw);
    if (idx >= 0) state.cards[idx] = cardObj;
  } else {
    state.cards.unshift(cardObj);
  }

  if (state.connectionConfig?.scriptUrl && state.connectionConfig?.pin) {
    await enqueueOp({
      opId: generateOpId(),
      type: 'upsertCard',
      card:
        isEdit && previousListName && previousListName !== listName
          ? { ...cardObj, previousListName }
          : cardObj,
      ts,
    });
    await refreshSyncStatus();
    scheduleSync(1200);
  }

  const prevY = state.route === 'cards' ? window.scrollY : 0;
  state.modal = null;
  state.desktopEditCard = null;
  showToast(isEdit ? 'Cümle güncellendi' : 'Yeni cümle eklendi', 'ok');
  render();
  if (state.route === 'cards') window.scrollTo({ top: prevY, behavior: 'instant' });
}

async function handleDeleteCard(id, listName) {
  if (!id) return;
  const ok = window.confirm('Bu cümleyi silmek istediğine emin misin?');
  if (!ok) return;

  await deleteCardLocal(id);
  state.cards = state.cards.filter((c) => c.id !== id);
  if (state.activeSession) {
    state.activeSession.queue = state.activeSession.queue.filter((qid) => qid !== id);
    if (state.activeSession.currentIndex >= state.activeSession.queue.length) {
      state.activeSession.currentIndex = Math.max(0, state.activeSession.queue.length - 1);
    }
    if (state.activeSession.queue.length === 0) state.activeSession.completed = true;
  }
  if (state.savedSession?.queue) {
    state.savedSession.queue = state.savedSession.queue.filter((qid) => qid !== id);
    await setMeta('sessionState', state.savedSession);
  }

  if (state.connectionConfig?.scriptUrl && state.connectionConfig?.pin) {
    await enqueueOp({
      opId: generateOpId(),
      type: 'deleteCard',
      id,
      listName,
      updatedAt: nowIso(),
    });
    await refreshSyncStatus();
    scheduleSync(1200);
  }

  const prevY = state.route === 'cards' ? window.scrollY : 0;
  state.modal = null;
  if (state.desktopEditCard?.id === id) state.desktopEditCard = null;
  showToast('Cümle silindi');
  render();
  if (state.route === 'cards') window.scrollTo({ top: prevY, behavior: 'instant' });
}

/* ---------- Dokunmatik Kaydırma (Swipe: Sağa = Bildim, Sola = Tekrar Et) ---------- */
function bindCardSwipe() {
  const cardEl = document.getElementById('study-flip-card');
  if (!cardEl) return;

  const goodBadge = document.getElementById('swipe-badge-good');
  const againBadge = document.getElementById('swipe-badge-again');

  let startX = 0;
  let startY = 0;
  let deltaX = 0;
  let dragging = false;
  let moved = false;
  let isAnimatingSwipe = false;

  const resetSwipeVisuals = () => {
    if (goodBadge) {
      goodBadge.style.opacity = '0';
      goodBadge.style.transform = 'scale(0.92)';
    }
    if (againBadge) {
      againBadge.style.opacity = '0';
      againBadge.style.transform = 'scale(0.92)';
    }
    cardEl.classList.remove('is-swipe-good', 'is-swipe-again');
    cardEl.style.removeProperty('--swipe-strength');
  };

  cardEl.addEventListener(
    'touchstart',
    (e) => {
      if (isAnimatingSwipe) return;
      if (e.target.closest('button')) return;
      const t = e.touches[0];
      // iOS sol kenardan geri kaydırma hareketini bozma
      if (t.clientX < 24) return;
      startX = t.clientX;
      startY = t.clientY;
      deltaX = 0;
      dragging = true;
      moved = false;
    },
    { passive: true }
  );

  cardEl.addEventListener(
    'touchmove',
    (e) => {
      if (!dragging || isAnimatingSwipe) return;
      const t = e.touches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (!moved && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 10) {
        dragging = false;
        resetSwipeVisuals();
        return;
      }
      if (Math.abs(dx) > 10) {
        moved = true;
        deltaX = dx;
        cardEl.classList.add('is-swiping');
        const flipAngle = state.activeSession?.flipped ? 180 : 0;
        cardEl.style.transform = `translateX(${dx * 0.6}px) rotate(${dx * 0.04}deg) rotateY(${flipAngle}deg)`;

        if (dx > 18) {
          const ratio = Math.min(1, (dx - 18) / 72);
          cardEl.classList.add('is-swipe-good');
          cardEl.classList.remove('is-swipe-again');
          cardEl.style.setProperty('--swipe-strength', String(ratio));
          if (goodBadge) {
            goodBadge.style.opacity = String(ratio);
            goodBadge.style.transform = `scale(${0.92 + 0.1 * ratio})`;
          }
          if (againBadge) againBadge.style.opacity = '0';
        } else if (dx < -18) {
          const ratio = Math.min(1, (-dx - 18) / 72);
          cardEl.classList.add('is-swipe-again');
          cardEl.classList.remove('is-swipe-good');
          cardEl.style.setProperty('--swipe-strength', String(ratio));
          if (againBadge) {
            againBadge.style.opacity = String(ratio);
            againBadge.style.transform = `scale(${0.92 + 0.1 * ratio})`;
          }
          if (goodBadge) goodBadge.style.opacity = '0';
        } else {
          resetSwipeVisuals();
        }
      }
    },
    { passive: true }
  );

  cardEl.addEventListener(
    'touchend',
    () => {
      if (!dragging || isAnimatingSwipe) return;
      dragging = false;
      cardEl.classList.remove('is-swiping');
      if (!moved) {
        resetSwipeVisuals();
        cardEl.style.transform = '';
        return;
      }

      cardEl.dataset.justSwiped = '1';
      setTimeout(() => {
        delete cardEl.dataset.justSwiped;
      }, 240);

      const flipAngle = state.activeSession?.flipped ? 180 : 0;

      if (deltaX >= 75) {
        isAnimatingSwipe = true;
        if (goodBadge) goodBadge.style.opacity = '0';
        if (againBadge) againBadge.style.opacity = '0';
        cardEl.classList.add('is-swipe-good');
        cardEl.classList.remove('is-swipe-again');
        cardEl.style.setProperty('--swipe-strength', '1');
        cardEl.style.transition = 'transform 0.18s ease-out, opacity 0.18s ease-out';
        cardEl.style.transform = `translateX(120%) rotate(14deg) rotateY(${flipAngle}deg)`;
        cardEl.style.opacity = '0';
        setTimeout(() => {
          isAnimatingSwipe = false;
          handleRateCard('good');
        }, 180);
      } else if (deltaX <= -75) {
        isAnimatingSwipe = true;
        if (goodBadge) goodBadge.style.opacity = '0';
        if (againBadge) againBadge.style.opacity = '0';
        cardEl.classList.add('is-swipe-again');
        cardEl.classList.remove('is-swipe-good');
        cardEl.style.setProperty('--swipe-strength', '1');
        cardEl.style.transition = 'transform 0.18s ease-out, opacity 0.18s ease-out';
        cardEl.style.transform = `translateX(-120%) rotate(-14deg) rotateY(${flipAngle}deg)`;
        cardEl.style.opacity = '0';
        setTimeout(() => {
          isAnimatingSwipe = false;
          handleRateCard('again');
        }, 180);
      } else {
        resetSwipeVisuals();
        cardEl.style.transform = '';
      }
    },
    { passive: true }
  );

  cardEl.addEventListener(
    'touchcancel',
    () => {
      dragging = false;
      moved = false;
      resetSwipeVisuals();
      cardEl.classList.remove('is-swiping');
      cardEl.style.transform = '';
    },
    { passive: true }
  );
}

/* ---------- Olay Delegasyonu ---------- */
document.addEventListener('click', async (e) => {
  const target = e.target;

  // Header & Modal aksiyonları
  const actionEl = target.closest('[data-action]');
  if (actionEl) {
    const action = actionEl.dataset.action;

    if (action === 'nav') {
      stopSpeaking();
      state.route = actionEl.dataset.route;
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }

    if (action === 'quick-add') {
      state.modal = {
        type: 'card-form',
        draft: {
          id: '',
          listName:
            state.cardsListFilter !== 'ALL'
              ? state.cardsListFilter
              : state.lists[0]?.name || 'Temel Kelimeler',
          de: '',
          tr: '',
          note: '',
          favorite: false,
        },
      };
      renderModal();
      return;
    }

    if (action === 'set-direction') {
      state.direction = actionEl.dataset.dir;
      await setMeta('direction', state.direction);
      render();
      return;
    }

    if (action === 'set-study-filter') {
      state.studyFilter = actionEl.dataset.filter;
      await setMeta('studyFilter', state.studyFilter);
      render();
      return;
    }

    if (action === 'open-single-list') {
      const name = actionEl.dataset.listName;
      if (name) {
        await startStudy({ lists: [name], filter: state.studyFilter, dir: state.direction });
      }
      return;
    }

    if (action === 'toggle-list') {
      const name = actionEl.dataset.listName;
      const set = new Set(state.selectedLists);
      if (set.has(name)) set.delete(name);
      else set.add(name);
      state.selectedLists = Array.from(set);
      await setMeta('selectedLists', state.selectedLists);
      render();
      return;
    }

    if (action === 'study-set-dir' && state.activeSession) {
      state.activeSession.direction = actionEl.dataset.dir;
      state.activeSession.flipped = false;
      render();
      await persistSessionSnapshot();
      return;
    }

    if (action === 'speak' && state.activeSession) {
      e.stopPropagation();
      const cardId = state.activeSession.queue[state.activeSession.currentIndex];
      const card = state.cards.find((c) => c.id === cardId);
      if (!card) return;
      const lang = actionEl.dataset.lang;
      const rate = Number(actionEl.dataset.rate || 1);
      const side = actionEl.dataset.side || 'front';
      const text = lang.startsWith('de') ? card.de : card.tr;
      const token = `${side}-${rate < 1 ? 'slow' : 'normal'}`;
      speak(text, lang, rate, state.prefs.deVoiceUri, token);
      return;
    }

    if (action === 'rate-card') {
      await handleRateCard(actionEl.dataset.rating);
      return;
    }

    if (action === 'cards-list-filter') {
      state.cardsListFilter = actionEl.dataset.list;
      render();
      return;
    }

    if (action === 'cards-status-filter') {
      state.cardsStatusFilter = actionEl.dataset.status;
      render();
      return;
    }

    if (action === 'speak-row') {
      e.stopPropagation();
      speak(actionEl.dataset.text, 'de-DE', 1.0, state.prefs.deVoiceUri, 'row');
      return;
    }

    if (action === 'toggle-row-star') {
      e.stopPropagation();
      await toggleCardStar(actionEl.dataset.id);
      return;
    }

    if (action === 'edit-card') {
      e.stopPropagation();
      const card = state.cards.find((c) => c.id === actionEl.dataset.id);
      if (!card) return;
      const isDesktopSplit = state.route === 'cards' && window.innerWidth >= 960;
      if (isDesktopSplit) {
        state.desktopEditCard = { ...card, previousListName: card.listName };
        render();
      } else {
        state.modal = { type: 'card-form', draft: { ...card, previousListName: card.listName } };
        renderModal();
      }
      return;
    }

    if (action === 'cancel-desktop-edit') {
      state.desktopEditCard = null;
      render();
      return;
    }

    if (action === 'delete-card') {
      e.stopPropagation();
      await handleDeleteCard(actionEl.dataset.id, actionEl.dataset.list);
      return;
    }

    if (action === 'toggle-form-fav') {
      const origin = actionEl.dataset.origin;
      const next = actionEl.getAttribute('aria-checked') !== 'true';
      actionEl.setAttribute('aria-checked', String(next));
      const form = document.getElementById(`form-card-${origin}`);
      if (form) {
        const hidden = form.querySelector('input[name="favorite"]');
        if (hidden) hidden.value = String(next);
      }
      return;
    }

    if (action === 'close-modal') {
      state.modal = null;
      state.connectionTestMsg = null;
      renderModal();
      return;
    }

    if (action === 'close-modal-backdrop' && target.id === 'modal-backdrop') {
      state.modal = null;
      state.connectionTestMsg = null;
      renderModal();
      return;
    }

    if (action === 'set-theme') {
      const setupOpen = Boolean(document.querySelector('.setup-details[open]'));
      state.prefs = { ...state.prefs, theme: actionEl.dataset.themeChoice };
      await setMeta('prefs', state.prefs);
      applyTheme(state.prefs.theme);
      render();
      if (setupOpen) {
        const d = document.querySelector('.setup-details');
        if (d) d.setAttribute('open', '');
      }
      return;
    }
  }

  // Tekil ID butonları
  const idBtn = target.closest('button, #study-flip-card');
  if (!idBtn) return;

  switch (idBtn.id) {
    case 'btn-quick-theme': {
      const currentIsDark = document.documentElement.getAttribute('data-theme') === 'dark';
      state.prefs = { ...state.prefs, theme: currentIsDark ? 'light' : 'dark' };
      await setMeta('prefs', state.prefs);
      applyTheme(state.prefs.theme);
      render();
      break;
    }
    case 'btn-open-settings':
    case 'btn-sync-pill':
    case 'btn-demo-connect':
      state.connectionTestMsg = null;
      state.modal = { type: 'settings' };
      renderModal();
      break;
    case 'btn-toggle-select-all': {
      const allNames = state.lists.map((l) => l.name);
      const isAll = allNames.length > 0 && allNames.every((n) => state.selectedLists.includes(n));
      state.selectedLists = isAll ? [] : allNames;
      await setMeta('selectedLists', state.selectedLists);
      render();
      break;
    }
    case 'btn-toggle-multi-select':
      state.multiSelectMode = !state.multiSelectMode;
      if (state.multiSelectMode) {
        state.selectedLists = [];
      }
      render();
      break;
    case 'btn-start-study': {
      const listsToStudy = state.selectedLists.slice();
      state.multiSelectMode = false;
      await startStudy({ lists: listsToStudy });
      break;
    }
    case 'btn-resume-session':
      resumeSavedSession();
      break;
    case 'btn-home-add-card':
    case 'btn-cards-new':
    case 'btn-cards-empty-add':
      state.modal = {
        type: 'card-form',
        draft: {
          id: '',
          listName:
            state.cardsListFilter !== 'ALL'
              ? state.cardsListFilter
              : state.lists[0]?.name || 'Temel Kelimeler',
          de: '',
          tr: '',
          note: '',
          favorite: false,
        },
      };
      renderModal();
      break;
    case 'btn-study-back':
    case 'btn-summary-home':
      stopSpeaking();
      if (state.activeSession && !state.activeSession.completed) {
        await persistSessionSnapshot();
      }
      state.route = 'home';
      render();
      break;
    case 'btn-study-edit': {
      if (!state.activeSession) break;
      const cid = state.activeSession.queue[state.activeSession.currentIndex];
      const card = state.cards.find((c) => c.id === cid);
      if (card) {
        state.modal = { type: 'card-form', draft: { ...card, previousListName: card.listName } };
        renderModal();
      }
      break;
    }
    case 'btn-study-star': {
      if (!state.activeSession) break;
      const cid = state.activeSession.queue[state.activeSession.currentIndex];
      await toggleCardStar(cid);
      break;
    }
    case 'btn-flip-card':
      flipCurrentCard();
      break;
    case 'study-flip-card':
      if (!idBtn.dataset.justSwiped) {
        flipCurrentCard();
      }
      break;
    case 'btn-study-prev':
      if (state.activeSession && state.activeSession.currentIndex > 0) {
        stopSpeaking();
        state.activeSession.currentIndex--;
        state.activeSession.flipped = false;
        render();
        await persistSessionSnapshot();
        maybeAutoSpeak('front');
      }
      break;
    case 'btn-study-next':
      if (state.activeSession && state.activeSession.currentIndex < state.activeSession.queue.length - 1) {
        stopSpeaking();
        state.activeSession.currentIndex++;
        state.activeSession.flipped = false;
        render();
        await persistSessionSnapshot();
        maybeAutoSpeak('front');
      }
      break;
    case 'btn-study-counts': {
      if (!state.activeSession) break;
      const st = state.activeSession.stats || { good: 0, hard: 0, again: 0 };
      showToast(`Bu oturum: ${st.good} Bildim • ${st.hard} Zorlandım • ${st.again} Tekrar Et (Sağa: Bildim, Sola: Tekrar Et)`);
      break;
    }
    case 'btn-study-shuffle':
      if (state.activeSession && state.activeSession.queue.length > 1) {
        const currentIdx = state.activeSession.currentIndex;
        const head = state.activeSession.queue.slice(0, currentIdx);
        const tail = shuffleArray(state.activeSession.queue.slice(currentIdx));
        state.activeSession.queue = head.concat(tail);
        state.activeSession.flipped = false;
        state.activeSession.shuffle = true;
        showToast('Kalan kartlar karıştırıldı');
        render();
        await persistSessionSnapshot();
      }
      break;
    case 'btn-study-retry-again':
      if (state.activeSession?.againIds?.length) {
        await startStudy({
          lists: state.activeSession.selectedLists,
          filter: 'all',
          dir: state.activeSession.direction,
          customIds: state.activeSession.againIds,
          shuffle: true,
        });
      }
      break;
    case 'btn-study-restart':
      if (state.activeSession) {
        await startStudy({
          lists: state.activeSession.selectedLists,
          filter: state.activeSession.studyFilter,
          dir: state.activeSession.direction,
          shuffle: state.activeSession.shuffle,
        });
      }
      break;
    case 'switch-auto-resume': {
      state.prefs = { ...state.prefs, autoResume: !state.prefs.autoResume };
      await setMeta('prefs', state.prefs);
      renderModal();
      break;
    }
    case 'btn-reset-font-scale': {
      state.prefs = { ...state.prefs, cardFontScale: applyCardFontScale(1) };
      await setMeta('prefs', state.prefs);
      const slider = document.getElementById('range-card-font-scale');
      if (slider) slider.value = '1';
      const label = document.getElementById('label-card-font-scale');
      if (label) label.textContent = '%100';
      const resetBtn = document.getElementById('btn-reset-font-scale');
      if (resetBtn) resetBtn.style.display = 'none';
      break;
    }
    case 'btn-reset-line-height': {
      state.prefs = { ...state.prefs, cardLineHeight: applyCardLineHeight(1.3) };
      await setMeta('prefs', state.prefs);
      const slider = document.getElementById('range-card-line-height');
      if (slider) slider.value = '1.3';
      const label = document.getElementById('label-card-line-height');
      if (label) label.textContent = '1.30';
      const resetBtn = document.getElementById('btn-reset-line-height');
      if (resetBtn) resetBtn.style.display = 'none';
      break;
    }
    case 'btn-test-save-sync': {
      const urlInput = document.getElementById('input-script-url');
      const pinInput = document.getElementById('input-script-pin');
      const scriptUrl = String(urlInput?.value || '').trim();
      const pin = String(pinInput?.value || '').trim();
      if (!scriptUrl || !pin) {
        state.connectionTestMsg = { ok: false, text: 'Lütfen hem Web App URL hem de PIN girin.' };
        renderModal();
        return;
      }
      state.connectionTestMsg = { ok: true, text: 'Bağlantı test ediliyor…' };
      renderModal();
      const check = await testConnection(scriptUrl, pin);
      if (!check.ok) {
        state.connectionTestMsg = { ok: false, text: check.error };
        renderModal();
        return;
      }
      state.connectionConfig = { scriptUrl, pin };
      await setMeta('connectionConfig', state.connectionConfig);
      const synced = await syncNow({
        isFirstConnect: state.isDemoMode,
        onDataUpdated: async () => {
          await reloadFromDb();
        },
      });
      if (synced.ok) {
        await reloadFromDb();
        state.connectionTestMsg = {
          ok: true,
          text: `Bağlandı! ${check.spreadsheetName || 'Tablo'} • ${state.lists.length} liste, ${state.cards.length} cümle eşitlendi.`,
        };
        showToast('Google Tablolar eşitlendi!', 'ok');
        render();
      } else {
        state.connectionTestMsg = { ok: false, text: synced.error || 'Eşitleme başarısız.' };
        renderModal();
      }
      break;
    }
    case 'btn-force-sync': {
      const res = await syncNow({
        onDataUpdated: async () => {
          await reloadFromDb();
        },
      });
      if (res.ok) {
        await reloadFromDb();
        showToast('Tablo ile eşitlendi', 'ok');
        render();
      } else {
        showToast(res.error || 'Şu an eşitlenemedi', 'err');
      }
      break;
    }
    case 'btn-copy-apps-script': {
      try {
        const res = await fetch('./apps-script/Code.gs');
        const code = await res.text();
        await navigator.clipboard.writeText(code);
        showToast('Code.gs panoya kopyalandı!', 'ok');
      } catch (_e) {
        showToast('Kopyalanamadı. Repodaki apps-script/Code.gs dosyasını açabilirsin.', 'err');
      }
      break;
    }
    case 'btn-export-backup': {
      downloadJson(`DE_TR_Kartlar_Yedek_${todayKey()}.json`, {
        exportedAt: nowIso(),
        lists: state.lists,
        cards: state.cards,
        session: state.savedSession,
        dailyHistory: state.dailyHistory,
        streak: state.streak,
      });
      showToast('Yedek dosyası indirildi', 'ok');
      break;
    }
    case 'btn-disconnect-sheet': {
      if (!window.confirm('Google Tablolar bağlantısını bu cihazdan kaldırmak istiyor musun? Yerel kartların silinmez.')) break;
      state.connectionConfig = null;
      await setMeta('connectionConfig', null);
      await refreshSyncStatus();
      state.connectionTestMsg = { ok: true, text: 'Bağlantı bu cihazdan kaldırıldı.' };
      render();
      break;
    }
  }
});

document.addEventListener('submit', async (e) => {
  const form = e.target;
  if (form.matches('[data-card-form="true"]')) {
    e.preventDefault();
    await saveCardFromForm(form);
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.matches('select[name="listName"]')) {
    const origin = t.id.endsWith('modal') ? 'modal' : 'panel';
    const wrap = document.getElementById(`wrap-new-list-${origin}`);
    if (wrap) wrap.style.display = t.value === '__NEW__' ? 'flex' : 'none';
  }
  if (t.id === 'select-auto-tts') {
    state.prefs = { ...state.prefs, autoTts: t.value };
    await setMeta('prefs', state.prefs);
  }
  if (t.id === 'select-de-voice') {
    state.prefs = { ...state.prefs, deVoiceUri: t.value };
    await setMeta('prefs', state.prefs);
  }
  if (t.id === 'range-card-font-scale') {
    state.prefs = { ...state.prefs, cardFontScale: applyCardFontScale(t.value) };
    await setMeta('prefs', state.prefs);
  }
  if (t.id === 'range-card-line-height') {
    state.prefs = { ...state.prefs, cardLineHeight: applyCardLineHeight(t.value) };
    await setMeta('prefs', state.prefs);
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.id === 'range-card-font-scale') {
    const val = applyCardFontScale(t.value);
    state.prefs = { ...state.prefs, cardFontScale: val };
    const label = document.getElementById('label-card-font-scale');
    if (label) label.textContent = `%${Math.round(val * 100)}`;
    const resetBtn = document.getElementById('btn-reset-font-scale');
    if (resetBtn) resetBtn.style.display = Math.abs(val - 1) < 0.01 ? 'none' : '';
    return;
  }
  if (t.id === 'range-card-line-height') {
    const val = applyCardLineHeight(t.value);
    state.prefs = { ...state.prefs, cardLineHeight: val };
    const label = document.getElementById('label-card-line-height');
    if (label) label.textContent = val.toFixed(2);
    const resetBtn = document.getElementById('btn-reset-line-height');
    if (resetBtn) resetBtn.style.display = Math.abs(val - 1.3) < 0.01 ? 'none' : '';
    return;
  }
  if (t.id === 'input-cards-search') {
    state.cardsSearch = t.value;
    const container = document.getElementById('cards-results');
    if (container) {
      container.innerHTML = renderCardsResultsHtml(state);
    } else {
      render();
    }
  }
});

/* ---------- Klavye Kısayolları (Masaüstü) ---------- */
document.addEventListener('keydown', (e) => {
  const tag = e.target?.tagName;
  const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

  if (e.key === 'Escape' && state.modal) {
    state.modal = null;
    renderModal();
    return;
  }

  if (isTyping || state.modal || state.route !== 'study' || !state.activeSession || state.activeSession.completed) {
    return;
  }

  if (e.code === 'Space') {
    e.preventDefault();
    flipCurrentCard();
  } else if (e.key === '1' && state.activeSession.flipped) {
    handleRateCard('again');
  } else if (e.key === '2' && state.activeSession.flipped) {
    handleRateCard('hard');
  } else if (e.key === '3' && state.activeSession.flipped) {
    handleRateCard('good');
  } else if (e.key === 'ArrowLeft') {
    document.getElementById('btn-study-prev')?.click();
  } else if (e.key === 'ArrowRight') {
    document.getElementById('btn-study-next')?.click();
  } else if (e.key.toLowerCase() === 'a') {
    const cardId = state.activeSession.queue[state.activeSession.currentIndex];
    const card = state.cards.find((c) => c.id === cardId);
    if (card) speak(card.de, 'de-DE', 1.0, state.prefs.deVoiceUri, 'front-normal');
  } else if (e.key.toLowerCase() === 'q') {
    const cardId = state.activeSession.queue[state.activeSession.currentIndex];
    const card = state.cards.find((c) => c.id === cardId);
    if (card) speak(card.de, 'de-DE', 0.75, state.prefs.deVoiceUri, 'front-slow');
  } else if (e.key.toLowerCase() === 's') {
    const cardId = state.activeSession.queue[state.activeSession.currentIndex];
    toggleCardStar(cardId);
  } else if (e.key.toLowerCase() === 'e') {
    document.getElementById('btn-study-edit')?.click();
  }
});

/* ---------- Başlatma ---------- */
async function bootstrap() {
  await initDb();
  await reloadFromDb();
  applyTheme(state.prefs.theme);

  onSpeakingChange((token) => {
    state.speakingToken = token;
    if (state.route === 'study') {
      document.querySelectorAll('[data-action="speak"]').forEach((btn) => {
        const side = btn.dataset.side || 'front';
        const isSlow = Number(btn.dataset.rate || 1) < 1;
        const expected = `${side}-${isSlow ? 'slow' : 'normal'}`;
        btn.classList.toggle('is-speaking', token === expected);
      });
    }
  });

  onSyncStatusChange((st) => {
    state.syncStatus = st;
    const pill = document.getElementById('btn-sync-pill');
    if (pill) {
      pill.className = `sync-pill is-${st.state}`;
      const label = pill.querySelector('span:last-child');
      if (label) label.textContent = syncBadgeText(st);
    }
  });

  await refreshSyncStatus();

  if (state.prefs.autoResume && state.savedSession?.queue?.length > 0) {
    resumeSavedSession();
  } else {
    render();
  }

  // Arka planda Google Tablolar eşitleme
  const onDataUpdated = async () => {
    await reloadFromDb();
    if (state.route !== 'study') render();
  };
  bindAutoSyncListeners(onDataUpdated);
  if (state.connectionConfig?.scriptUrl && state.connectionConfig?.pin && navigator.onLine) {
    syncNow({ onDataUpdated }).catch(() => {});
  }

  // Service Worker (Offline-First PWA)
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

bootstrap();
