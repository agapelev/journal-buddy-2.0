import { describe, expect, it, vi } from 'vitest';
import { signal } from '@angular/core';
import { throwError } from 'rxjs';
import '@angular/compiler';
import { JournalEntries } from '../src/app/journal-entries.ts';
import { JournalComponent } from '../src/app/journal.component.ts';

function makeEntriesService(initialEntries) {
  const entries = signal(initialEntries);
  const service = Object.create(JournalEntries.prototype);
  service.journalMap = {
    dev_log: { signal: entries, storageKey: 'journal_dev_log', defaults: [] }
  };
  service.http = { post: vi.fn(() => throwError(() => new Error('offline'))) };
  service.notifications = { show: vi.fn() };
  service.isSessionActive = false;
  service.localRevision = 0;
  service.saveQueue = Promise.resolve();
  service.setPendingSync = vi.fn();
  service.fallbackToLocalStorage = vi.fn();
  service.saveToServer = vi.fn().mockResolvedValue(undefined);
  return { service, entries };
}

describe('journal message features', () => {
  it('pins, edits, and deletes entries while scheduling local persistence offline', async () => {
    const { service, entries } = makeEntriesService([
      { id: 'entry-1', date: '2026-12-05', entry: 'Original', kind: 'question', pinned: false }
    ]);

    expect(await service.togglePin('dev_log', 0, true)).toBe(true);
    expect(entries()[0].pinned).toBe(true);

    expect(await service.updateEntry('dev_log', 0, '## Edited')).toBe(true);
    expect(entries()[0]).toMatchObject({
      id: 'entry-1',
      entry: '## Edited',
      kind: 'question',
      pinned: true
    });

    expect(await service.deleteEntry('dev_log', 0)).toBe(true);
    expect(entries()).toEqual([]);
    expect(service.saveToServer).toHaveBeenCalledTimes(3);
    expect(service.fallbackToLocalStorage).toHaveBeenCalledTimes(3);
    expect(service.setPendingSync).toHaveBeenNthCalledWith(1, true);
    expect(service.setPendingSync).toHaveBeenNthCalledWith(2, true);
    expect(service.setPendingSync).toHaveBeenNthCalledWith(3, true);
  });

  it('clears every entry of a journal while keeping local persistence scheduled', async () => {
    const { service, entries } = makeEntriesService([
      { id: 'entry-1', date: '2026-12-05', entry: 'One', pinned: true },
      { id: 'entry-2', date: '2026-12-04', entry: 'Two', kind: 'answer' }
    ]);

    expect(await service.clearJournal('dev_log')).toBe(true);
    expect(entries()).toEqual([]);
    expect(service.saveToServer).toHaveBeenCalledTimes(1);
    expect(service.fallbackToLocalStorage).toHaveBeenCalledTimes(1);
    expect(service.setPendingSync).toHaveBeenCalledWith(true);
    expect(await service.clearJournal('unknown_journal')).toBe(false);
  });

  it('persists user questions and model answers as independently editable journal messages', async () => {
    const component = Object.create(JournalComponent.prototype);
    const addEntryToJournal = vi.fn();
    component.selected_journal = 'dev_log';
    component.journalEntries = {
      getEntries: () => [],
      addEntryToJournal
    };
    component.callGemini = vi.fn().mockResolvedValue('## Ответ модели');
    component.question = 'Какой следующий шаг?';
    component.error_message = '';
    component.loading = false;
    component.answer = '';
    component.valid_answer = false;
    component.MAX_PROMPT_CHARS = 30_000;

    await component.ask(component.question);

    expect(addEntryToJournal).toHaveBeenCalledTimes(2);
    expect(addEntryToJournal).toHaveBeenNthCalledWith(
      1,
      'dev_log',
      expect.objectContaining({ entry: 'Какой следующий шаг?', kind: 'question' })
    );
    expect(addEntryToJournal).toHaveBeenNthCalledWith(
      2,
      'dev_log',
      expect.objectContaining({ entry: '## Ответ модели', kind: 'answer' })
    );
  });
});