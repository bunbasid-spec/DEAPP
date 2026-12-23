/**
 * Kartlarım Görünümü — Liste Filtreleri, TR/DE Arama, Ekle/Düzenle/Sil (Masaüstü Yan Panel / Mobil Sheet)
 */

import { icons } from '../icons.js';
import { getCardStatus, getStatusLabelTr } from '../srs.js';
import { escapeHtml, formatNextReviewLabel, normalizeForSearch } from '../utils.js';

export function getFilteredCards(state) {
  const q = normalizeForSearch(state.cardsSearch);
  const listFilter = state.cardsListFilter;
  const statusFilter = state.cardsStatusFilter;
  const now = new Date();

  return state.cards.filter((card) => {
    if (listFilter !== 'ALL' && card.listName !== listFilter) return false;
    if (statusFilter === 'fav' && !card.favorite) return false;
    if (statusFilter !== 'all' && statusFilter !== 'fav') {
      const st = getCardStatus(card, now);
      if (st !== statusFilter) return false;
    }
    if (q) {
      const hay = normalizeForSearch(`${card.de} ${card.tr} ${card.note || ''} ${card.listName}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function renderCardFormHtml(lists, draft, { isModal = false } = {}) {
  const isNew = !draft || !draft.id;
  const selectedList = draft?.listName || (lists[0]?.name ?? '');
  const listOptions = lists
    .map(
      (l) =>
        `<option value="${escapeHtml(l.name)}" ${l.name === selectedList ? 'selected' : ''}>${escapeHtml(
          l.name
        )}</option>`
    )
    .join('');

  const idPrefix = isModal ? 'modal' : 'panel';

  return `
    <form class="form-stack" id="form-card-${idPrefix}" data-card-form="true" data-origin="${idPrefix}">
      <input type="hidden" name="id" value="${escapeHtml(draft?.id || '')}">
      <input type="hidden" name="previousListName" value="${escapeHtml(draft?.previousListName || draft?.listName || '')}">

      <div class="field">
        <label class="field-label" for="input-list-${idPrefix}">Liste</label>
        <select class="select" id="input-list-${idPrefix}" name="listName">
          ${listOptions}
          <option value="__NEW__">+ Yeni Liste Oluştur...</option>
        </select>
      </div>

      <div class="field" id="wrap-new-list-${idPrefix}" style="display:none;">
        <label class="field-label" for="input-new-list-${idPrefix}">Yeni Liste Adı</label>
        <input class="input" type="text" id="input-new-list-${idPrefix}" name="newListName" placeholder="Örn: İş Almancası">
      </div>

      <div class="field">
        <label class="field-label" for="input-de-${idPrefix}">Almanca (DE)</label>
        <textarea class="textarea" id="input-de-${idPrefix}" name="de" rows="2" placeholder="Almanca kelime veya cümle..." required>${escapeHtml(
    draft?.de || ''
  )}</textarea>
      </div>

      <div class="field">
        <label class="field-label" for="input-tr-${idPrefix}">Türkçe (TR)</label>
        <textarea class="textarea" id="input-tr-${idPrefix}" name="tr" rows="2" placeholder="Türkçe karşılığı..." required>${escapeHtml(
    draft?.tr || ''
  )}</textarea>
      </div>

      <div class="field">
        <label class="field-label" for="input-note-${idPrefix}">Not / İpucu (Opsiyonel)</label>
        <input class="input" type="text" id="input-note-${idPrefix}" name="note" placeholder="Artikel, resmi hitap veya dilbilgisi ipucu" value="${escapeHtml(
    draft?.note || ''
  )}">
      </div>

      <div class="toggle-row">
        <div class="toggle-row-text">
          <strong>Favori / Zor Kart</strong>
          <span>Çalışırken kolayca filtrelemek için işaretle</span>
        </div>
        <button
          type="button"
          class="switch"
          role="switch"
          data-action="toggle-form-fav"
          data-origin="${idPrefix}"
          aria-checked="${draft?.favorite ? 'true' : 'false'}"
          aria-label="Favori olarak işaretle"
        ></button>
        <input type="hidden" name="favorite" value="${draft?.favorite ? 'true' : 'false'}">
      </div>

      <div class="form-actions">
        ${
          !isNew
            ? `<button type="button" class="btn-danger-soft" data-action="delete-card" data-id="${escapeHtml(
                draft.id
              )}" data-list="${escapeHtml(draft.listName)}">${icons.trash(16)} Sil</button>`
            : '<span></span>'
        }
        <div class="form-actions-right">
          ${
            !isModal && !isNew
              ? `<button type="button" class="btn-secondary" data-action="cancel-desktop-edit">Vazgeç</button>`
              : ''
          }
          <button type="submit" class="btn-primary" id="btn-save-card-${idPrefix}">Kaydet</button>
        </div>
      </div>
    </form>
  `;
}

export function renderCardsResultsHtml(state) {
  const filtered = getFilteredCards(state);
  const now = new Date();

  const globalNumberMap = new Map();
  const listNumberMap = new Map();
  const listCounters = new Map();
  state.cards.forEach((c, idx) => {
    globalNumberMap.set(c.id, idx + 1);
    const nextListNum = (listCounters.get(c.listName) || 0) + 1;
    listCounters.set(c.listName, nextListNum);
    listNumberMap.set(c.id, nextListNum);
  });
  const useListNumbers = state.cardsListFilter !== 'ALL';

  const rowsHtml =
    filtered.length === 0
      ? `
        <div class="empty-state">
          <h3>Sonuç bulunamadı</h3>
          <p>Arama metnini değiştirebilir veya yeni bir cümle ekleyebilirsin.</p>
          <button type="button" class="btn-primary" id="btn-cards-empty-add">${icons.plus(18)} Yeni Cümle Ekle</button>
        </div>
      `
      : `
        <div class="card-rows">
          ${filtered
            .map((card) => {
              const st = getCardStatus(card, now);
              const badgeLabel = st === 'due' ? 'Tekrar: Bugün' : getStatusLabelTr(st);
              const reviewHint = st === 'learned' ? ` • ${formatNextReviewLabel(card.nextReview)}` : '';
              const isSelected = state.desktopEditCard?.id === card.id;
              const num = useListNumbers ? listNumberMap.get(card.id) : globalNumberMap.get(card.id);
              return `
                <article class="card-row ${isSelected ? 'is-selected' : ''}" data-card-id="${escapeHtml(card.id)}">
                  <div class="card-row-body" data-action="edit-card" data-id="${escapeHtml(card.id)}">
                    <div class="card-row-head">
                      <span class="card-row-num">#${num}</span>
                      <div class="card-row-de">${escapeHtml(card.de)}</div>
                    </div>
                    <div class="card-row-tr">${escapeHtml(card.tr)}</div>
                    <div class="card-row-meta">
                      <span class="status-badge is-${st}">${escapeHtml(badgeLabel)}</span>
                      <span>${escapeHtml(card.listName)}${escapeHtml(reviewHint)}</span>
                    </div>
                  </div>
                  <div class="card-row-actions">
                    <button type="button" class="icon-btn is-ghost" data-action="speak-row" data-text="${escapeHtml(
                      card.de
                    )}" aria-label="Almanca oku">${icons.speaker(17)}</button>
                    <button type="button" class="icon-btn is-ghost ${card.favorite ? 'is-starred' : ''}" data-action="toggle-row-star" data-id="${escapeHtml(
                      card.id
                    )}" aria-label="Favori">${icons.star(17, card.favorite)}</button>
                    <button type="button" class="icon-btn is-ghost" data-action="edit-card" data-id="${escapeHtml(
                      card.id
                    )}" aria-label="Düzenle">${icons.edit(17)}</button>
                    <button type="button" class="icon-btn is-ghost is-danger" data-action="delete-card" data-id="${escapeHtml(
                      card.id
                    )}" data-list="${escapeHtml(card.listName)}" aria-label="Sil">${icons.trash(17)}</button>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      `;

  return `
    <div class="cards-count-line">${filtered.length} cümle gösteriliyor</div>
    ${rowsHtml}
  `;
}

export function renderCardsView(state) {
  const listCounts = new Map();
  for (const l of state.lists) listCounts.set(l.name, 0);
  for (const c of state.cards) listCounts.set(c.listName, (listCounts.get(c.listName) || 0) + 1);

  const listChips = [
    `<button type="button" class="chip ${state.cardsListFilter === 'ALL' ? 'is-active' : ''}" data-action="cards-list-filter" data-list="ALL">Tümü • ${state.cards.length}</button>`,
    ...state.lists.map((l) => {
      const cnt = listCounts.get(l.name) || 0;
      return `<button type="button" class="chip ${state.cardsListFilter === l.name ? 'is-active' : ''}" data-action="cards-list-filter" data-list="${escapeHtml(
        l.name
      )}">${escapeHtml(l.name)} • ${cnt}</button>`;
    }),
  ].join('');

  const desktopDraft =
    state.desktopEditCard || {
      id: '',
      listName: state.cardsListFilter !== 'ALL' ? state.cardsListFilter : state.lists[0]?.name || '',
      de: '',
      tr: '',
      note: '',
      favorite: false,
    };

  return `
    <div class="page-intro" style="margin-bottom:14px;">
      <div>
        <h1>Kartlarım</h1>
        <p class="cards-total-line">Toplam ${state.cards.length} kayıt</p>
        <p class="cards-subhint">Dokunarak düzenle veya yenisini ekle</p>
      </div>
      <button type="button" class="btn-primary" id="btn-cards-new" style="min-height:42px; padding:0 16px; font-size:0.875rem;">
        ${icons.plus(17)} Yeni Cümle
      </button>
    </div>

    <div class="cards-layout">
      <div class="cards-list-panel">
        <div class="cards-toolbar">
          <div class="chip-row" role="group" aria-label="Liste filtresi">${listChips}</div>
          <div class="search-row">
            <div class="search-box">
              ${icons.search(17)}
              <input
                type="search"
                class="input"
                id="input-cards-search"
                placeholder="Almanca veya Türkçe cümle ara..."
                value="${escapeHtml(state.cardsSearch)}"
              >
            </div>
          </div>
          <div class="chip-row" role="group" aria-label="Durum filtresi">
            <button type="button" class="chip ${state.cardsStatusFilter === 'all' ? 'is-active' : ''}" data-action="cards-status-filter" data-status="all">Tümü</button>
            <button type="button" class="chip ${state.cardsStatusFilter === 'due' ? 'is-active' : ''}" data-action="cards-status-filter" data-status="due">Tekrar Bekleyen</button>
            <button type="button" class="chip ${state.cardsStatusFilter === 'learned' ? 'is-active' : ''}" data-action="cards-status-filter" data-status="learned">Öğrenildi</button>
            <button type="button" class="chip ${state.cardsStatusFilter === 'new' ? 'is-active' : ''}" data-action="cards-status-filter" data-status="new">Yeni</button>
            <button type="button" class="chip ${state.cardsStatusFilter === 'fav' ? 'is-active' : ''}" data-action="cards-status-filter" data-status="fav">Favoriler</button>
          </div>
        </div>

        <div id="cards-results">
          ${renderCardsResultsHtml(state)}
        </div>
      </div>

      <aside class="editor-panel-desktop" aria-label="Cümle ekleme ve düzenleme paneli">
        <h2 style="font-size:1.05rem; margin-bottom:14px;">${desktopDraft.id ? 'Cümleyi Düzenle' : 'Yeni Cümle Ekle'}</h2>
        ${renderCardFormHtml(state.lists, desktopDraft, { isModal: false })}
      </aside>
    </div>
  `;
}
