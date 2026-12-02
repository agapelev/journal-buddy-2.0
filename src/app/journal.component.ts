// Copyright 2026 - Основной компонент управления дневником Льва
import { Component, inject, Input, ViewChild, ElementRef, ViewEncapsulation } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { EntryComponent } from './entry.component';
import { JournalEntries } from './journal-entries';
import { NotificationService } from './notification.service';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

@Component({
    selector: 'app-journal',
    standalone: true,
    imports: [EntryComponent, FormsModule],
    template: `
    <div class="header_nav bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
    <button type="button" class="back_button bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200" (click)="goBack()">← К выбору журналов</button>
    <button type="button" class="clear_key_in_journal bg-gray-100 dark:bg-gray-700 text-gray-800 dark:text-gray-200" (click)="clearApiKeyFromJournal()">🔒 Выйти</button>
    <div class="journal_title text-blue-600 dark:text-blue-400">Выбран: {{ journalTitle }}</div>
    </div>

    <div class="add_entry_box bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
    <h3>Записать новое событие</h3>
    <textarea [(ngModel)]="newEntryText" placeholder="Что произошло сегодня в разработке?"></textarea>
    <button type="button" class="save_btn" (click)="addNewEntry()">Сохранить в дневник</button>
    </div>

    <div class="question_box">
    <div class="error_message" [hidden]="error_message.length === 0">
    {{error_message}}
    </div>
    <label for="question">Спросите Gemini о ваших записях</label>
    <input id="question" type="text" name="question" [(ngModel)]="question" (keyup)="inputChanged($event)"
    placeholder="Например: Какие баги мы исправили вчера?" />
    <button type="button" class="ask_btn" (click)="ask_question()">Спросить Близнецов</button>

    <div class="helper_heading">Идеи для вопросов:</div>
    <ul class="helper_list">
    <li><button type="button" class="bg-transparent border-0 p-0 text-inherit underline cursor-pointer text-left" (click)="ask('Сделай краткий обзор моих успехов за последнюю неделю')">Обзор успехов за неделю</button></li>
    <li><button type="button" class="bg-transparent border-0 p-0 text-inherit underline cursor-pointer text-left" (click)="ask('Какие технические сложности у меня возникали чаще всего?')">Анализ сложностей</button></li>
    <li><button type="button" class="bg-transparent border-0 p-0 text-inherit underline cursor-pointer text-left" (click)="ask('На основе моих записей, какой следующий шаг в обучении мне стоит сделать?')">Совет по обучению</button></li>
    </ul>
    </div>

    <div class="loading" [hidden]="!loading">
    <div class="spinner"></div> Думаю над ответом...
    </div>

    <div class="answer_box" [hidden]="answer.length === 0">
    <h1 [hidden]="!valid_answer">Ответ Gemini 3:</h1>
    @for(answerLine of answer.split("\n"); track $index) {
        <p>{{answerLine}}</p>
    }
    </div>

    <div class="export_import_box">
    <h3>💾 Управление записями</h3>
    <button class="export_btn" (click)="exportEntries()">📤 Экспортировать записи (JSON)</button>
    <button class="import_btn" (click)="triggerImport()">📥 Импортировать записи</button>
    <input #fileInput type="file" accept=".json" (change)="importEntries($event)" style="display:none" />
    </div>

    <h1 class="journal_entries_header">Летопись событий:</h1>
    <div class="entries_container">
    @for(entry of journalEntries.getEntries(this.selected_journal); track $index) {
        <app-entry [entry]="entry" />
    }
    </div>
    `,
    styles: [],
    encapsulation: ViewEncapsulation.None
})
export class JournalComponent {
    @Input() selected_journal = ""
    @Input() goBack: () => void = () => undefined;
    @Input() logout: () => Promise<void> = () => Promise.resolve();

    private readonly MAX_PROMPT_CHARS = 30_000;

    journalEntries = inject(JournalEntries);
    private http = inject(HttpClient);
    private notifications = inject(NotificationService);

    newEntryText = ""; // Текст новой записи
    question = "";
    answer = "";
    valid_answer = false;
    error_message = "";
    loading = false;

    get journalTitle(): string {
        if (this.selected_journal === 'dev_log') return '🛠 Dev Log';
        if (this.selected_journal === 'shekinah') return '⛪ Mission Shekinah';
        return '🧠 AI Insights';
    }

    clearApiKeyFromJournal() {
        void this.logout();
    }

