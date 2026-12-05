import { kv } from '@vercel/kv';
import {
  getGeminiApiKey,
  getJournalStorageKey,
  hasValidSession,
  isSameOrigin
} from '../../src/server/auth.js';

const MAX_ENTRIES_PER_JOURNAL = 500;
const MAX_ENTRY_LENGTH = 50_000;
const RETENTION_DAYS = 90;

function isOlderThan90Days(dateString) {
  if (!dateString || typeof dateString !== 'string') return false;
  const entryDate = new Date(dateString);
  if (isNaN(entryDate.getTime())) return false;
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - RETENTION_DAYS);
  return entryDate < cutoffDate;
}

function pruneJournalList(items) {
  if (!Array.isArray(items)) return [];
  return items.filter(item => {
    // Pinned entries never get pruned
    if (item && item.pinned === true) return true;
    // Non-pinned entries older than 90 days are removed
    return !isOlderThan90Days(item?.date);
  });
}

function sanitizeJournalList(items) {
  if (!Array.isArray(items)) return { list: [], truncated: false };
  const valid = pruneJournalList(items)
    .filter(item => item && typeof item.date === 'string' && typeof item.entry === 'string');
  const truncated = valid.length > MAX_ENTRIES_PER_JOURNAL;
  const list = valid
    .slice(0, MAX_ENTRIES_PER_JOURNAL)
    .map(item => {
      const entry = {
        date: item.date.slice(0, 32),
        entry: item.entry.slice(0, MAX_ENTRY_LENGTH),
        pinned: typeof item.pinned === 'boolean' ? item.pinned : false
      };
      if (typeof item.id === 'string' && item.id.length > 0) {
        entry.id = item.id.slice(0, 128);
      }
      if (item.kind === 'entry' || item.kind === 'question' || item.kind === 'answer') {
        entry.kind = item.kind;
      }
      return entry;
    });
  return { list, truncated };
}

export default async function handler(req, res) {
  // Только POST запросы
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  res.setHeader('Cache-Control', 'private, no-store');
  if (!isSameOrigin(req)) {
    return res.status(403).json({ error: 'Request rejected' });
  }

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return res.status(503).json({ error: 'Authorization is not configured' });
  }
  if (!hasValidSession(req, apiKey)) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const { dev_log, shekinah, ai_insights } = req.body || {};

    // Создаём необратимый SHA-256 ключ хранилища
    const storageKey = getJournalStorageKey(apiKey);

    const devLog = sanitizeJournalList(dev_log);
    const shekinahLog = sanitizeJournalList(shekinah);
    const aiInsights = sanitizeJournalList(ai_insights);
    const truncated = devLog.truncated || shekinahLog.truncated || aiInsights.truncated;

    // Сохраняем данные в Redis
    const data = {
      dev_log: devLog.list,
      shekinah: shekinahLog.list,
      ai_insights: aiInsights.list,
      lastUpdated: new Date().toISOString(),
    };

    await kv.set(storageKey, JSON.stringify(data), { 
      ex: 365 * 24 * 60 * 60 // Хранить 1 год
    });

    res.status(200).json({ 
      success: true, 
      message: 'Entries saved successfully',
      savedAt: data.lastUpdated,
      truncated
    });
  } catch (error) {
    console.error('Error saving entries:', error);
    res.status(500).json({ 
      error: 'Failed to save entries'
    });
  }
}
