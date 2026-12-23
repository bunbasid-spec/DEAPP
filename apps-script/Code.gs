/**
 * DE·TR Kartlar — Google Apps Script Web App Köprüsü (Seçenek A)
 * -------------------------------------------------------------
 * KURULUM:
 * 1. Google E-Tablonuzu açın.
 * 2. Üst menüden Uzantılar -> Apps Komut Dosyası seçin.
 * 3. Varsayılan kodu silip bu dosyanın tamamını yapıştırın.
 * 4. Aşağıdaki ACCESS_PIN değerini kendinize özel bir PIN/şifre ile değiştirin.
 * 5. Sağ üstten Dağıt -> Yeni dağıtım -> Tür: Web uygulaması seçin.
 *    - Şunun olarak çalıştır: Ben (e-posta adresiniz)
 *    - Erişim yetkisi olanlar: Herkes
 * 6. Çıkan Web Uygulaması URL'sini (https://script.google.com/macros/s/.../exec)
 *    DE·TR Kartlar uygulamasında Ayarlar ekranına PIN ile birlikte girin.
 */

const ACCESS_PIN = '1234'; // <-- BURAYI KENDİ ÖZEL PIN'İNİZLE DEĞİŞTİRİN
const SESSION_SHEET_NAME = '_Oturum';
const DEFAULT_HEADERS = [
  'ID',
  'Almanca',
  'Türkçe',
  'Not',
  'Favori',
  'SRS_Tekrar',
  'SRS_Aralik_Gun',
  'SRS_Kolaylik',
  'Sonraki_Tekrar',
  'Guncellenme',
];
const SESSION_HEADERS = ['Anahtar', 'Deger', 'Guncellenme'];

/**
 * Sağlık kontrolü (tarayıcıda URL açıldığında JSON döndürür)
 */
function doGet() {
  return jsonOutput({
    ok: true,
    service: 'DE-TR Kartlar Apps Script',
    version: '1.0.0',
    serverTime: new Date().toISOString(),
  });
}

/**
 * Ana API girişi (CORS preflight tetiklememek için client text/plain ile JSON yollar)
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOutput({ ok: false, error: 'EMPTY_BODY', message: 'İstek gövdesi boş.' });
    }

    const body = JSON.parse(e.postData.contents);
    const pin = String(body.pin || '').trim();

    if (!pin || pin !== String(ACCESS_PIN).trim()) {
      return jsonOutput({
        ok: false,
        error: 'INVALID_PIN',
        message: "Erişim PIN'i hatalı. Lütfen kontrol edin.",
      });
    }

    const action = String(body.action || 'syncPull').trim();
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'ping') {
      const snapshot = readAllData(ss, false);
      return jsonOutput({
        ok: true,
        action: 'ping',
        spreadsheetName: ss.getName(),
        listsCount: snapshot.lists.length,
        cardsCount: snapshot.cards.length,
        serverTime: new Date().toISOString(),
      });
    }

    if (action === 'syncPull') {
      const snapshot = readAllData(ss, true);
      return jsonOutput({
        ok: true,
        action: 'syncPull',
        lists: snapshot.lists,
        cards: snapshot.cards,
        session: snapshot.session,
        serverTime: new Date().toISOString(),
      });
    }

    // Yazma işlemleri için eşzamanlılık kilidi (Telefon + Web aynı anda yazarsa korur)
    const lock = LockService.getScriptLock();
    const locked = lock.tryLock(15000);
    if (!locked) {
      return jsonOutput({
        ok: false,
        error: 'LOCK_TIMEOUT',
        message: 'Tablo şu an başka bir işlemde meşgul. Birkaç saniye sonra tekrar deneyin.',
      });
    }

    try {
      const appliedOpIds = [];

      if (action === 'batchSync') {
        const ops = Array.isArray(body.ops) ? body.ops : [];
        for (let i = 0; i < ops.length; i++) {
          const op = ops[i];
          if (!op || !op.type) continue;
          applyOperation(ss, op);
          if (op.opId) {
            appliedOpIds.push(op.opId);
          }
        }
      } else if (
        action === 'createList' ||
        action === 'upsertCard' ||
        action === 'deleteCard' ||
        action === 'saveSession'
      ) {
        applyOperation(ss, Object.assign({ type: action }, body));
        if (body.opId) {
          appliedOpIds.push(body.opId);
        }
      } else {
        return jsonOutput({
          ok: false,
          error: 'UNKNOWN_ACTION',
          message: 'Bilinmeyen işlem: ' + action,
        });
      }

      SpreadsheetApp.flush();
      const snapshot = readAllData(ss, true);

      return jsonOutput({
        ok: true,
        action: action,
        appliedOpIds: appliedOpIds,
        lists: snapshot.lists,
        cards: snapshot.cards,
        session: snapshot.session,
        serverTime: new Date().toISOString(),
      });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return jsonOutput({
      ok: false,
      error: 'SERVER_ERROR',
      message: err && err.message ? err.message : String(err),
    });
  }
}

/**
 * Tekil senkronizasyon operasyonunu uygular
 */
