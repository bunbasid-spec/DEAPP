/**
 * Ana Sayfa Görünümü — Kaldığın Yerden Devam Et, Yön Seçici, Filtre, Çoklu Liste Seçimi
 */

import { icons } from '../icons.js';
import { getCardStatus, isCardDue } from '../srs.js';
import { escapeHtml, formatRelativeTime } from '../utils.js';

function directionLabel(dir) {
  if (dir === 'TR_DE') return 'TR → DE';
  if (dir === 'MIXED') return 'Karışık';
  return 'DE → TR';
}

export function computeListStats(lists, cards) {
  const map = new Map();
  for (const list of lists) {
    map.set(list.name, { name: list.name, total: 0, due: 0, learned: 0, fav: 0 });
  }
  const now = new Date();
  for (const card of cards) {
    if (!map.has(card.listName)) {
      map.set(card.listName, { name: card.listName, total: 0, due: 0, learned: 0, fav: 0 });
    }
    const st = map.get(card.listName);
    st.total++;
    if (isCardDue(card, now)) st.due++;
    if (getCardStatus(card, now) === 'learned') st.learned++;
    if (card.favorite) st.fav++;
  }
  return Array.from(map.values());
}

export function countStudyPool(cards, selectedLists, studyFilter) {
  const set = new Set(selectedLists);
  const now = new Date();
  let count = 0;
  for (const card of cards) {
    if (!set.has(card.listName)) continue;
    if (studyFilter === 'due' && !isCardDue(card, now)) continue;
    if (studyFilter === 'fav' && !card.favorite) continue;
    count++;
  }
  return count;
}

