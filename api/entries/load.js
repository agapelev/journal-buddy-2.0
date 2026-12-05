import { kv } from '@vercel/kv';
import {
  getGeminiApiKey,
  getJournalStorageKey,
  getLegacyJournalStorageKey,
  hasValidSession
} from '../../src/server/auth.js';

export default async function handler(req, res) {
  // Только GET запросы
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  res.setHeader('Cache-Control', 'private, no-store');
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    return res.status(503).json({ error: 'Authorization is not configured' });
  }
  if (!hasValidSession(req, apiKey)) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    // Читаем по новому SHA-256 ключу, с фолбэком на прежний base64-ключ
    const primaryKey = getJournalStorageKey(apiKey);
    const legacyKey = getLegacyJournalStorageKey(apiKey);
    const storedData = (await kv.get(primaryKey)) ?? (await kv.get(legacyKey));

    if (!storedData) {
      // Если данных нет, возвращаем пустые массивы по всем журналам
      return res.status(200).json({
        dev_log: [],
        shekinah: [],
        ai_insights: [],
        lastUpdated: null,
      });
    }

    // Парсим JSON данные
    const parsed = typeof storedData === 'string'
      ? JSON.parse(storedData)
      : storedData;

    // Ensure pinned field exists (migration from old data)
    const ensurePinned = (list) => {
      if (!Array.isArray(list)) return [];
      return list.map(item => {
        const entry = {
          date: item?.date || '',
          entry: item?.entry || '',
          pinned: typeof item?.pinned === 'boolean' ? item.pinned : false
        };
        if (typeof item?.id === 'string' && item.id.length > 0) {
          entry.id = item.id.slice(0, 128);
        }
        if (item?.kind === 'entry' || item?.kind === 'question' || item?.kind === 'answer') {
          entry.kind = item.kind;
        }
        return entry;
      });
    };

    const entries = {
      dev_log: ensurePinned(parsed?.dev_log),
      shekinah: ensurePinned(parsed?.shekinah),
      ai_insights: ensurePinned(parsed?.ai_insights),
      lastUpdated: parsed?.lastUpdated ?? null,
    };

    res.status(200).json(entries);
  } catch (error) {
    console.error('Error loading entries:', error);
    res.status(500).json({ 
      error: 'Failed to load entries'
    });
  }
}
