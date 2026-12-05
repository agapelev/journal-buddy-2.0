import { marked } from 'marked';

export function renderMarkdown(markdown: string): string {
    const html = marked.parse(markdown, { async: false });
    return typeof html === 'string' ? html : '';
}