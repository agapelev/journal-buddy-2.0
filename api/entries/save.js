import { kv } from '@vercel/kv';
import {
  getGeminiApiKey,
  getJournalStorageKey,
  hasValidSession,
  isSameOrigin
} from '../../src/server/auth.js';

const MAX_ENTRIES_PER_JOURNAL = 500;
const MAX_ENTRY_LENGTH = 50_000;

function sanitizeJournalList(items) {
  if (!Array.isArray(items)) return [];
  return items
    .slice(0, MAX_ENTRIES_PER_JOURNAL)
    .filter(item => item && typeof item.date === 'string' && typeof item.entry === 'string')
    .map(item => ({
      date: item.date.slice(0, 32),
      entry: item.entry.slice(0, MAX_ENTRY_LENGTH)
    }));
}

export default async function handler(req, res) {
  // Только POST запросы
  if (req.method !== 'POST') {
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

    // Сохраняем данные в Redis
    const data = {
      dev_log: sanitizeJournalList(dev_log),
      shekinah: sanitizeJournalList(shekinah),
      ai_insights: sanitizeJournalList(ai_insights),
      lastUpdated: new Date().toISOString(),
    };

    await kv.set(storageKey, JSON.stringify(data), { 
      ex: 365 * 24 * 60 * 60 // Хранить 1 год
    });

    res.status(200).json({ 
      success: true, 
      message: 'Entries saved successfully',
      savedAt: data.lastUpdated
    });
  } catch (error) {
    console.error('Error saving entries:', error);
    res.status(500).json({ 
      error: 'Failed to save entries',
      details: error.message
    });
  }
}
