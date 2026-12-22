/**
 * İstatistik Görünümü — Ustalık Halkası, KPI Kartları, 7 Günlük Aktivite, Liste İlerlemesi
 */

import { getCardStatus, isCardDue } from '../srs.js';
import { dateOffsetKey, escapeHtml, getDayShortLabel } from '../utils.js';
import { computeListStats } from './home.js';

export function renderStatsView(state) {
  const total = state.cards.length;
  const now = new Date();
  let learned = 0;
  let due = 0;
  let fav = 0;

  for (const c of state.cards) {
    if (getCardStatus(c, now) === 'learned') learned++;
    if (isCardDue(c, now)) due++;
    if (c.favorite) fav++;
  }

  const pct = total > 0 ? Math.round((learned / total) * 100) : 0;
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (pct / 100) * circumference;

  const history = state.dailyHistory || {};
  const days = [];
  let maxVal = 1;
  for (let i = 6; i >= 0; i--) {
    const key = dateOffsetKey(i);
    const val = Number(history[key] || 0);
    if (val > maxVal) maxVal = val;
    days.push({ key, label: getDayShortLabel(key), val });
  }
  const todayCount = days[days.length - 1].val;
  const streakCount = Number(state.streak?.count || 0);

  const listStats = computeListStats(state.lists, state.cards);
  const listRows = listStats
    .map((ls) => {
      const lp = ls.total > 0 ? Math.round((ls.learned / ls.total) * 100) : 0;
      return `
        <div class="list-stat-row">
          <div class="list-stat-top">
            <strong>${escapeHtml(ls.name)}</strong>
            <span style="color:var(--text-secondary); font-size:0.8rem;">${ls.learned} / ${ls.total} öğrenildi (%${lp})</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${lp >= 80 ? 'is-emerald' : ''}" style="width:${lp}%"></div>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="stats-stack">
      <div class="page-intro">
        <div>
          <h1>İstatistikler</h1>
          <p>Öğrenme hızın, günlük seri ve liste bazlı ilerlemen</p>
        </div>
      </div>

      <section class="stats-hero" aria-label="Genel ustalık özeti">
        <div class="ring-wrap">
          <svg width="92" height="92" viewBox="0 0 92 92" aria-hidden="true">
            <circle cx="46" cy="46" r="${radius}" fill="none" stroke="var(--bg-surface-2)" stroke-width="8"/>
            <circle
              cx="46"
              cy="46"
              r="${radius}"
              fill="none"
              stroke="var(--emerald)"
              stroke-width="8"
              stroke-linecap="round"
              stroke-dasharray="${circumference}"
              stroke-dashoffset="${offset}"
              transform="rotate(-90 46 46)"
            />
          </svg>
          <div class="ring-label">
            <strong>%${pct}</strong>
            <span>Ustalık</span>
          </div>
        </div>
        <div>
          <h2 style="font-size:1.15rem;">${learned} / ${total} cümle öğrenildi</h2>
          <p style="font-size:0.86rem; color:var(--text-secondary); margin-top:6px; line-height:1.45;">
            Bugün <strong>${todayCount}</strong> tekrar yaptın.
            ${due > 0 ? `Şu an <strong>${due}</strong> kart tekrar bekliyor.` : 'Tüm kartların güncel durumda!'}
          </p>
        </div>
      </section>

      <section class="kpi-grid" aria-label="Özet sayılar">
        <div class="kpi-tile">
          <strong>${total}</strong>
          <span>Toplam Cümle</span>
        </div>
        <div class="kpi-tile">
          <strong style="color:var(--emerald-text);">${learned}</strong>
          <span>Öğrenildi</span>
        </div>
        <div class="kpi-tile">
          <strong style="color:var(--amber-text);">${due}</strong>
          <span>Tekrar Bekleyen</span>
        </div>
        <div class="kpi-tile">
          <strong style="color:var(--accent-text);">${streakCount} gün</strong>
          <span>Günlük Seri (${fav} favori)</span>
        </div>
      </section>

      <section class="chart-card" aria-label="Son 7 gün">
        <h2 style="font-size:1rem;">Son 7 Günlük Aktivite</h2>
        <div class="bar-chart">
          ${days
            .map((d) => {
              const hPct = Math.round((d.val / maxVal) * 100);
              return `
                <div class="bar-col">
                  <span class="bar-val">${d.val > 0 ? d.val : ''}</span>
                  <div class="bar-track">
                    <div class="bar-fill" style="height:${d.val > 0 ? Math.max(8, hPct) : 0}%"></div>
                  </div>
                  <span class="bar-day">${escapeHtml(d.label)}</span>
                </div>
              `;
            })
            .join('')}
        </div>
      </section>

      ${
        listStats.length > 0
          ? `
        <section class="chart-card" aria-label="Liste bazlı ilerleme">
          <h2 style="font-size:1rem; margin-bottom:4px;">Liste İlerlemesi</h2>
          ${listRows}
        </section>
      `
          : ''
      }
    </div>
  `;
}