    private formatLocalDate(date = new Date()): string {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    /**
     * НАЗИДАНИЕ: "Всякий, слышащий слова сии и исполняющий их,
     * уподобится мужу благоразумному" (Мф. 7:24).
     * Мы добавляем метод сохранения, чтобы твои труды не пропали впустую.
     */
    addNewEntry() {
        if (!this.newEntryText.trim()) return;

        const today = this.formatLocalDate();
        const newEntry = {
            date: today,
            entry: `--- \n status: Logged \n --- \n ${this.newEntryText}`
        };

        // Вызываем метод сервиса (его мы обновим в следующем файле)
        this.journalEntries.addEntryToJournal(this.selected_journal, newEntry);
        this.newEntryText = "";
    }

    inputChanged(e: KeyboardEvent) {
        if(e.key == "Enter") this.ask_question();
        if(this.question.trim() != "") this.error_message = "";
    }

    async ask_question() {
        if(this.question.trim() == "") {
            this.error_message = "Пожалуйста, введите вопрос для Gemini.";
            return;
        }
        await this.ask(this.question.trim());
    }

    async ask(question_to_ask: string) {
        this.question = question_to_ask;
        this.error_message = "";
        
        this.loading = true;
        const today = new Date().toLocaleDateString('ru-RU');

        const header = `Сегодня: ${today}. Ты — мудрый помощник по анализу дневника разработчика. В конце сообщения я дам тебе записи. Ответь кратко на вопрос: ${question_to_ask}. Если записей много, используй список. Вот записи:\n`;
        const entries = this.journalEntries.getEntries(this.selected_journal);
        let prompt = header;
        let includedCount = 0;

        for (const entry of entries) {
            const chunk = `${entry.date}\n${entry.entry}\n\n`;
            if (prompt.length + chunk.length > this.MAX_PROMPT_CHARS) {
                break;
            }
            prompt += chunk;
            includedCount += 1;
        }

        if (includedCount < entries.length) {
            this.notifications.show(
                `В контекст вопроса включены последние ${includedCount} из ${entries.length} записей (лимит длины запроса).`,
                'info',
                5000
            );
        }

        const geminiOutput = await this.callGemini(prompt);
        this.loading = false;

        if(geminiOutput == "-1") {
            this.answer = "❌ Не удалось получить ответ от Gemini. Проверьте подключение к интернету и попробуйте еще раз.";
            this.valid_answer = false;
            this.error_message = "Ошибка при запросе к Gemini";
        } else if(geminiOutput == "-2") {
            this.answer = "🔴 Сессия завершена. Войдите снова, чтобы продолжить.";
            this.valid_answer = false;
            this.error_message = "Сессия истекла";
        } else if(geminiOutput == "-3") {
            this.answer = "⚠️ Вопрос слишком длинный или некорректный для обработки.";
            this.valid_answer = false;
            this.error_message = "Превышен допустимый размер запроса";
        } else {
            this.answer = geminiOutput;
            this.valid_answer = true;
        }
    }

    async callGemini(prompt: string) {
        try {
            const response = await firstValueFrom(this.http.post<{ text: string }>('/api/ai/ask', { prompt }));
            const text = response.text;
            if (!text || text.trim().length === 0) {
                console.warn('Gemini вернул пустой ответ');
                return "-1";
            }
            
            return text;
        } catch(error: unknown) {
            const statusCode = error instanceof HttpErrorResponse ? error.status : 0;
            if (statusCode === 401) {
                await this.logout();
                return "-2";
            }
            if (statusCode === 400) {
                return "-3";
            }
            console.error('Ошибка при запросе к Gemini:', error);
            return "-1";
        }
    }

    /**
     * 📤 Экспортирует все записи текущего журнала в JSON файл
     */
    exportEntries() {
        const entries = this.journalEntries.getEntries(this.selected_journal);
        const journalName = this.journalTitle;
        
        const dataToExport = {
            version: '1.0',
            journal: this.selected_journal,
            journalName: journalName,
            exportedAt: new Date().toISOString(),
            entries: entries
        };

        const jsonString = JSON.stringify(dataToExport, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        
        const link = document.createElement('a');
        link.href = url;
        link.download = `journal-${this.selected_journal}-${this.formatLocalDate()}.json`;
        link.click();
        
        URL.revokeObjectURL(url);
        this.notifications.show(`Экспортировано ${entries.length} записей из «${journalName}».`, 'success');
    }

    /**
     * 📥 Триггерит клик по скрытому input file
     */
    @ViewChild('fileInput') fileInput?: ElementRef;
    
    triggerImport() {
        this.fileInput?.nativeElement.click();
    }

    /**
     * 📥 Импортирует записи из JSON файла
     */
    importEntries(event: Event) {
        const input = event.target as HTMLInputElement;
        const file = input.files?.[0];
        
        if (!file) {
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const content = e.target?.result as string;
                const data = JSON.parse(content);
                
                if (data && Array.isArray(data.entries)) {
                    const { imported, skipped } = this.journalEntries.importEntriesToJournal(
                        this.selected_journal,
                        data.entries
                    );

                    if (imported === 0) {
                        this.notifications.show('В файле не найдено корректных записей (нужны поля date и entry).', 'warning');
                    } else if (skipped > 0) {
                        this.notifications.show(`Импортировано ${imported} записей (пропущено некорректных: ${skipped}).`, 'warning', 6000);
                    } else {
                        this.notifications.show(`Успешно импортировано ${imported} записей!`, 'success');
                    }
                } else {
                    this.notifications.show('Некорректный формат JSON. Требуется структура: { entries: [...] }', 'error');
                }
            } catch (error) {
                console.error('Ошибка при импорте:', error);
                this.notifications.show('Ошибка при чтении файла. Проверьте, что это корректный JSON.', 'error');
            }
        };
        
        reader.readAsText(file);
        // Сбрасываем input чтобы можно было импортировать тот же файл снова
        input.value = '';
    }
}
