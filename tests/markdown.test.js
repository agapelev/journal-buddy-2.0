import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../src/app/markdown.ts';

describe('journal Markdown rendering', () => {
  it('renders standard Markdown blocks and inline formatting', () => {
    const html = renderMarkdown('# Heading\n\n**bold** and `code`\n\n- first\n- second');

    expect(html).toContain('<h1>Heading</h1>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<code>code</code>');
    expect(html).toContain('<li>first</li>');
  });
});