function applyOperation(ss, op) {
  switch (op.type) {
    case 'createList':
      ensureListSheet(ss, op.name || (op.payload && op.payload.name));
      break;
    case 'upsertCard':
      upsertCardOp(ss, op.card || (op.payload && op.payload.card) || op);
      break;
    case 'deleteCard':
      deleteCardOp(
        ss,
        op.id || (op.payload && op.payload.id),
        op.listName || (op.payload && op.payload.listName),
        op.updatedAt || (op.payload && op.payload.updatedAt)
      );
      break;
    case 'saveSession':
      saveSessionOp(
        ss,
        op.session || (op.payload && op.payload.session) || {},
        op.updatedAt || (op.payload && op.payload.updatedAt)
      );
      break;
  }
}

/**
 * Tüm liste sekmelerini ve _Oturum sekmesini okur
 */
function readAllData(ss, assignMissingIds) {
  const sheets = ss.getSheets();
  const lists = [];
  const cards = [];

  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i];
    const name = sheet.getName();

    // Alt çizgi ile başlayan sekmeler sistem sekmesidir (_Oturum vb.)
    if (name.charAt(0) === '_') continue;

    const info = ensureHeaderRow(sheet);
    const colMap = info.colMap;
    const totalCols = info.headers.length;
    const lastRow = sheet.getLastRow();

    let count = 0;
    let dueCount = 0;
    let learnedCount = 0;
    const nowMs = Date.now();

    if (lastRow >= 2) {
      const dataRange = sheet.getRange(2, 1, lastRow - 1, totalCols);
      const values = dataRange.getValues();
      const idUpdates = [];
      let needsIdWrite = false;

      for (let r = 0; r < values.length; r++) {
        const row = values[r];
        const de = toCellString(row[colMap.de]);
        const tr = toCellString(row[colMap.tr]);

        // Hem Almanca hem Türkçe boşsa atla
        if (!de && !tr) {
          idUpdates.push([toCellString(row[colMap.id])]);
          continue;
        }

        let id = toCellString(row[colMap.id]);
        if (!id) {
          if (assignMissingIds) {
            id = makeCardId(name, r + 2);
            needsIdWrite = true;
          } else {
            id = 'TMP-' + (i + 1) + '-' + (r + 2);
          }
        }
        idUpdates.push([id]);

        const note = colMap.note >= 0 ? toCellString(row[colMap.note]) : '';
        const favorite = colMap.favorite >= 0 ? toBoolean(row[colMap.favorite]) : false;
        const srsReps = colMap.srsReps >= 0 ? toNumber(row[colMap.srsReps], 0) : 0;
        const srsInterval = colMap.srsInterval >= 0 ? toNumber(row[colMap.srsInterval], 0) : 0;
        const srsEase = colMap.srsEase >= 0 ? toNumber(row[colMap.srsEase], 2.5) : 2.5;
        const nextReview = colMap.nextReview >= 0 ? toIsoString(row[colMap.nextReview]) : '';
        const updatedAt = colMap.updatedAt >= 0 ? toIsoString(row[colMap.updatedAt]) : '';

        cards.push({
          id: id,
          listName: name,
          de: de,
          tr: tr,
          note: note,
          favorite: favorite,
          srsReps: srsReps,
          srsInterval: srsInterval,
          srsEase: srsEase > 0 ? srsEase : 2.5,
          nextReview: nextReview,
          updatedAt: updatedAt || new Date().toISOString(),
        });

        count++;
        if (srsReps >= 2 && srsInterval >= 4) {
          learnedCount++;
        }
        if (!nextReview || Date.parse(nextReview) <= nowMs) {
          dueCount++;
        }
      }

      if (assignMissingIds && needsIdWrite && colMap.id >= 0) {
        sheet.getRange(2, colMap.id + 1, idUpdates.length, 1).setValues(idUpdates);
      }
    }

    lists.push({
      name: name,
      count: count,
      dueCount: dueCount,
      learnedCount: learnedCount,
      order: i,
    });
  }

  const session = readSessionSheet(ss);
  return { lists: lists, cards: cards, session: session };
}

