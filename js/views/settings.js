/**
 * Ayarlar Modal / Sheet — Google Tablolar Bağlantısı (Seçenek A), Tema, Ses, Yedekleme
 */

import { icons } from '../icons.js';
import { listGermanVoices } from '../tts.js';
import { escapeHtml, formatRelativeTime } from '../utils.js';

export function renderSettingsSheetHtml(state) {
  const cfg = state.connectionConfig || { scriptUrl: '', pin: '' };
  const prefs = state.prefs || {};
  const germanVoices = listGermanVoices();
  const voiceOptions = germanVoices
    .map(
      (v) =>
        `<option value="${escapeHtml(v.voiceURI)}" ${
          prefs.deVoiceUri === v.voiceURI ? 'selected' : ''
        }>${escapeHtml(v.name)} (${escapeHtml(v.lang)})</option>`
    )
    .join('');

  const testResultHtml = state.connectionTestMsg
    ? `<div class="test-msg ${state.connectionTestMsg.ok ? 'is-ok' : 'is-err'}">${escapeHtml(
        state.connectionTestMsg.text
      )}</div>`
    : '';

  return `
    <div class="modal-backdrop" id="modal-backdrop" data-action="close-modal-backdrop">
      <div class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div class="sheet-handle"></div>
        <div class="sheet-header">
          <h2 id="settings-title">Ayarlar & Senkronizasyon</h2>
          <button type="button" class="icon-btn is-ghost" data-action="close-modal" aria-label="Kapat">${icons.close(20)}</button>
        </div>

        <div class="sheet-body">
          <!-- Google Tablolar (Seçenek A) -->
          <section class="settings-group">
            <h3>Google Tablolar Bağlantısı (Seçenek A)</h3>
            <p class="field-hint">
              Google Apps Script Web Uygulaması adresin ve PIN yalnızca bu cihazda saklanır; GitHub'a asla yazılmaz.
              ${state.syncStatus.lastSyncedAt ? `<br>Son eşitleme: <strong>${escapeHtml(formatRelativeTime(state.syncStatus.lastSyncedAt))}</strong>` : ''}
            </p>
            <div class="field">
              <label class="field-label" for="input-script-url">Apps Script Web App URL</label>
              <input
                class="input"
                type="url"
                id="input-script-url"
                placeholder="https://script.google.com/macros/s/.../exec"
                value="${escapeHtml(cfg.scriptUrl || '')}"
                autocomplete="off"
                spellcheck="false"
              >
            </div>
            <div class="field">
              <label class="field-label" for="input-script-pin">Kişisel Erişim PIN'i</label>
              <input
                class="input"
                type="password"
                id="input-script-pin"
                placeholder="Code.gs içindeki ACCESS_PIN değeri"
                value="${escapeHtml(cfg.pin || '')}"
                autocomplete="off"
              >
            </div>
            ${testResultHtml}
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn-primary" id="btn-test-save-sync" style="flex:1; min-width:170px;">
                ${icons.sync(16)} Test Et, Kaydet & Eşitle
              </button>
              ${
                cfg.scriptUrl
                  ? `<button type="button" class="btn-secondary" id="btn-force-sync">Şimdi Eşitle</button>`
                  : ''
              }
            </div>

            <details class="setup-details">
              <summary>Google Tablolar kurulum adımlarını göster</summary>
              <ol>
                <li>Örnek şablonu (<code>templates/DE_TR_Kartlar_Ornek.xlsx</code>) Google Drive'a yükle ve <strong>Dosya → Google E-Tablolar olarak kaydet</strong>.</li>
                <li>Üst menüden <strong>Uzantılar → Apps Komut Dosyası</strong> aç ve aşağıdaki kodu yapıştırıp <code>ACCESS_PIN</code> değerini değiştir.</li>
                <li>Sağ üstten <strong>Dağıt → Yeni dağıtım → Web uygulaması</strong> seç (Çalıştır: <em>Ben</em>, Erişim: <em>Herkes</em>).</li>
                <li>Oluşan <code>/exec</code> URL'sini ve PIN'ini yukarıya yapıştırıp kaydet.</li>
              </ol>
              <button type="button" class="btn-secondary" id="btn-copy-apps-script" style="width:100%;">
                ${icons.copy(16)} Apps Script Kodunu (Code.gs) Kopyala
              </button>
            </details>
          </section>

          <!-- Görünüm -->
          <section class="settings-group">
            <h3>Görünüm (Tema)</h3>
            <div class="segmented" role="group" aria-label="Tema seçimi">
              <button type="button" class="seg-btn ${prefs.theme === 'dark' ? 'is-active' : ''}" data-action="set-theme" data-theme-choice="dark">Koyu (OLED)</button>
              <button type="button" class="seg-btn ${prefs.theme === 'light' ? 'is-active' : ''}" data-action="set-theme" data-theme-choice="light">Açık</button>
              <button type="button" class="seg-btn ${prefs.theme === 'system' ? 'is-active' : ''}" data-action="set-theme" data-theme-choice="system">Sistem</button>
            </div>
          </section>

          <!-- Çalışma ve Sesli Telaffuz -->
          <section class="settings-group">
            <h3>Çalışma & Sesli Telaffuz</h3>
            <div class="toggle-row">
              <div class="toggle-row-text">
                <strong>Açılışta kaldığım karttan devam et</strong>
                <span>Uygulama açıldığında doğrudan son oturumu açar</span>
              </div>
              <button
                type="button"
                class="switch"
                role="switch"
                id="switch-auto-resume"
                aria-checked="${prefs.autoResume ? 'true' : 'false'}"
                aria-label="Açılışta kaldığım yerden devam et"
              ></button>
            </div>

            <div class="field">
              <div class="font-scale-header">
                <label class="field-label" for="range-card-font-scale">Kart Yazı Boyutu</label>
                <div class="font-scale-meta">
                  <span id="label-card-font-scale">%${Math.round((Number(prefs.cardFontScale || 1)) * 100)}</span>
                  <button type="button" class="btn-link font-scale-reset" id="btn-reset-font-scale" ${Math.abs(Number(prefs.cardFontScale || 1) - 1) < 0.01 ? 'style="display:none;"' : ''}>Sıfırla</button>
                </div>
              </div>
              <div class="font-scale-control">
                <span class="font-scale-edge" style="font-size:0.78rem;">A</span>
                <input
                  type="range"
                  class="font-scale-slider"
                  id="range-card-font-scale"
                  min="0.85"
                  max="1.65"
                  step="0.05"
                  value="${Number(prefs.cardFontScale || 1)}"
                >
                <span class="font-scale-edge" style="font-size:1.15rem; font-weight:700;">A</span>
              </div>
              <div class="font-scale-header" style="margin-top:6px;">
                <label class="field-label" for="range-card-line-height">Satır Aralığı</label>
                <div class="font-scale-meta">
                  <span id="label-card-line-height">${Number(prefs.cardLineHeight || 1.3).toFixed(2)}</span>
                  <button type="button" class="btn-link font-scale-reset" id="btn-reset-line-height" ${Math.abs(Number(prefs.cardLineHeight || 1.3) - 1.3) < 0.01 ? 'style="display:none;"' : ''}>Sıfırla</button>
                </div>
              </div>
              <div class="font-scale-control">
                <span class="font-scale-edge" style="font-size:0.75rem;">≡</span>
                <input
                  type="range"
                  class="font-scale-slider"
                  id="range-card-line-height"
                  min="1.0"
                  max="2.0"
                  step="0.05"
                  value="${Number(prefs.cardLineHeight || 1.3)}"
                >
                <span class="font-scale-edge" style="font-size:1.05rem;">↕</span>
              </div>
              <div class="font-scale-preview" aria-hidden="true">Ich hätte gern einen Kaffee mit Milch, bitte.</div>
            </div>

            <div class="field">
              <label class="field-label" for="select-auto-tts">Otomatik Sesli Okuma</label>
              <select class="select" id="select-auto-tts">
                <option value="off" ${prefs.autoTts === 'off' ? 'selected' : ''}>Kapalı (manuel dokununca oku)</option>
                <option value="front" ${prefs.autoTts === 'front' ? 'selected' : ''}>Kart açılınca Almanca ise oku</option>
                <option value="both" ${prefs.autoTts === 'both' ? 'selected' : ''}>Hem ön hem çeviride Almanca'yı oku</option>
              </select>
            </div>

            <div class="field">
              <label class="field-label" for="select-de-voice">Almanca Ses (TTS)</label>
              <select class="select" id="select-de-voice">
                <option value="">Otomatik (en iyi Almanca ses)</option>
                ${voiceOptions}
              </select>
              <span class="field-hint">İpucu: iPhone'da çevrimdışı doğal telaffuz için <em>Ayarlar → Erişilebilirlik → Seslendirilen İçerik → Sesler → Almanca</em> bölümünden gelişmiş bir ses indirebilirsin.</span>
            </div>
          </section>

          <!-- iPhone PWA ve Yedekleme -->
          <section class="settings-group">
            <h3>iPhone Ana Ekrana Ekle & Yedek</h3>
            <p class="field-hint">
              iPhone 17 Pro Safari'de alt ortadaki <strong>Paylaş</strong> simgesine dokunup <strong>Ana Ekrana Ekle</strong> seçtiğinde uygulama tam ekran (çubuksuz) ve çevrimdışı hazır şekilde açılır.
            </p>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn-secondary" id="btn-export-backup" style="flex:1;">
                ${icons.download(17)} Yerel Yedek İndir (JSON)
              </button>
              ${
                cfg.scriptUrl
                  ? `<button type="button" class="btn-danger-soft" id="btn-disconnect-sheet">Bağlantıyı Kaldır</button>`
                  : ''
              }
            </div>
          </section>
        </div>
      </div>
    </div>
  `;
}
