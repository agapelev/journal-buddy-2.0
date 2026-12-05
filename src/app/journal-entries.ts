// Copyright 2026 - Бортовой журнал Льва: Хроники Технологий и ИИ
import { Injectable, WritableSignal, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { NotificationService } from './notification.service';

export interface JournalEntry {
    date: string;
    entry: string;
    pinned?: boolean;
    id?: string;
    kind?: 'entry' | 'question' | 'answer';
}

export type JournalKey = 'dev_log' | 'shekinah' | 'ai_insights';

interface StoredEntries {
    dev_log: JournalEntry[];
    shekinah: JournalEntry[];
    ai_insights: JournalEntry[];
    lastUpdated?: string;
}

interface SaveEntriesResponse {
    success: boolean;
    savedAt?: string;
    truncated?: boolean;
}

@Injectable({providedIn: "root"})
export class JournalEntries {
    private readonly STORAGE_KEY_DEV = 'journal_dev_log';
    private readonly STORAGE_KEY_SHE = 'journal_shekinah';
    private readonly STORAGE_KEY_AI = 'journal_ai_insights';
    private readonly STORAGE_PENDING_SYNC = 'journal_pending_sync';
    private isSessionActive = false;
    private localRevision = 0;
    private saveQueue: Promise<void> = Promise.resolve();
    private http = inject(HttpClient);
    private notifications = inject(NotificationService);

    // Дефолтные записи
    private readonly DEFAULT_DEV_LOG: JournalEntry[] = [
        {
            "date": "2026-02-08",
            "entry": "--- \n stack: Astro, Mantine, Svelte \n topic: UI Architecture \n --- \n Исследуем синергию Astro и Svelte. Astro идеально подходит для контентных сайтов (Школа Христа), а Svelte обеспечивает реактивность там, где она нужна. Mantine дает нам готовую библиотеку компонентов мирового уровня.",
        }
    ];

    private readonly DEFAULT_SHEKINAH: JournalEntry[] = [
        {
            "date": "2026-02-08",
            "entry": "Начало хроник Mission Shekinah. Свет во тьме светит."
        }
    ];

    private readonly DEFAULT_AI_INSIGHTS: JournalEntry[] = [
        {
            "date": "2026-02-08",
            "entry": "--- \n philosophy: AI Symbiosis \n --- \n ИИ не заменяет человека, он масштабирует его интенцию."
        }
    ];

    private dev_log_signal = signal<JournalEntry[]>([]);
    private shekinah_signal = signal<JournalEntry[]>([]);
    private ai_insights_signal = signal<JournalEntry[]>([]);
    private isLoading = signal(false);
    private isSaving = signal(false);
    readonly sessionExpired = signal(false);

    private readonly journalMap: Record<JournalKey, {
        signal: WritableSignal<JournalEntry[]>;
        storageKey: string;
        defaults: JournalEntry[];
    }> = {
        dev_log: {
            signal: this.dev_log_signal,
            storageKey: this.STORAGE_KEY_DEV,
            defaults: this.DEFAULT_DEV_LOG
        },
        shekinah: {
            signal: this.shekinah_signal,
            storageKey: this.STORAGE_KEY_SHE,
            defaults: this.DEFAULT_SHEKINAH
        },
        ai_insights: {
            signal: this.ai_insights_signal,
            storageKey: this.STORAGE_KEY_AI,
            defaults: this.DEFAULT_AI_INSIGHTS
        }
    };

    constructor() {
        this.loadFromLocalStorage();
    }

    async initializeAuthenticatedSession() {
        this.sessionExpired.set(false);
        this.isSessionActive = true;
        await this.loadFromServer();
    }

    endAuthenticatedSession() {
        this.isSessionActive = false;
    }

    private isJournalKey(journal: string): journal is JournalKey {
        return journal === 'dev_log' || journal === 'shekinah' || journal === 'ai_insights';
    }

    private sanitizeEntry(raw: unknown): JournalEntry | null {
        if (!raw || typeof raw !== 'object') {
            return null;
        }
        const candidate = raw as { date?: unknown; entry?: unknown; pinned?: unknown; id?: unknown; kind?: unknown };
        if (typeof candidate.date !== 'string' || typeof candidate.entry !== 'string') {
            return null;
        }
        const date = candidate.date.trim().slice(0, 32);
        const entry = candidate.entry;
        if (!date || !entry.trim()) {
            return null;
        }
        // Generate ID if not present
        const id = typeof candidate.id === 'string' ? candidate.id : `${date}-${Math.random().toString(36).substr(2, 9)}`;
        const sanitized: JournalEntry = {
            date,
            entry,
            pinned: typeof candidate.pinned === 'boolean' ? candidate.pinned : false,
            id
        };
        if (candidate.kind === 'entry' || candidate.kind === 'question' || candidate.kind === 'answer') {
            sanitized.kind = candidate.kind;
        }
        return sanitized;
    }

    private sanitizeList(raw: unknown): JournalEntry[] {
        if (!Array.isArray(raw)) {
            return [];
        }
        return raw
            .map(item => this.sanitizeEntry(item))
            .filter((item): item is JournalEntry => item !== null);
    }

    private mergeEntries(localEntries: JournalEntry[], serverEntries: JournalEntry[]): JournalEntry[] {
        const indexByKey = new Map<string, number>();
        const merged: JournalEntry[] = [];

        for (const item of [...localEntries, ...serverEntries]) {
            const key = `${item.date}\n${item.kind || 'entry'}\n${item.entry}`;
            const existingIndex = indexByKey.get(key);
            if (existingIndex === undefined) {
                indexByKey.set(key, merged.length);
                merged.push(item);
            } else if (item.pinned && !merged[existingIndex].pinned) {
                // Закрепление с сервера не должно теряться при совпадении содержимого
                merged[existingIndex] = { ...merged[existingIndex], pinned: true };
            }
        }
        return merged;
    }

    private hasPendingSync(): boolean {
        return localStorage.getItem(this.STORAGE_PENDING_SYNC) === '1';
    }

    private setPendingSync(pending: boolean) {
        if (pending) {
            localStorage.setItem(this.STORAGE_PENDING_SYNC, '1');
        } else {
            localStorage.removeItem(this.STORAGE_PENDING_SYNC);
        }
    }

    private async loadFromServer() {
        try {
            this.isLoading.set(true);
            const hadPendingSync = this.hasPendingSync();
            const response = await firstValueFrom(this.http.get<StoredEntries>('/api/entries/load'));

            if (response) {
                for (const key of Object.keys(this.journalMap) as JournalKey[]) {
                    const config = this.journalMap[key];
                    const serverList = this.sanitizeList(response[key]);
                    const localList = config.signal();

                    if (hadPendingSync) {
                        const merged = this.mergeEntries(localList, serverList);
                        config.signal.set(merged.length ? merged : config.defaults);
                    } else {
                        // Пустой список при наличии lastUpdated — осознанно очищенный журнал, а не отсутствие данных
                        const isEmptyJournal = !serverList.length && !response.lastUpdated;
                        config.signal.set(serverList.length ? serverList : (isEmptyJournal ? config.defaults : []));
                    }
                }

                this.fallbackToLocalStorage();
                if (hadPendingSync) {
                    await this.saveToServer();
                }
            }
        } catch (error) {
            console.error('❌ Ошибка при загрузке с сервера:', error);
            if (error instanceof HttpErrorResponse && error.status === 401) {
                this.isSessionActive = false;
                this.sessionExpired.set(true);
                this.notifications.show('Сессия истекла. Войдите снова для синхронизации.', 'error');
            } else {
                this.notifications.show('Сервер недоступен — показаны локальные записи.', 'warning');
            }
            this.loadFromLocalStorage();
        } finally {
            this.isLoading.set(false);
        }
    }

    private loadFromLocalStorage() {
        try {
            for (const config of Object.values(this.journalMap)) {
                const stored = localStorage.getItem(config.storageKey);
                if (!stored) {
                    config.signal.set(config.defaults);
                    continue;
                }
                const parsed = this.sanitizeList(JSON.parse(stored));
                // Сохранённый пустой массив — это очищенный журнал, а не отсутствие данных
                config.signal.set(parsed);
            }
        } catch {
            for (const config of Object.values(this.journalMap)) {
                config.signal.set(config.defaults);
            }
        }
    }

    private async saveToServer() {
        if (!this.isSessionActive) return;

        const revision = this.localRevision;
        try {
            this.isSaving.set(true);
            const result = await firstValueFrom(this.http.post<SaveEntriesResponse>('/api/entries/save', {
                dev_log: this.dev_log_signal(),
                shekinah: this.shekinah_signal(),
                ai_insights: this.ai_insights_signal()
            }));
            if (revision === this.localRevision) {
                this.setPendingSync(false);
            }
            if (result?.truncated) {
                this.notifications.show('Достигнут лимит 500 записей на журнал: старые записи сверх лимита не сохранены на сервере.', 'warning', 6000);
            }
        } catch (error) {
            this.setPendingSync(true);
            this.fallbackToLocalStorage();
            if (error instanceof HttpErrorResponse && error.status === 401) {
                this.isSessionActive = false;
                this.sessionExpired.set(true);
                this.notifications.show('Сессия истекла. Запись сохранена локально — войдите снова для синхронизации.', 'error', 6000);
            } else {
                this.notifications.show('Не удалось сохранить на сервер — запись сохранена локально.', 'warning', 5000);
            }
        } finally {
            this.isSaving.set(false);
        }
    }

    private fallbackToLocalStorage() {
        for (const config of Object.values(this.journalMap)) {
            localStorage.setItem(config.storageKey, JSON.stringify(config.signal()));
        }
    }

    private markLocalChanges() {
        this.localRevision += 1;
        this.setPendingSync(true);
        this.fallbackToLocalStorage();
    }

    private queueServerSave(): Promise<void> {
        this.saveQueue = (this.saveQueue ?? Promise.resolve())
            .then(() => this.saveToServer())
            .catch(() => undefined);
        return this.saveQueue;
    }

    private async persistJournalEntries(journal: JournalKey, entries: JournalEntry[]) {
        this.journalMap[journal].signal.set(entries);
        this.markLocalChanges();
        await this.queueServerSave();
    }

    getEntries(selected_journal: string) {
        if (this.isJournalKey(selected_journal)) {
            return this.journalMap[selected_journal].signal();
        }
        return this.blank_entries;
    }

    addEntryToJournal(journal: string, entry: JournalEntry) {
        const sanitized = this.sanitizeEntry(entry);
        if (!sanitized || !this.isJournalKey(journal)) {
            return;
        }
        // Ensure ID exists
        if (!sanitized.id) {
            sanitized.id = `${sanitized.date}-${Math.random().toString(36).substr(2, 9)}`;
        }
        this.journalMap[journal].signal.update(existing => [sanitized, ...existing]);
        this.markLocalChanges();
        void this.queueServerSave();
    }

    importEntriesToJournal(journal: string, rawEntries: unknown[]): { imported: number; skipped: number } {
        if (!this.isJournalKey(journal)) {
            return { imported: 0, skipped: rawEntries.length };
        }

        const validEntries: JournalEntry[] = [];
        let skipped = 0;

        for (const item of rawEntries) {
            const sanitized = this.sanitizeEntry(item);
            if (sanitized) {
                validEntries.push(sanitized);
            } else {
                skipped += 1;
            }
        }

        if (validEntries.length > 0) {
            this.journalMap[journal].signal.update(existing => [...validEntries, ...existing]);
            this.markLocalChanges();
            void this.queueServerSave();
        }

        return { imported: validEntries.length, skipped };
    }

    async togglePin(journal: string, index: number, pinned: boolean) {
        if (!this.isJournalKey(journal) || typeof pinned !== 'boolean') {
            return false;
        }
        const entries = this.journalMap[journal].signal();
        if (!Number.isInteger(index) || index < 0 || index >= entries.length) {
            return false;
        }

        const updated = [...entries];
        updated[index] = { ...updated[index], pinned };
        await this.persistJournalEntries(journal, updated);
        return true;
    }

    async deleteEntry(journal: string, index: number) {
        if (!this.isJournalKey(journal)) {
            return false;
        }
        const entries = this.journalMap[journal].signal();
        if (!Number.isInteger(index) || index < 0 || index >= entries.length) {
            return false;
        }

        await this.persistJournalEntries(journal, entries.filter((_, entryIndex) => entryIndex !== index));
        return true;
    }

    async clearJournal(journal: string) {
        if (!this.isJournalKey(journal)) {
            return false;
        }
        await this.persistJournalEntries(journal, []);
        return true;
    }

    async updateEntry(journal: string, index: number, entry: string) {
        if (!this.isJournalKey(journal) || typeof entry !== 'string' || !entry.trim() || entry.length > 50_000) {
            return false;
        }
        const entries = this.journalMap[journal].signal();
        if (!Number.isInteger(index) || index < 0 || index >= entries.length) {
            return false;
        }

        const updated = [...entries];
        updated[index] = { ...updated[index], entry: entry.trim() };
        await this.persistJournalEntries(journal, updated);
        return true;
    }

    private blank_entries: JournalEntry[] = [{ "date": "2026-02-08", "entry": "Здесь пока пусто." }];
}
