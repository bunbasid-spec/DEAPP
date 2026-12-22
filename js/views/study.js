/**
 * Çalışma Ekranı — 3D Çevirmeli Kart, Sesli Telaffuz (1x & 0.75x), SRS Puanlama, Oturum Özeti
 */

import { icons } from '../icons.js';
import { previewIntervals } from '../srs.js';
import { escapeHtml } from '../utils.js';

export function resolveCardDirection(session, cardId) {
  if (session.direction === 'TR_DE') return 'TR_DE';
  if (session.direction === 'MIXED') {
    return session.mixedMap && session.mixedMap[cardId] ? session.mixedMap[cardId] : 'DE_TR';
  }
  return 'DE_TR';
}

export function renderStudyView(state) {
  const session = state.activeSession;
  if (!session) return '';

  // Oturum tamamlandı ekranı
  if (session.completed || session.queue.length === 0) {
    const againCount = session.againIds ? session.againIds.length : 0;
    const totalDone = session.stats.good + session.stats.hard + session.stats.again;
    return `
      <header class="study-header">
        <button type="button" class="icon-btn" id="btn-study-back" aria-label="Ana Sayfaya Dön">${icons.arrowLeft(20)}</button>
        <div class="study-header-center">
          <div class="study-title">Oturum Özeti</div>
        </div>
        <div style="width:40px;"></div>
      </header>

      <section class="summary-card" aria-label="Oturum tamamlandı">
        <div class="summary-icon">${icons.checkCircle(30)}</div>
        <div>
          <h1 style="font-size:1.45rem;">Harika iş çıkardın!</h1>
          <p style="color:var(--text-secondary); margin-top:6px; font-size:0.9rem;">
            Toplam ${totalDone} değerlendirme kaydedildi ve ilerlemen saklandı.
          </p>
        </div>

        <div class="summary-kpis">
          <div class="summary-kpi">
            <strong style="color:var(--emerald-text);">${session.stats.good}</strong>
            <span>Bildim</span>
          </div>
          <div class="summary-kpi">
            <strong style="color:var(--amber-text);">${session.stats.hard}</strong>
            <span>Zorlandım</span>
          </div>
          <div class="summary-kpi">
            <strong style="color:var(--coral-text);">${session.stats.again}</strong>
            <span>Tekrar Et</span>
          </div>
        </div>

        <div class="summary-actions">
          ${
            againCount > 0
              ? `<button type="button" class="btn-primary" id="btn-study-retry-again">Tekrar Et Dediklerimi Çalış (${againCount})</button>`
              : `<button type="button" class="btn-primary" id="btn-study-restart">Aynı Listeleri Tekrar Çalış</button>`
          }
          <button type="button" class="btn-secondary" id="btn-summary-home">Ana Sayfaya Dön</button>
        </div>
      </section>
    `;
  }

  const cardId = session.queue[session.currentIndex];
  const card = state.cards.find((c) => c.id === cardId);
  if (!card) {
    return `
      <header class="study-header">
        <button type="button" class="icon-btn" id="btn-study-back" aria-label="Ana Sayfaya Dön">${icons.arrowLeft(20)}</button>
        <div class="study-header-center"><div class="study-title">Kart bulunamadı</div></div>
        <div style="width:40px;"></div>
      </header>
      <div class="empty-state" style="margin-top:40px;">
        <h3>Bu kart silinmiş olabilir</h3>
        <p>Ana sayfaya dönüp yeni bir oturum başlatabilirsin.</p>
        <button type="button" class="btn-primary" id="btn-summary-home">Ana Sayfaya Dön</button>
      </div>
    `;
  }

  const total = session.queue.length;
  const pos = session.currentIndex + 1;
  const pct = Math.round((pos / total) * 100);
  const titleText =
    session.selectedLists.length === 1
      ? session.selectedLists[0]
      : `${session.selectedLists.length} Liste Seçili`;

  const cardDir = resolveCardDirection(session, card.id);
  const isDeFront = cardDir === 'DE_TR';

  const frontLang = isDeFront ? 'de-DE' : 'tr-TR';
  const frontBadge = isDeFront ? 'Almanca (DE)' : 'Türkçe (TR)';
  const frontText = isDeFront ? card.de : card.tr;

  const backLang = isDeFront ? 'tr-TR' : 'de-DE';
  const backBadge = isDeFront ? 'Türkçe Çeviri' : 'Almanca Çeviri';
  const backText = isDeFront ? card.tr : card.de;

  const intervals = previewIntervals(card);
  const noteHtml = card.note
    ? `<div class="card-note-box">${icons.info(16)}<span><strong>Not:</strong> ${escapeHtml(card.note)}</span></div>`
    : '';

  const speakingFront = state.speakingToken === 'front-normal';
  const speakingFrontSlow = state.speakingToken === 'front-slow';
  const speakingBack = state.speakingToken === 'back-normal';
  const speakingBackSlow = state.speakingToken === 'back-slow';

  const controlsHtml = session.flipped
    ? `
      <div class="rating-row" role="group" aria-label="Kartı değerlendir">
        <button type="button" class="rate-btn is-again" id="btn-rate-again" data-action="rate-card" data-rating="again">
          <span class="rate-btn-label">Tekrar Et</span>
          <span class="rate-btn-sub">${escapeHtml(intervals.again)}</span>
        </button>
        <button type="button" class="rate-btn is-hard" id="btn-rate-hard" data-action="rate-card" data-rating="hard">
          <span class="rate-btn-label">Zorlandım</span>
          <span class="rate-btn-sub">${escapeHtml(intervals.hard)}</span>
        </button>
        <button type="button" class="rate-btn is-good" id="btn-rate-good" data-action="rate-card" data-rating="good">
          <span class="rate-btn-label">Bildim</span>
          <span class="rate-btn-sub">${escapeHtml(intervals.good)}</span>
        </button>
      </div>
    `
    : `
      <button type="button" class="btn-primary study-flip-cta" id="btn-flip-card">
        ${icons.flip(19)} Kartı Çevir
      </button>
    `;

  return `
    <header class="study-header">
      <button type="button" class="icon-btn" id="btn-study-back" aria-label="Ana Sayfaya Dön">${icons.arrowLeft(20)}</button>
      <div class="study-header-center">
        <div class="study-title">${escapeHtml(titleText)}</div>
        <div class="study-subtitle">${pos} / ${total}</div>
      </div>
      <div class="study-header-right">
        <button type="button" class="icon-btn is-ghost" id="btn-study-edit" aria-label="Bu cümleyi düzenle">${icons.edit(18)}</button>
        <button
          type="button"
          class="icon-btn is-ghost ${card.favorite ? 'is-starred' : ''}"
          id="btn-study-star"
          aria-label="${card.favorite ? 'Favoriden çıkar' : 'Favorilere ekle'}"
          aria-pressed="${card.favorite ? 'true' : 'false'}"
        >${icons.star(19, card.favorite)}</button>
      </div>
    </header>

    <div class="study-progress-wrap">
      <div class="progress-track">
        <div class="progress-fill" style="width:${pct}%"></div>
      </div>
      <div class="study-stats-row">
        <div class="study-dir-toggle" role="group" aria-label="Yönü değiştir">
          <button type="button" class="study-dir-btn ${session.direction === 'DE_TR' ? 'is-active' : ''}" data-action="study-set-dir" data-dir="DE_TR">DE → TR</button>
          <button type="button" class="study-dir-btn ${session.direction === 'TR_DE' ? 'is-active' : ''}" data-action="study-set-dir" data-dir="TR_DE">TR → DE</button>
        </div>
        <div class="study-session-counts">
          <span class="is-good">${session.stats.good} Bildim</span> • <span class="is-again">${session.stats.again} Tekrar</span>
        </div>
      </div>
    </div>

    <div class="card-stage">
      <div class="card-stack-wrap">
        <div
          class="flip-card ${session.flipped ? 'is-flipped' : ''}"
          id="study-flip-card"
          role="button"
          tabindex="0"
          aria-label="Kartı çevirmek için dokunun"
        >
          <!-- Ön Yüz -->
          <div class="card-face card-face-front">
            <div class="card-face-top">
              <div class="card-badges">
                <span class="lang-pill ${isDeFront ? '' : 'is-tr'}">${escapeHtml(frontBadge)}</span>
                <span class="card-list-tag">${escapeHtml(card.listName)}</span>
              </div>
              <div class="audio-group">
                <button
                  type="button"
                  class="icon-btn ${speakingFront ? 'is-speaking' : ''}"
                  data-action="speak"
                  data-side="front"
                  data-lang="${frontLang}"
                  data-rate="1"
                  aria-label="Sesli oku"
                >${icons.speaker(18)}</button>
                <button
                  type="button"
                  class="rate-pill ${speakingFrontSlow ? 'is-speaking' : ''}"
                  data-action="speak"
                  data-side="front"
                  data-lang="${frontLang}"
                  data-rate="0.75"
                  aria-label="Yavaş sesli oku"
                >0.75x</button>
              </div>
            </div>

            <div class="card-face-body">
              <div class="card-text-main">${escapeHtml(frontText)}</div>
            </div>

            <div class="card-face-bottom">
              ${icons.flip(15)}
              <span>Çeviriyi görmek için dokun</span>
            </div>
          </div>

          <!-- Arka Yüz -->
          <div class="card-face card-face-back">
            <div class="card-face-top">
              <div class="card-badges">
                <span class="lang-pill ${!isDeFront ? '' : 'is-tr'}">${escapeHtml(backBadge)}</span>
                <span class="card-list-tag">${escapeHtml(card.listName)}</span>
              </div>
              <div class="audio-group">
                <button
                  type="button"
                  class="icon-btn ${speakingBack ? 'is-speaking' : ''}"
                  data-action="speak"
                  data-side="back"
                  data-lang="${backLang}"
                  data-rate="1"
                  aria-label="Çeviriyi sesli oku"
                >${icons.speaker(18)}</button>
                <button
                  type="button"
                  class="rate-pill ${speakingBackSlow ? 'is-speaking' : ''}"
                  data-action="speak"
                  data-side="back"
                  data-lang="${backLang}"
                  data-rate="0.75"
                  aria-label="Çeviriyi yavaş sesli oku"
                >0.75x</button>
              </div>
            </div>

            <div class="card-face-body">
              <div class="card-prompt-ref">${escapeHtml(frontText)}</div>
              <div class="card-divider"></div>
              <div class="card-text-main">${escapeHtml(backText)}</div>
              ${noteHtml}
            </div>

            <div class="card-face-bottom">
              ${icons.flip(15)}
              <span>Tekrar çevirmek için dokun</span>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div class="study-controls">
      ${controlsHtml}

      <div class="study-nav-row">
        <button type="button" class="icon-btn" id="btn-study-prev" aria-label="Önceki kart" ${session.currentIndex <= 0 ? 'disabled' : ''}>${icons.chevronLeft(20)}</button>
        <button type="button" class="icon-btn is-ghost" id="btn-study-shuffle" aria-label="Kalan kartları karıştır">${icons.shuffle(19)}</button>
        <button type="button" class="icon-btn" id="btn-study-next" aria-label="Sonraki kart" ${session.currentIndex >= total - 1 ? 'disabled' : ''}>${icons.chevronRight(20)}</button>
      </div>

      <div class="shortcut-hint" aria-hidden="true">
        <span><kbd>Space</kbd> Çevir</span>
        <span><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> Puanla</span>
        <span><kbd>A</kbd> Oku</span>
        <span><kbd>Q</kbd> 0.75x</span>
        <span><kbd>S</kbd> Favori</span>
        <span><kbd>E</kbd> Düzenle</span>
      </div>
    </div>
  `;
}
