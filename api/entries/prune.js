import { kv } from '@vercel/kv';
import {
  getGeminiApiKey,
  getJournalStorageKey,
  getLegacyJournalStorageKey,
  hasValidSession,
  isSameOrigin,
  secretsMatch
} from '../../src/server/auth.js';

const RETENTION_DAYS = 90;

function isOlderThanRetentionDays(dateString) {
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
    // Закреплённые записи не удаляются никогда
    if (item && item.pinned === true) return true;
    return !isOlderThanRetentionDays(item?.date);
  });
}

// Vercel Cron вызывает GET с заголовком Authorization: Bearer $CRON_SECRET
function isAuthorizedCronRequest(req) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return false;
  const authHeader = req.headers?.authorization;
  return typeof authHeader === 'string' && secretsMatch(authHeader, `Bearer ${cronSecret}`);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');

  if (req.method === 'GET') {
    // Только Vercel Cron с валидным Bearer-секретом
    if (!isAuthorizedCronRequest(req)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
  } else if (req.method === 'POST') {
    // Ручной запуск из приложения: сессия + same-origin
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
  } else {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const apiKey = getGeminiApiKey();
    if (!apiKey) {
      return res.status(503).json({ error: 'Authorization is not configured' });
    }

    const primaryKey = getJournalStorageKey(apiKey);
    const legacyKey = getLegacyJournalStorageKey(apiKey);
    const storedData = (await kv.get(primaryKey)) ?? (await kv.get(legacyKey));

    if (!storedData) {
      return res.status(200).json({
        success: true,
        message: 'No data to prune',
        pruned: { dev_log: 0, shekinah: 0, ai_insights: 0 }
      });
    }

    const parsed = typeof storedData === 'string' ? JSON.parse(storedData) : storedData;

    const originalCounts = {
      dev_log: Array.isArray(parsed?.dev_log) ? parsed.dev_log.length : 0,
      shekinah: Array.isArray(parsed?.shekinah) ? parsed.shekinah.length : 0,
      ai_insights: Array.isArray(parsed?.ai_insights) ? parsed.ai_insights.length : 0
    };

    const prunedData = {
      dev_log: pruneJournalList(parsed?.dev_log),
      shekinah: pruneJournalList(parsed?.shekinah),
      ai_insights: pruneJournalList(parsed?.ai_insights),
      lastUpdated: new Date().toISOString()
    };

    const prunedCounts = {
      dev_log: originalCounts.dev_log - prunedData.dev_log.length,
      shekinah: originalCounts.shekinah - prunedData.shekinah.length,
      ai_insights: originalCounts.ai_insights - prunedData.ai_insights.length
    };

    await kv.set(primaryKey, JSON.stringify(prunedData), {
      ex: 365 * 24 * 60 * 60
    });

    const totalPruned = prunedCounts.dev_log + prunedCounts.shekinah + prunedCounts.ai_insights;

    res.status(200).json({
      success: true,
      message: `Pruned ${totalPruned} entries older than ${RETENTION_DAYS} days (pinned entries preserved)`,
      pruned: prunedCounts,
      totalPruned
    });
  } catch (error) {
    console.error('Error pruning entries:', error);
    res.status(500).json({
      error: 'Failed to prune entries'
    });
  }
}