export function renderHomeView(state) {
  const listStats = computeListStats(state.lists, state.cards);
  const selectedSet = new Set(state.selectedLists);
  const validSelectedCount = listStats.filter((l) => selectedSet.has(l.name)).length;
  const allSelected = listStats.length > 0 && validSelectedCount === listStats.length;

  const totalCardsAll = state.cards.length;
  const poolCount = countStudyPool(state.cards, state.selectedLists, state.studyFilter);

  const session = state.savedSession;
  const hasResume =
    session &&
    Array.isArray(session.queue) &&
    session.queue.length > 0 &&
    session.currentIndex >= 0 &&
    session.currentIndex < session.queue.length;

  let resumeTitle = '';
  let resumePct = 0;
  let resumePos = 0;
  let resumeTotal = 0;
  if (hasResume) {
    const sl = Array.isArray(session.selectedLists) ? session.selectedLists : [];
    resumeTitle =
      sl.length === 1
        ? sl[0]
        : sl.length > 1
        ? `${sl.length} Liste Seçili`
        : 'Önceki Oturum';
    resumeTotal = session.queue.length;
    resumePos = Math.min(resumeTotal, Number(session.currentIndex || 0) + 1);
    resumePct = Math.round((resumePos / resumeTotal) * 100);
  }

  const demoBannerHtml = state.isDemoMode
    ? `
      <div class="demo-banner" role="note">
        <span>Örnek 24 cümleyle inceliyorsun. Kendi Google Tablonu bağlayınca verilerin otomatik eşitlenir.</span>
        <button type="button" id="btn-demo-connect">Tablo Bağla</button>
      </div>
    `
    : '';

  const resumeHtml = hasResume
    ? `
      <section class="resume-card" aria-label="Kaldığın yerden devam et">
        <div class="resume-meta">
          <span class="resume-eyebrow">Kaldığın Yerden Devam Et</span>
          <span class="resume-time">${escapeHtml(formatRelativeTime(session.updatedAt))}</span>
        </div>
        <div class="resume-body">
          <div class="resume-info">
            <div class="resume-title">${escapeHtml(resumeTitle)}</div>
            <div class="resume-sub">${escapeHtml(directionLabel(session.direction))} • Kart ${resumePos} / ${resumeTotal}</div>
          </div>
          <button type="button" class="btn-primary resume-cta" id="btn-resume-session">
            Devam Et ${icons.arrowRight(16)}
          </button>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${resumePct}%"></div>
        </div>
      </section>
    `
    : '';

  const isMulti = Boolean(state.multiSelectMode);

  const listsHtml =
    listStats.length === 0
      ? `
        <div class="empty-state">
          <h3>Henüz liste yok</h3>
          <p>Google Tablonda yeni bir sekme oluştur ya da doğrudan uygulama içinden ilk listeni ekle.</p>
          <button type="button" class="btn-primary" id="btn-home-add-card">${icons.plus(18)} İlk Cümleyi Ekle</button>
        </div>
      `
      : listStats
          .map((item) => {
            const isSel = isMulti && selectedSet.has(item.name);
            const pct = item.total > 0 ? Math.round((item.learned / item.total) * 100) : 0;
            const dueBadge =
              item.due > 0
                ? `<span class="list-dot is-amber"></span><span>${item.due} tekrar</span>`
                : `<span class="list-dot is-emerald"></span><span>Tümü güncel</span>`;
            const actionAttr = isMulti ? 'toggle-list' : 'open-single-list';
            const leftControl = isMulti
              ? `<span class="list-check" aria-hidden="true">${icons.check(14)}</span>`
              : '';
            const rightControl = isMulti
              ? `<span class="list-pct">%${pct}</span>`
              : `<span class="list-pct">%${pct}</span><span class="list-chevron" aria-hidden="true">${icons.chevronRight(16)}</span>`;
            return `
              <button
                type="button"
                class="list-card ${isSel ? 'is-selected' : ''}"
                data-action="${actionAttr}"
                data-list-name="${escapeHtml(item.name)}"
                ${isMulti ? `aria-pressed="${isSel ? 'true' : 'false'}"` : ''}
              >
                ${leftControl}
                <div class="list-main">
                  <div class="list-name">${escapeHtml(item.name)}</div>
                  <div class="list-meta">
                    <span>${item.total} cümle</span>
                    <span>•</span>
                    ${dueBadge}
                  </div>
                  <div class="progress-track list-progress-bar">
                    <div class="progress-fill ${pct >= 80 ? 'is-emerald' : ''}" style="width:${pct}%"></div>
                  </div>
                </div>
                ${rightControl}
              </button>
            `;
          })
          .join('');

  const ctaLabel =
    validSelectedCount === 0
      ? 'Liste Seçin'
      : poolCount === 0
      ? 'Bu Filtrede Kart Yok'
      : validSelectedCount === 1
      ? `Seçili Listeyi Çalış (${poolCount} Kart)`
      : `Seçili ${validSelectedCount} Listeyi Çalış (${poolCount} Kart)`;

  const headerActionsHtml =
    listStats.length === 0
      ? ''
      : isMulti
      ? `
          <button type="button" class="btn-link" id="btn-toggle-select-all">${
            allSelected ? 'Seçimi Temizle' : `Tümünü Seç (${totalCardsAll})`
          }</button>
          <button type="button" class="btn-multi-toggle is-active" id="btn-toggle-multi-select">Vazgeç</button>
        `
      : `<button type="button" class="btn-multi-toggle" id="btn-toggle-multi-select">Çoklu Seçim</button>`;

  const stickyBarHtml = isMulti
    ? `
      <div class="sticky-study-bar">
        <button
          type="button"
          class="btn-primary"
          id="btn-start-study"
          ${validSelectedCount === 0 || poolCount === 0 ? 'disabled' : ''}
        >
          ${escapeHtml(ctaLabel)} ${validSelectedCount > 0 && poolCount > 0 ? icons.arrowRight(18) : ''}
        </button>
      </div>
    `
    : '';

  return `
    <div class="home-stack">
      <div class="page-intro">
        <div>
          <h1>Çalışmaya hazır mısın?</h1>
          <p>${totalCardsAll} cümle • ${listStats.length} liste çevrimdışı hazır</p>
        </div>
      </div>

      ${demoBannerHtml}
      ${resumeHtml}

      <section class="home-controls" aria-label="Çalışma ayarları">
        <div class="segmented" role="group" aria-label="Çalışma yönü">
          <button type="button" class="seg-btn ${state.direction === 'DE_TR' ? 'is-active' : ''}" id="btn-dir-de-tr" data-action="set-direction" data-dir="DE_TR">DE → TR</button>
          <button type="button" class="seg-btn ${state.direction === 'TR_DE' ? 'is-active' : ''}" id="btn-dir-tr-de" data-action="set-direction" data-dir="TR_DE">TR → DE</button>
          <button type="button" class="seg-btn ${state.direction === 'MIXED' ? 'is-active' : ''}" id="btn-dir-mixed" data-action="set-direction" data-dir="MIXED">Karışık</button>
        </div>

        <div class="chip-row" role="group" aria-label="Kart filtresi">
          <button type="button" class="chip ${state.studyFilter === 'all' ? 'is-active' : ''}" id="btn-filter-all" data-action="set-study-filter" data-filter="all">Tüm Kartlar</button>
          <button type="button" class="chip ${state.studyFilter === 'due' ? 'is-active' : ''}" id="btn-filter-due" data-action="set-study-filter" data-filter="due">Tekrar Bekleyenler</button>
          <button type="button" class="chip ${state.studyFilter === 'fav' ? 'is-active' : ''}" id="btn-filter-fav" data-action="set-study-filter" data-filter="fav">Favoriler</button>
        </div>
      </section>

      <section aria-label="Listelerim">
        <div class="section-header" style="margin-bottom:12px;">
          <h2>Listelerim</h2>
          <div class="section-actions">
            ${headerActionsHtml}
          </div>
        </div>
        <div class="lists-grid">
          ${listsHtml}
        </div>
      </section>

      ${stickyBarHtml}
    </div>
  `;
}