/**
 * Yeni kart ekler, mevcut kartı günceller veya başka listeye taşır
 */
function upsertCardOp(ss, payload) {
  if (!payload || !payload.id) return;
  const targetListName = String(payload.listName || '').trim();
  if (!targetListName) return;

  const previousListName = payload.previousListName ? String(payload.previousListName).trim() : '';
  const incomingUpdatedMs = parseTimeMs(payload.updatedAt);

  // Kart başka bir listeye taşındıysa eski sekmeden kaldır
  if (previousListName && previousListName !== targetListName) {
    const oldSheet = ss.getSheetByName(previousListName);
    if (oldSheet) {
      const oldFound = findRowById(oldSheet, payload.id);
      if (oldFound.rowIndex >= 2) {
        const oldMs = parseTimeMs(oldFound.rowUpdatedAt);
        if (incomingUpdatedMs >= oldMs || oldMs === 0) {
          oldSheet.deleteRow(oldFound.rowIndex);
        } else {
          return; // Eski listede daha yeni bir düzenleme var
        }
      }
    }
  }

  const sheet = ensureListSheet(ss, targetListName);
  const info = ensureHeaderRow(sheet);
  const colMap = info.colMap;
  const totalCols = info.headers.length;
  const found = findRowById(sheet, payload.id);

  const rowData = found.rowValues ? found.rowValues.slice(0, totalCols) : new Array(totalCols).fill('');
  while (rowData.length < totalCols) rowData.push('');

  if (found.rowIndex >= 2) {
    const existingMs = parseTimeMs(found.rowUpdatedAt);
    if (incomingUpdatedMs > 0 && existingMs > 0 && incomingUpdatedMs < existingMs) {
      return; // Sunucudaki kayıt daha yeni, üzerine yazma
    }
  }

  if (colMap.id >= 0) rowData[colMap.id] = String(payload.id);
  if (colMap.de >= 0) rowData[colMap.de] = String(payload.de || '');
  if (colMap.tr >= 0) rowData[colMap.tr] = String(payload.tr || '');
  if (colMap.note >= 0) rowData[colMap.note] = String(payload.note || '');
  if (colMap.favorite >= 0) rowData[colMap.favorite] = Boolean(payload.favorite);
  if (colMap.srsReps >= 0) rowData[colMap.srsReps] = toNumber(payload.srsReps, 0);
  if (colMap.srsInterval >= 0) rowData[colMap.srsInterval] = toNumber(payload.srsInterval, 0);
  if (colMap.srsEase >= 0) rowData[colMap.srsEase] = toNumber(payload.srsEase, 2.5);
  if (colMap.nextReview >= 0) rowData[colMap.nextReview] = payload.nextReview ? String(payload.nextReview) : '';
  if (colMap.updatedAt >= 0) rowData[colMap.updatedAt] = payload.updatedAt ? String(payload.updatedAt) : new Date().toISOString();

  if (found.rowIndex >= 2) {
    sheet.getRange(found.rowIndex, 1, 1, totalCols).setValues([rowData]);
  } else {
    sheet.appendRow(rowData);
  }
}

