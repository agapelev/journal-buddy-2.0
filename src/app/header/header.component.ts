import { Component, inject, ViewEncapsulation } from '@angular/core';
import { ThemeService } from '../theme.service';

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [],
  template: `
  <header class="main-header">
  <div class="header-content">
  <div class="header-left">
  <!-- Кликабельный логотип как обычная ссылка -->
  <a href="/" class="logo-link">
  <img src="assets/logo-ms-sock.png" alt="Web Arystan Logo" class="logo" />
  </a>
  </div>
  <nav class="header-nav">
  <ul>
  @for (link of navLinks; track link.url) {
  <li>
  <a [href]="link.url" target="_blank" rel="noopener">{{ link.label }}</a>
  </li>
  }
  </ul>
  </nav>
  <div class="header-right">
  <!-- Theme toggle button -->
  <button
  (click)="themeService.toggleTheme()"
  class="theme-toggle-button"
  [attr.title]="themeService.isDark() ? 'Светлая тема' : 'Тёмная тема'"
  >
  {{ themeService.isDark() ? '☀️' : '🌙' }}
  </button>
  </div>
  </div>
  </header>
  `,
  styles: [
    `
    .logo-link {
      display: inline-block;
      text-decoration: none;
    }

    .logo {
      height: 40px;
      width: auto;
      cursor: pointer;
      transition: opacity 0.2s ease;
    }

    .logo:hover {
      opacity: 0.8;
    }
    `
  ],
  encapsulation: ViewEncapsulation.None
})
export class HeaderComponent {
  themeService = inject(ThemeService);

  navLinks = [
    { label: 'Shekinah Mission', url: 'https://citadel-cloud.pages.dev/' },
    { label: 'Citadel Spirit', url: 'https://citadel-spirit.pages.dev/' },
    { label: 'School of Christ', url: 'https://citadel-school.pages.dev/' },
    { label: 'Shekinah Blog', url: 'https://spirit-journal.netlify.app/' },
    { label: 'PIM', url: 'https://citadel-oracle.vercel.app/' },
    { label: 'AI', url: 'https://ai.dessyatykh.workers.dev/' },
  ];
}
