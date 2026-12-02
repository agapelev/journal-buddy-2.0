// Copyright 2026 - Визуальный компонент записи Льва
import { Component, input, computed, ViewEncapsulation } from '@angular/core';

// Расширяем интерфейс, чтобы он соответствовал нашим новым целям
interface Entry {
    date: string;
    entry: string;
}

@Component({
    selector: 'app-entry',
    standalone: true,
    template: `
    <div class="entry_card">
    <div class="date_badge">{{ entry().date }}</div>

    <div class="content_text">
    @for(line of processedLines(); track $index) {
        @if(line.isMetadata) {
            <div class="metadata_line">{{ line.text }}</div>
        } @else {
            <p>{{ line.text }}</p>
        }
    }
    </div>
    </div>
    `,
    styles: [],
    encapsulation: ViewEncapsulation.None
})
export class EntryComponent {
    // Входные данные записи
    entry = input.required<Entry>();

    /**
     * Логика обработки текста: отделяем только стартовый frontmatter-блок (между ---),
     * чтобы разделители внутри обычного текста не ломали разметку.
     */
    processedLines = computed(() => {
        const rawEntry = typeof this.entry()?.entry === 'string' ? this.entry().entry : '';
        const lines = rawEntry.split('\n');

        if (lines[0]?.trim() === '---') {
            const closingIndex = lines.findIndex((line, index) => index > 0 && line.trim() === '---');
            if (closingIndex > 0) {
                const parsed: { text: string; isMetadata: boolean }[] = [
                    { text: '⚙️ CONFIG', isMetadata: true }
                ];
                for (let i = 1; i < closingIndex; i += 1) {
                    parsed.push({ text: lines[i], isMetadata: true });
                }
                for (let i = closingIndex + 1; i < lines.length; i += 1) {
                    parsed.push({ text: lines[i], isMetadata: false });
                }
                return parsed;
            }
        }

        return lines.map(line => ({ text: line, isMetadata: false }));
    });
}