/**
 * Kartı siler (idempotent: zaten silinmişse hata vermez)
 */
function deleteCardOp(ss, id, listName, updatedAt) {
  if (!id) return;
  const targetId = String(id).trim();
  const incomingMs = parseTimeMs(updatedAt);

  if (listName) {
    const sheet = ss.getSheetByName(String(listName).trim());
    if (sheet) {
      const found = findRowById(sheet, targetId);
      if (found.rowIndex >= 2) {
        const existingMs = parseTimeMs(found.rowUpdatedAt);
        if (!incomingMs || !existingMs || incomingMs >= existingMs) {
          sheet.deleteRow(found.rowIndex);
        }
        return;
      }
    }
  }

  // Liste adı değişmişse tüm listelerde ara
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i];
    if (sheet.getName().charAt(0) === '_') continue;
    const found = findRowById(sheet, targetId);
    if (found.rowIndex >= 2) {
      const existingMs = parseTimeMs(found.rowUpdatedAt);
      if (!incomingMs || !existingMs || incomingMs >= existingMs) {
        sheet.deleteRow(found.rowIndex);
      }
      return;
    }
  }
}

/**
 * _Oturum sekmesinden kaldığın yer ve günlük seri bilgisini okur
 */
function readSessionSheet(ss) {
  const sheet = ensureSessionSheet(ss);
  const lastRow = sheet.getLastRow();
  const raw = {};
  let latestMs = 0;

  if (lastRow >= 2) {
    const values = sheet.getRange(2, 1, lastRow - 1, 3).getValues();
    for (let r = 0; r < values.length; r++) {
      const key = toCellString(values[r][0]);
      if (!key) continue;
      const val = toCellString(values[r][1]);
      const ts = toIsoString(values[r][2]);
      raw[key] = val;
      const ms = parseTimeMs(ts);
      if (ms > latestMs) latestMs = ms;
    }
  }

  const updatedIso = raw.oturum_guncellenme || (latestMs > 0 ? new Date(latestMs).toISOString() : '');

  let order = [];
  if (raw.oturum_sirasi) {
    try {
      const parsed = JSON.parse(raw.oturum_sirasi);
      if (Array.isArray(parsed)) order = parsed;
    } catch (_e) {
      order = raw.oturum_sirasi.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    }
  }

  let history = {};
  if (raw.gunluk_gecmis) {
    try {
      const parsedHist = JSON.parse(raw.gunluk_gecmis);
      if (parsedHist && typeof parsedHist === 'object') history = parsedHist;
    } catch (_e) {}
  }

  let streak = { count: 0, lastDate: '' };
  if (raw.gunluk_seri) {
    try {
      const parsedStreak = JSON.parse(raw.gunluk_seri);
      if (parsedStreak && typeof parsedStreak === 'object') streak = parsedStreak;
    } catch (_e) {}
  }

  const selectedLists = raw.secili_listeler
    ? raw.secili_listeler.split('|').map(function (s) { return s.trim(); }).filter(Boolean)
    : [];

  let stats = { good: 0, hard: 0, again: 0 };
  let againIds = [];
  if (raw.oturum_istatistik) {
    try {
      const parsedStats = JSON.parse(raw.oturum_istatistik);
      if (parsedStats && typeof parsedStats === 'object') {
        if (parsedStats.stats && typeof parsedStats.stats === 'object') {
          stats = {
            good: toNumber(parsedStats.stats.good, 0),
            hard: toNumber(parsedStats.stats.hard, 0),
            again: toNumber(parsedStats.stats.again, 0),
          };
        }
        if (Array.isArray(parsedStats.againIds)) {
          againIds = parsedStats.againIds;
        }
      }
    } catch (_e) {}
  }

  return {
    selectedLists: selectedLists,
    direction: raw.yon || 'DE_TR',
    lastCardId: raw.son_kart_id || '',
    shuffle: toBoolean(raw.karistir),
    queue: order,
    currentIndex: toNumber(raw.oturum_index, 0),
    studyFilter: raw.oturum_filtre || 'all',
    studyMode: raw.oturum_mod || 'DE_TR',
    stats: stats,
    againIds: againIds,
    streak: streak,
    dailyHistory: history,
    updatedAt: updatedIso,
  };
}

