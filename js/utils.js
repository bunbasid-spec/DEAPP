/**
 * Ortak yardımcı araçlar (güvenlik, TR/DE arama normalizasyonu, tarih & format)
 */

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeForSearch(str) {
  return String(str ?? '')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/i\u0307/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/ä/g, 'a')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function generateCardId(listName = 'KRT') {
  const prefix =
    normalizeForSearch(listName)
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'KRT';
  const ts = Date.now().toString(36).toUpperCase().slice(-4);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${prefix}-${ts}${rand}`;
}

export function generateOpId() {
  return `op_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dateOffsetKey(daysAgo = 0) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return todayKey(d);
}

export function getDayShortLabel(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const names = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  return names[dt.getDay()];
}

export function formatRelativeTime(iso) {
  if (!iso) return 'Henüz eşitlenmedi';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'Az önce';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} dk önce`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} sa önce`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) return 'Dün';
  if (diffDay < 7) return `${diffDay} gün önce`;
  const dt = new Date(ms);
  return dt.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });
}

export function formatIntervalTr(days, isMinutes = false) {
  if (isMinutes) {
    return `${days} dk`;
  }
  if (days <= 0) return 'Bugün';
  if (days < 30) return `${days} gün`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} ay`;
  const years = Math.round((days / 365) * 10) / 10;
  return `${years} yıl`;
}

export function formatNextReviewLabel(nextReviewIso) {
  if (!nextReviewIso) return 'Yeni';
  const ms = Date.parse(nextReviewIso);
  if (Number.isNaN(ms)) return 'Yeni';
  const diffMs = ms - Date.now();
  if (diffMs <= 0) return 'Tekrar: Bugün';
  const diffMin = Math.round(diffMs / 60000);
  if (diffMin < 60) return `${diffMin} dk sonra`;
  const diffHours = Math.round(diffMs / 3600000);
  if (diffHours < 24) return 'Bugün';
  const diffDays = Math.ceil(diffMs / 86400000);
  if (diffDays === 1) return 'Yarın';
  return `${diffDays} gün sonra`;
}

export function shuffleArray(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
