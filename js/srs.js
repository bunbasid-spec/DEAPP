/**
 * Akıllı Aralıklı Tekrar (SRS — SM-2 esintili 3 seviyeli motor)
 * - Tekrar Et (again): oturumda tekrar kuyruğuna alınır, sonraki tekrar 10 dk
 * - Zorlandım (hard): 1 gün veya mevcut aralığın ×1.2 katı
 * - Bildim (good): 4 gün → 7 gün → aralık × kolaylık katsayısı
 */

import { formatIntervalTr } from './utils.js';

export function isCardDue(card, now = new Date()) {
  if (!card || !card.nextReview) return true;
  const dueMs = Date.parse(card.nextReview);
  if (Number.isNaN(dueMs)) return true;
  return dueMs <= now.getTime();
}

export function getCardStatus(card, now = new Date()) {
  const reps = Number(card?.srsReps || 0);
  const interval = Number(card?.srsInterval || 0);
  if (reps >= 2 && interval >= 4) return 'learned';
  if (reps > 0 && isCardDue(card, now)) return 'due';
  if (reps >= 1) return 'learning';
  return 'new';
}

export function getStatusLabelTr(status) {
  switch (status) {
    case 'learned':
      return 'Öğrenildi';
    case 'due':
      return 'Tekrar: Bugün';
    case 'learning':
      return 'Öğreniliyor';
    default:
      return 'Yeni';
  }
}

export function computeNextState(card, rating, now = new Date()) {
  const reps = Number(card?.srsReps || 0);
  const interval = Number(card?.srsInterval || 0);
  const easeRaw = Number(card?.srsEase || 2.5);
  const ef = Number.isFinite(easeRaw) && easeRaw >= 1.3 ? easeRaw : 2.5;

  if (rating === 'again') {
    const nextDate = new Date(now.getTime() + 10 * 60 * 1000);
    return {
      srsReps: 0,
      srsInterval: 0,
      srsEase: round2(Math.max(1.3, ef - 0.2)),
      nextReview: nextDate.toISOString(),
      intervalLabel: formatIntervalTr(10, true),
    };
  }

  if (rating === 'hard') {
    const nextInterval = reps === 0 ? 1 : Math.max(1, Math.round(interval * 1.2));
    const nextDate = new Date(now.getTime() + nextInterval * 86400000);
    return {
      srsReps: Math.max(1, reps + 1),
      srsInterval: nextInterval,
      srsEase: round2(Math.max(1.3, ef - 0.15)),
      nextReview: nextDate.toISOString(),
      intervalLabel: formatIntervalTr(nextInterval, false),
    };
  }

  // 'good' (Bildim)
  let nextInterval;
  if (reps === 0) {
    nextInterval = 4;
  } else if (reps === 1) {
    nextInterval = 7;
  } else {
    nextInterval = Math.max(interval + 1, Math.round(interval * ef));
  }
  const nextDate = new Date(now.getTime() + nextInterval * 86400000);
  return {
    srsReps: reps + 1,
    srsInterval: nextInterval,
    srsEase: round2(Math.min(3.0, ef + 0.1)),
    nextReview: nextDate.toISOString(),
    intervalLabel: formatIntervalTr(nextInterval, false),
  };
}

export function previewIntervals(card, now = new Date()) {
  return {
    again: computeNextState(card, 'again', now).intervalLabel,
    hard: computeNextState(card, 'hard', now).intervalLabel,
    good: computeNextState(card, 'good', now).intervalLabel,
  };
}

export function rateCard(card, rating, now = new Date()) {
  const next = computeNextState(card, rating, now);
  return {
    ...card,
    srsReps: next.srsReps,
    srsInterval: next.srsInterval,
    srsEase: next.srsEase,
    nextReview: next.nextReview,
    updatedAt: now.toISOString(),
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