/**
 * _Oturum sekmesine kaldığın yer ve seri bilgisini kaydeder
 */
function saveSessionOp(ss, sessionObj, updatedAt) {
  if (!sessionObj || typeof sessionObj !== 'object') return;
  const sheet = ensureSessionSheet(ss);
  const current = readSessionSheet(ss);
  const incomingIso = updatedAt || sessionObj.updatedAt || new Date().toISOString();
  const incomingMs = parseTimeMs(incomingIso);
  const currentMs = parseTimeMs(current.updatedAt);

  // Eğer sunucudaki oturum daha yeniyse sadece günlük geçmişi/seriyi koruyarak birleştir
  const allowOverwriteSession = !currentMs || !incomingMs || incomingMs >= currentMs;

  const updates = {};
  if (allowOverwriteSession) {
    if (Array.isArray(sessionObj.selectedLists)) {
      updates.secili_listeler = sessionObj.selectedLists.join('|');
    }
    if (sessionObj.direction !== undefined) {
      updates.yon = String(sessionObj.direction);
    }
    if (sessionObj.lastCardId !== undefined) {
      updates.son_kart_id = String(sessionObj.lastCardId || '');
    }
    if (sessionObj.shuffle !== undefined) {
      updates.karistir = sessionObj.shuffle ? 'TRUE' : 'FALSE';
    }
    if (Array.isArray(sessionObj.queue)) {
      updates.oturum_sirasi = JSON.stringify(sessionObj.queue);
    }
    if (sessionObj.currentIndex !== undefined) {
      updates.oturum_index = String(toNumber(sessionObj.currentIndex, 0));
    }
    if (sessionObj.studyFilter !== undefined) {
      updates.oturum_filtre = String(sessionObj.studyFilter);
    }
    if (sessionObj.studyMode !== undefined) {
      updates.oturum_mod = String(sessionObj.studyMode);
    }
    if (sessionObj.stats && typeof sessionObj.stats === 'object') {
      updates.oturum_istatistik = JSON.stringify({
        stats: {
          good: toNumber(sessionObj.stats.good, 0),
          hard: toNumber(sessionObj.stats.hard, 0),
          again: toNumber(sessionObj.stats.again, 0),
        },
        againIds: Array.isArray(sessionObj.againIds) ? sessionObj.againIds : [],
      });
    }
    updates.oturum_guncellenme = incomingIso;
  }

  // Günlük geçmişi tarih anahtarıyla maksimum değeri alarak birleştir
  if (sessionObj.dailyHistory && typeof sessionObj.dailyHistory === 'object') {
    const mergedHist = Object.assign({}, current.dailyHistory || {});
    Object.keys(sessionObj.dailyHistory).forEach(function (dateKey) {
      const a = toNumber(mergedHist[dateKey], 0);
      const b = toNumber(sessionObj.dailyHistory[dateKey], 0);
      mergedHist[dateKey] = Math.max(a, b);
    });
    updates.gunluk_gecmis = JSON.stringify(mergedHist);
  }

  if (sessionObj.streak && typeof sessionObj.streak === 'object') {
    const curStreak = current.streak || { count: 0, lastDate: '' };
    const incStreak = sessionObj.streak;
    if (!curStreak.lastDate || String(incStreak.lastDate || '') >= String(curStreak.lastDate || '')) {
      updates.gunluk_seri = JSON.stringify({
        count: Math.max(
          String(incStreak.lastDate) === String(curStreak.lastDate) ? toNumber(curStreak.count, 0) : 0,
          toNumber(incStreak.count, 0)
        ),
        lastDate: String(incStreak.lastDate || ''),
      });
    }
  }

  const keysToWrite = Object.keys(updates);
  if (keysToWrite.length === 0) return;

  const lastRow = sheet.getLastRow();
  const existingMap = {};
  if (lastRow >= 2) {
    const rows = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let r = 0; r < rows.length; r++) {
      const k = toCellString(rows[r][0]);
      if (k) existingMap[k] = r + 2;
    }
  }

  for (let i = 0; i < keysToWrite.length; i++) {
    const key = keysToWrite[i];
    const rowValues = [key, updates[key], incomingIso];
    if (existingMap[key]) {
      sheet.getRange(existingMap[key], 1, 1, 3).setValues([rowValues]);
    } else {
      sheet.appendRow(rowValues);
    }
  }
}

