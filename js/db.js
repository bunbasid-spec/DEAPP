/**
 * IndexedDB Yerel Veritabanı — Offline-First mimari için kalıcı depo.
 * Mağazalar: cards, lists, syncQueue, meta
 */

import { SAMPLE_CARDS, SAMPLE_LISTS } from '../data/sample-data.js';

const DB_NAME = 'detr_kartlar_db';
const DB_VERSION = 1;

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('cards')) {
        const cardsStore = db.createObjectStore('cards', { keyPath: 'id' });
        cardsStore.createIndex('by_list', 'listName', { unique: false });
      }
      if (!db.objectStoreNames.contains('lists')) {
        db.createObjectStore('lists', { keyPath: 'name' });
      }
      if (!db.objectStoreNames.contains('syncQueue')) {
        const queueStore = db.createObjectStore('syncQueue', { keyPath: 'opId' });
        queueStore.createIndex('by_ts', 'ts', { unique: false });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

function reqPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function initDb() {
  const db = await openDb();
  const initialized = await getMeta('initialized', false);
  const existingCards = await getAllCards();
  const existingLists = await getAllLists();

  if (!initialized && existingCards.length === 0 && existingLists.length === 0) {
    const tx = db.transaction(['lists', 'cards', 'meta'], 'readwrite');
    const listsStore = tx.objectStore('lists');
    const cardsStore = tx.objectStore('cards');
    const metaStore = tx.objectStore('meta');

    for (const list of SAMPLE_LISTS) {
      listsStore.put(list);
    }
    for (const card of SAMPLE_CARDS) {
      cardsStore.put(card);
    }
    metaStore.put({ key: 'initialized', value: true });
    metaStore.put({ key: 'isDemoMode', value: true });
    metaStore.put({
      key: 'sessionState',
      value: {
        selectedLists: ['Temel Kelimeler', 'Geniş Cümle Arşivi'],
        direction: 'DE_TR',
        studyFilter: 'all',
        shuffle: false,
        queue: ['TK-001', 'TK-002', 'TK-004', 'GA-001', 'GA-002', 'GA-004', 'GA-005', 'GA-007'],
        currentIndex: 2,
        lastCardId: 'TK-004',
        studyMode: 'DE_TR',
        updatedAt: '2026-12-22T15:00:00.000Z',
      },
    });
    await txDone(tx);
  }
  return db;
}

export async function getAllCards() {
  const db = await openDb();
  const tx = db.transaction('cards', 'readonly');
  const result = await reqPromise(tx.objectStore('cards').getAll());
  return result || [];
}

export async function putCard(card) {
  const db = await openDb();
  const tx = db.transaction('cards', 'readwrite');
  tx.objectStore('cards').put(card);
  await txDone(tx);
  return card;
}

export async function putCardsBulk(cards) {
  const db = await openDb();
  const tx = db.transaction('cards', 'readwrite');
  const store = tx.objectStore('cards');
  for (const card of cards) {
    store.put(card);
  }
  await txDone(tx);
}

export async function deleteCardLocal(id) {
  const db = await openDb();
  const tx = db.transaction('cards', 'readwrite');
  tx.objectStore('cards').delete(id);
  await txDone(tx);
}

export async function getAllLists() {
  const db = await openDb();
  const tx = db.transaction('lists', 'readonly');
  const result = await reqPromise(tx.objectStore('lists').getAll());
  return (result || []).sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.name.localeCompare(b.name, 'tr'));
}

export async function putList(list) {
  const db = await openDb();
  const tx = db.transaction('lists', 'readwrite');
  tx.objectStore('lists').put(list);
  await txDone(tx);
  return list;
}

export async function clearDemoDataAndQueue() {
  const db = await openDb();
  const tx = db.transaction(['cards', 'lists', 'syncQueue', 'meta'], 'readwrite');
  tx.objectStore('cards').clear();
  tx.objectStore('lists').clear();
  tx.objectStore('syncQueue').clear();
  tx.objectStore('meta').put({ key: 'isDemoMode', value: false });
  await txDone(tx);
}

export async function replaceAllFromServer(serverLists, serverCards, pendingOps = []) {
  const db = await openDb();
  const tx = db.transaction(['lists', 'cards', 'meta'], 'readwrite');
  const listsStore = tx.objectStore('lists');
  const cardsStore = tx.objectStore('cards');

  // Sunucudan gelen veri üzerine uçuş sırasında eklenmiş yerel işlemleri koru
  const cardMap = new Map();
  for (const sc of serverCards || []) {
    cardMap.set(sc.id, { ...sc, isDemo: false });
  }

  const listMap = new Map();
  for (const sl of serverLists || []) {
    listMap.set(sl.name, { name: sl.name, order: sl.order ?? listMap.size, isDemo: false });
  }

  for (const op of pendingOps) {
    if (op.type === 'createList' && op.name && !listMap.has(op.name)) {
      listMap.set(op.name, { name: op.name, order: listMap.size, isDemo: false });
    } else if (op.type === 'upsertCard' && op.card && op.card.id) {
      const existing = cardMap.get(op.card.id);
      const opMs = Date.parse(op.card.updatedAt || op.ts || '') || 0;
      const srvMs = Date.parse(existing?.updatedAt || '') || 0;
      if (!existing || opMs >= srvMs) {
        cardMap.set(op.card.id, { ...op.card, isDemo: false });
        if (op.card.listName && !listMap.has(op.card.listName)) {
          listMap.set(op.card.listName, { name: op.card.listName, order: listMap.size, isDemo: false });
        }
      }
    } else if (op.type === 'deleteCard' && op.id) {
      const existing = cardMap.get(op.id);
      const opMs = Date.parse(op.updatedAt || op.ts || '') || 0;
      const srvMs = Date.parse(existing?.updatedAt || '') || 0;
      if (!existing || opMs >= srvMs) {
        cardMap.delete(op.id);
      }
    }
  }

  listsStore.clear();
  for (const l of listMap.values()) {
    listsStore.put(l);
  }
  cardsStore.clear();
  for (const c of cardMap.values()) {
    cardsStore.put(c);
  }
  tx.objectStore('meta').put({ key: 'isDemoMode', value: false });
  await txDone(tx);

  return {
    lists: Array.from(listMap.values()).sort((a, b) => (a.order ?? 999) - (b.order ?? 999)),
    cards: Array.from(cardMap.values()),
  };
}

export async function enqueueOp(op) {
  const db = await openDb();
  const tx = db.transaction('syncQueue', 'readwrite');
  tx.objectStore('syncQueue').put({
    ...op,
    ts: op.ts || new Date().toISOString(),
  });
  await txDone(tx);
}

export async function getQueue() {
  const db = await openDb();
  const tx = db.transaction('syncQueue', 'readonly');
  const ops = await reqPromise(tx.objectStore('syncQueue').getAll());
  return (ops || []).sort((a, b) => (a.ts || '').localeCompare(b.ts || ''));
}

export async function clearAppliedOps(opIds = []) {
  if (!opIds.length) return;
  const db = await openDb();
  const tx = db.transaction('syncQueue', 'readwrite');
  const store = tx.objectStore('syncQueue');
  for (const id of opIds) {
    store.delete(id);
  }
  await txDone(tx);
}

export async function getMeta(key, fallback = null) {
  const db = await openDb();
  const tx = db.transaction('meta', 'readonly');
  const row = await reqPromise(tx.objectStore('meta').get(key));
  return row ? row.value : fallback;
}

export async function setMeta(key, value) {
  const db = await openDb();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ key, value });
  await txDone(tx);
  return value;
}
