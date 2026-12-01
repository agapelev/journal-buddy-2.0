// Copyright 2026 - Бортовой журнал Льва: Хроники Технологий и ИИ
import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export interface JournalEntry {
    date: string;
    entry: string;
}

interface StoredEntries {
    dev_log: JournalEntry[];
    shekinah: JournalEntry[];
    ai_insights: JournalEntry[];
    lastUpdated?: string;
}

@Injectable({providedIn: "root"})
export class JournalEntries {
    private readonly STORAGE_KEY_DEV = 'journal_dev_log';
    private readonly STORAGE_KEY_SHE = 'journal_shekinah';
    private readonly STORAGE_KEY_AI = 'journal_ai_insights';
    private isSessionActive = false;
    private http = inject(HttpClient);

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

    constructor() {
        this.loadFromLocalStorage();
    }

    async initializeAuthenticatedSession() {
        await this.loadFromServer();
        this.isSessionActive = true;
    }

    endAuthenticatedSession() {
        this.isSessionActive = false;
    }

    private async loadFromServer() {
        try {
            this.isLoading.set(true);
            const response = await firstValueFrom(this.http.get<StoredEntries>('/api/entries/load'));

            if (response) {
                this.dev_log_signal.set(response.dev_log?.length ? response.dev_log : this.DEFAULT_DEV_LOG);
                this.shekinah_signal.set(response.shekinah?.length ? response.shekinah : this.DEFAULT_SHEKINAH);
                this.ai_insights_signal.set(response.ai_insights?.length ? response.ai_insights : this.DEFAULT_AI_INSIGHTS);

                this.fallbackToLocalStorage();
            }
        } catch (error) {
            console.error('❌ Ошибка при загрузке с сервера:', error);
            this.loadFromLocalStorage();
        } finally {
            this.isLoading.set(false);
        }
    }

    private loadFromLocalStorage() {
        try {
            const devStored = localStorage.getItem(this.STORAGE_KEY_DEV);
            this.dev_log_signal.set(devStored ? JSON.parse(devStored) : this.DEFAULT_DEV_LOG);

            const sheStored = localStorage.getItem(this.STORAGE_KEY_SHE);
            this.shekinah_signal.set(sheStored ? JSON.parse(sheStored) : this.DEFAULT_SHEKINAH);

            const aiStored = localStorage.getItem(this.STORAGE_KEY_AI);
            this.ai_insights_signal.set(aiStored ? JSON.parse(aiStored) : this.DEFAULT_AI_INSIGHTS);
        } catch {
            this.dev_log_signal.set(this.DEFAULT_DEV_LOG);
            this.shekinah_signal.set(this.DEFAULT_SHEKINAH);
            this.ai_insights_signal.set(this.DEFAULT_AI_INSIGHTS);
        }
    }

    private async saveToServer() {
        if (!this.isSessionActive) return;

        try {
            this.isSaving.set(true);
            await firstValueFrom(this.http.post('/api/entries/save', {
                dev_log: this.dev_log_signal(),
                shekinah: this.shekinah_signal(),
                ai_insights: this.ai_insights_signal()
            }));
        } catch {
            this.fallbackToLocalStorage();
        } finally {
            this.isSaving.set(false);
        }
    }

    private fallbackToLocalStorage() {
        localStorage.setItem(this.STORAGE_KEY_DEV, JSON.stringify(this.dev_log_signal()));
        localStorage.setItem(this.STORAGE_KEY_SHE, JSON.stringify(this.shekinah_signal()));
        localStorage.setItem(this.STORAGE_KEY_AI, JSON.stringify(this.ai_insights_signal()));
    }

    getEntries(selected_journal: string) {
        if(selected_journal === "dev_log") return this.dev_log_signal();
        if(selected_journal === "shekinah") return this.shekinah_signal();
        if(selected_journal === "ai_insights") return this.ai_insights_signal();
        return this.blank_entries;
    }

    addEntryToJournal(journal: string, entry: JournalEntry) {
        if (journal === 'dev_log') {
            this.dev_log_signal.update(e => [entry, ...e]);
        } else if (journal === 'shekinah') {
            this.shekinah_signal.update(e => [entry, ...e]);
        } else if (journal === 'ai_insights') {
            this.ai_insights_signal.update(e => [entry, ...e]);
        }
        this.fallbackToLocalStorage();
        void this.saveToServer();
    }

    private blank_entries = [{ "date": "2026-02-08", "entry": "Здесь пока пусто." }];
}