/**
 * Liste sekmesini garanti eder (yoksa biçimli başlıkla oluşturur)
 */
function ensureListSheet(ss, name) {
  const cleanName = String(name || '').trim().slice(0, 90);
  if (!cleanName || cleanName.charAt(0) === '_') {
    throw new Error('Geçersiz liste adı: ' + cleanName);
  }
  let sheet = ss.getSheetByName(cleanName);
  if (!sheet) {
    sheet = ss.insertSheet(cleanName);
    sheet.getRange(1, 1, 1, DEFAULT_HEADERS.length).setValues([DEFAULT_HEADERS]);
    const headerRange = sheet.getRange(1, 1, 1, DEFAULT_HEADERS.length);
    headerRange.setBackground('#1E293B');
    headerRange.setFontColor('#FFFFFF');
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else {
    ensureHeaderRow(sheet);
  }
  return sheet;
}

/**
 * _Oturum sistem sekmesini garanti eder
 */
function ensureSessionSheet(ss) {
  let sheet = ss.getSheetByName(SESSION_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SESSION_SHEET_NAME);
    sheet.getRange(1, 1, 1, SESSION_HEADERS.length).setValues([SESSION_HEADERS]);
    const headerRange = sheet.getRange(1, 1, 1, SESSION_HEADERS.length);
    headerRange.setBackground('#334155');
    headerRange.setFontColor('#FFFFFF');
    headerRange.setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Başlık satırını okur, eksik sistem sütunlarını tamamlar ve sütun indeks haritası döndürür
 */
function ensureHeaderRow(sheet) {
  const lastCol = Math.max(sheet.getLastColumn(), 0);
  let headers = [];

  if (sheet.getLastRow() >= 1 && lastCol >= 1) {
    headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(toCellString);
  }

  const allEmpty = headers.length === 0 || headers.every(function (h) { return !h; });
  if (allEmpty) {
    sheet.getRange(1, 1, 1, DEFAULT_HEADERS.length).setValues([DEFAULT_HEADERS]);
    sheet.setFrozenRows(1);
    headers = DEFAULT_HEADERS.slice();
  }

  let colMap = buildColumnMap(headers);
  const requiredFields = [
    ['id', 'ID'],
    ['de', 'Almanca'],
    ['tr', 'Türkçe'],
    ['note', 'Not'],
    ['favorite', 'Favori'],
    ['srsReps', 'SRS_Tekrar'],
    ['srsInterval', 'SRS_Aralik_Gun'],
    ['srsEase', 'SRS_Kolaylik'],
    ['nextReview', 'Sonraki_Tekrar'],
    ['updatedAt', 'Guncellenme'],
  ];

  const addedHeaders = [];
  for (let i = 0; i < requiredFields.length; i++) {
    const key = requiredFields[i][0];
    const label = requiredFields[i][1];
    if (colMap[key] === -1) {
      colMap[key] = headers.length;
      headers.push(label);
      addedHeaders.push(label);
    }
  }

  if (addedHeaders.length > 0) {
    const startCol = headers.length - addedHeaders.length + 1;
    sheet.getRange(1, startCol, 1, addedHeaders.length).setValues([addedHeaders]);
  }

  return { headers: headers, colMap: colMap };
}

/**
 * Türkçe karakter toleranslı başlık eşleştirmesi
 */
function buildColumnMap(headers) {
  const map = {
    id: -1,
    de: -1,
    tr: -1,
    note: -1,
    favorite: -1,
    srsReps: -1,
    srsInterval: -1,
    srsEase: -1,
    nextReview: -1,
    updatedAt: -1,
  };

  for (let i = 0; i < headers.length; i++) {
    const norm = normalizeKey(headers[i]);
    if (map.id === -1 && (norm === 'id' || norm === 'kartid' || norm === 'no')) map.id = i;
    else if (map.de === -1 && (norm === 'almanca' || norm === 'de' || norm === 'german' || norm === 'deutsch')) map.de = i;
    else if (map.tr === -1 && (norm === 'turkce' || norm === 'tr' || norm === 'turkish')) map.tr = i;
    else if (map.note === -1 && (norm === 'not' || norm === 'ipucu' || norm === 'notipucu' || norm === 'note' || norm === 'hint')) map.note = i;
    else if (map.favorite === -1 && (norm === 'favori' || norm === 'yildiz' || norm === 'zor' || norm === 'favorite' || norm === 'star')) map.favorite = i;
    else if (map.srsReps === -1 && (norm === 'srstekrar' || norm === 'tekrarsayisi' || norm === 'tekrar' || norm === 'reps')) map.srsReps = i;
    else if (map.srsInterval === -1 && (norm === 'srsaralikgun' || norm === 'srsaralik' || norm === 'aralik' || norm === 'interval')) map.srsInterval = i;
    else if (map.srsEase === -1 && (norm === 'srskolaylik' || norm === 'kolaylik' || norm === 'ease')) map.srsEase = i;
    else if (map.nextReview === -1 && (norm === 'sonrakitekrar' || norm === 'nextreview' || norm === 'tekrartarihi')) map.nextReview = i;
    else if (map.updatedAt === -1 && (norm === 'guncellenme' || norm === 'songuncelleme' || norm === 'updatedat')) map.updatedAt = i;
  }

  return map;
}

function findRowById(sheet, targetId) {
  const info = ensureHeaderRow(sheet);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2 || info.colMap.id === -1) {
    return { rowIndex: -1, rowValues: null, rowUpdatedAt: '' };
  }
  const values = sheet.getRange(2, 1, lastRow - 1, info.headers.length).getValues();
  for (let r = 0; r < values.length; r++) {
    if (toCellString(values[r][info.colMap.id]) === String(targetId)) {
      return {
        rowIndex: r + 2,
        rowValues: values[r],
        rowUpdatedAt: info.colMap.updatedAt >= 0 ? toIsoString(values[r][info.colMap.updatedAt]) : '',
      };
    }
  }
  return { rowIndex: -1, rowValues: null, rowUpdatedAt: '' };
}

function makeCardId(listName, rowNum) {
  const prefix = normalizeKey(listName).replace(/[^a-z0-9]/g, '').slice(0, 3).toUpperCase() || 'KRT';
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return prefix + '-' + rowNum + '-' + rand;
}

function normalizeKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/i\u0307/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '');
}

function toCellString(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return val.toISOString();
  return String(val).trim();
}

function toIsoString(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !isNaN(val.getTime())) return val.toISOString();
  const s = String(val).trim();
  if (!s) return '';
  const ms = Date.parse(s);
  return isNaN(ms) ? s : new Date(ms).toISOString();
}

function parseTimeMs(val) {
  if (!val) return 0;
  const ms = Date.parse(String(val));
  return isNaN(ms) ? 0 : ms;
}

function toBoolean(val) {
  if (typeof val === 'boolean') return val;
  const s = normalizeKey(val);
  return s === 'true' || s === 'evet' || s === '1' || s === 'yes' || s === 'dogru';
}

function toNumber(val, fallback) {
  if (typeof val === 'number' && !isNaN(val)) return val;
  const normalized = String(val === null || val === undefined ? '' : val).replace(',', '.').trim();
  if (!normalized) return fallback;
  const n = Number(normalized);
  return isNaN(n) ? fallback : n;
}

function jsonOutput(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
