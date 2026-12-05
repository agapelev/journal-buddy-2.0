// Copyright 2026 - Визуальный компонент записи Льва
import { Component, input, output, ViewEncapsulation } from '@angular/core';
import { renderMarkdown as markdownToHtml } from './markdown';

// Расширяем интерфейс, чтобы он соответствовал нашим новым целям
interface Entry {
    date: string;
    entry: string;
    pinned?: boolean;
    kind?: 'entry' | 'question' | 'answer';
}

@Component({
    selector: 'app-entry',
    standalone: true,
    template: `
    <div class="entry_card" [class.pinned]="entry().pinned">
    <div class="entry_header">
        <div class="date_badge">{{ entry().date }}</div>
        <div class="entry_kind">
            {{ entry().kind === 'question' ? 'Вопрос к Gemini' : entry().kind === 'answer' ? 'Ответ модели' : 'Запись' }}
        </div>
        @if(entry().pinned) {
            <div class="pin_badge">📌 Закреплено</div>
        }
    </div>

    <div class="content_text entry_markdown" [innerHTML]="renderMarkdown(entry().entry)"></div>

    <div class="entry_actions">
        <button
            type="button"
            class="action_button"
            (click)="togglePin()"
            [title]="entry().pinned ? 'Открепить' : 'Закрепить'"
        >
            {{ entry().pinned ? '📌 Открепить' : '📌 Закрепить' }}
        </button>
        <button
            type="button"
            class="action_button"
            (click)="editEntry()"
            title="Редактировать"
        >
            ✏️ Редактировать
        </button>
        <button
            type="button"
            class="action_button delete_button"
            (click)="deleteEntry()"
            title="Удалить"
        >
            🗑️ Удалить
        </button>
    </div>
    </div>
    `,
    styles: [`
        .entry_card.pinned {
            border-left: 4px solid #fbbf24;
            background: linear-gradient(to right, rgba(251, 191, 36, 0.1), transparent);
        }
        .entry_header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 0.5rem;
            gap: 0.5rem;
            flex-wrap: wrap;
        }
        .entry_kind {
            margin-right: auto;
            font-size: 0.75rem;
            font-weight: 600;
            color: #4b5563;
        }
        .pin_badge {
            font-size: 0.75rem;
            padding: 0.25rem 0.5rem;
            background: #fbbf24;
            color: #78350f;
            border-radius: 0.25rem;
            font-weight: 600;
        }
        .entry_actions {
            display: flex;
            gap: 0.5rem;
            margin-top: 0.75rem;
            flex-wrap: wrap;
        }
        .action_button {
            padding: 0.375rem 0.75rem;
            font-size: 0.875rem;
            background: #f3f4f6;
            color: #374151;
            border: 1px solid #d1d5db;
            border-radius: 0.375rem;
            cursor: pointer;
            transition: all 0.2s;
        }
        .action_button:hover {
            background: #e5e7eb;
        }
        .delete_button {
            background: #fef2f2;
            color: #dc2626;
            border-color: #fecaca;
        }
        .delete_button:hover {
            background: #fee2e2;
        }
        .entry_markdown :where(h1, h2, h3) {
            font-weight: 700;
            margin: 0.75rem 0 0.4rem;
        }
        .entry_markdown h1 { font-size: 1.5rem; }
        .entry_markdown h2 { font-size: 1.25rem; }
        .entry_markdown h3 { font-size: 1.125rem; }
        .entry_markdown :where(p, ul, ol, blockquote, pre) {
            margin: 0.5rem 0;
        }
        .entry_markdown :where(ul, ol) {
            padding-left: 1.5rem;
        }
        .entry_markdown ul { list-style: disc; }
        .entry_markdown ol { list-style: decimal; }
        .entry_markdown pre {
            overflow-x: auto;
            padding: 0.75rem;
            border-radius: 0.375rem;
            background: rgba(107, 114, 128, 0.15);
        }
        .entry_markdown code {
            font-family: monospace;
        }
        @media (prefers-color-scheme: dark) {
            .action_button {
                background: #374151;
                color: #f3f4f6;
                border-color: #4b5563;
            }
            .action_button:hover {
                background: #4b5563;
            }
            .delete_button {
                background: #450a0a;
                color: #fca5a5;
                border-color: #7f1d1d;
            }
            .delete_button:hover {
                background: #7f1d1d;
            }
        }
    `],
    encapsulation: ViewEncapsulation.None
})
export class EntryComponent {
    // Входные данные записи
    entry = input.required<Entry>();
    index = input.required<number>();
    journal = input.required<string>();
    togglePinEvent = output<{ index: number; pinned: boolean }>();
    editEvent = output<{ index: number }>();
    deleteEvent = output<{ index: number }>();

    renderMarkdown(markdown: string) {
        return markdownToHtml(markdown);
    }

    togglePin() {
        this.togglePinEvent.emit({
            index: this.index(),
            pinned: !this.entry().pinned
        });
    }

    editEntry() {
        this.editEvent.emit({ index: this.index() });
    }

    deleteEntry() {
        this.deleteEvent.emit({ index: this.index() });
    }

}
