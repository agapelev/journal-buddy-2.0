// Copyright 2026 - Дневник разработки Льва и Gemini 3
// Адаптировано из оригинального Google LLC образца

import { Component, effect, signal, OnInit, inject, ViewEncapsulation } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { AuthGateComponent } from './auth-gate.component';
import { JournalComponent } from './journal.component'
import { JournalEntries } from './journal-entries';
import { NotificationService } from './notification.service';
import { ThemeService } from './theme.service';

import { HeaderComponent } from './header/header.component';
import { FooterComponent } from './footer/footer.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [AuthGateComponent, JournalComponent, HeaderComponent, FooterComponent],
  template: `
  <div class="app-container">
  <app-header></app-header>

  <main class="main-content">
  @if(isCheckingSession()) {
    <p class="text-center text-cyan-400" role="status">Проверяем сессию…</p>
  } @else if(isAuthenticated() && selected_journal()) {
    <app-journal
    [selected_journal]="selected_journal()"
    [goBack]="goBack"
    [logout]="logout"
    />
  } @else {
    <header class="welcome-section">
    <h3 class="main-title font-bold text-5xl text-center">
    <span class="bg-clip-text text-transparent bg-gradient-to-r from-blue-500 to-cyan-300 animate-pulse">
    Journal
    </span>
    <span class="text-slate-400 italic mx-2">Web</span>
    <span class="bg-clip-text text-transparent bg-gradient-to-r from-cyan-300 to-indigo-500 drop-shadow-lg">
    Arystan
    </span>
    </h3>
    <p class="subtitle">
    <span class="subtitle-word subtitle-1">Web</span>
    <span class="subtitle-word subtitle-2">Development</span>
    <span class="subtitle-word subtitle-3">Studio</span>
    <span class="subtitle-word subtitle-1">&</span>
    <span class="subtitle-word subtitle-2">Shekinah</span>
    <span class="subtitle-word subtitle-3">Mission</span>
    </p>
    </header>

    @if(isAuthenticated()) {
    <section class="journal-selection">
    <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
      <h2 class="selection-title !mb-0">Выберите журнал</h2>
      <button
        type="button"
        (click)="logout()"
        class="clear_key_in_journal text-xs"
      >
        🔒 Завершить сессию
      </button>
    </div>

    <div class="journal-cards">
    <button type="button" class="journal-card dev-card w-full" (click)="select_dev_log()">
    <div class="card-icon">🛠</div>
    <h3 class="card-title">Dev Log: Web & AI</h3>
    <p class="card-desc">Технические решения, исправление багов и прогресс в изучении Angular</p>
    </button>

    <button type="button" class="journal-card shekinah-card w-full" (click)="select_shekinah()">
    <div class="card-icon">⛪</div>
    <h3 class="card-title">Mission Shekinah</h3>
    <p class="card-desc">Миссия Шехина и Хроники Школы Христа</p>
    </button>

    <button type="button" class="journal-card ai-card w-full" (click)="select_ai_insights()">
    <div class="card-icon">🧠</div>
    <h3 class="card-title">AI & Philosophy</h3>
    <p class="card-desc">Размышления о будущем технологий и духовном трезвении</p>
    </button>
    </div>
    </section>

    <span class="subtitle-word subtitle-1 drop-shadow-[0_0_10px_rgba(56,189,248,0.8)] text-sky-400 mt-8">AI & Web Studio</span>

    <header class="welcome-section">
    <h2 class="main-title">
    <span class="title-word title-1">Shekinah</span>
    <span class="title-word title-2">Mission</span>
    <span class="title-word title-3">Cloud</span>
    </h2>
    <p class="subtitle">
    <span class="subtitle-word subtitle-1">Мы используем Angular, Gemini и Git</span>
    <span class="subtitle-word subtitle-2">не ради них самих,</span>
    <span class="subtitle-word subtitle-3">а чтобы явить творческую силу, данную Богом.</span>
    </p>
    </header>
    <header class="welcome-section">
    <h3 class="main-title font-bold text-5xl text-center">
    <span class="bg-clip-text text-transparent bg-gradient-to-r from-blue-500 to-cyan-300 animate-pulse">
    School
    </span>
    <span class="text-slate-400 italic mx-2">of</span>
    <span class="bg-clip-text text-transparent bg-gradient-to-r from-cyan-300 to-indigo-500 drop-shadow-lg">
    Christ
    </span>
    </h3>
    <p class="subtitle">
    <span class="subtitle-word subtitle-1">В эпоху ИИ важно не потерять самопознание.</span>
    <span class="subtitle-word subtitle-2">Технология — лишь служанка, а господин — дух,</span>
    <span class="subtitle-word subtitle-3">обученный в Школе Христа.</span>
    </p>
    </header>
    } @else {
    @if(sessionCheckError()) {
      <div class="w-full max-w-lg mx-auto mb-4 px-4">
        <div class="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200 text-xs sm:text-sm flex items-center justify-between gap-3" role="alert">
          <span>{{ sessionCheckError() }}</span>
          <button type="button" (click)="checkSession()" class="px-2.5 py-1 rounded-lg bg-amber-200/70 dark:bg-amber-800/70 font-semibold text-xs shrink-0 cursor-pointer">
            Повторить
          </button>
        </div>
      </div>
    }
    <app-auth-gate (authenticated)="onAuthenticated()" />
    }
  }
  </main>

  @if(notifications.notification(); as toast) {
    <div
      class="fixed bottom-20 right-4 z-[1000] max-w-sm px-4 py-3 rounded-xl shadow-xl border text-sm font-medium flex items-start gap-3 backdrop-blur-md"
      [class]="toastClass(toast.type)"
      role="status"
    >
      <span class="flex-1">{{ toast.text }}</span>
      <button type="button" (click)="notifications.dismiss()" class="opacity-70 hover:opacity-100 text-xs cursor-pointer" aria-label="Закрыть уведомление">✕</button>
    </div>
  }

  <app-footer></app-footer>
  </div>
  `,
  styles: [],
  encapsulation: ViewEncapsulation.None
})
export class AppComponent implements OnInit {
  selected_journal = signal("")
  isAuthenticated = signal(false);
  isCheckingSession = signal(true);
  sessionCheckError = signal('');
  private http = inject(HttpClient);
  private journalEntries = inject(JournalEntries);
  notifications = inject(NotificationService);
  themeService = inject(ThemeService);

  constructor() {
    effect(() => {
      if (this.journalEntries.sessionExpired()) {
        this.isAuthenticated.set(false);
        this.selected_journal.set('');
      }
    });
  }

  async ngOnInit() {
    await this.checkSession();
  }

  async checkSession() {
    this.isCheckingSession.set(true);
    this.sessionCheckError.set('');
    try {
      const session = await firstValueFrom(this.http.get<{ authenticated: boolean }>('/api/auth/session'));
      if (session.authenticated === true) {
        await this.journalEntries.initializeAuthenticatedSession();
        this.isAuthenticated.set(true);
      }
    } catch (error: unknown) {
      this.isAuthenticated.set(false);
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      if (status === 503) {
        this.sessionCheckError.set('Сервер авторизации не настроен (отсутствует GEMINI_API_KEY).');
      } else if (status === 404 || status === 0) {
        this.sessionCheckError.set('API авторизации недоступен. Убедитесь, что запущен сервер API.');
      } else {
        this.sessionCheckError.set('Не удалось проверить текущую сессию.');
      }
    } finally {
      this.isCheckingSession.set(false);
    }
  }

  toastClass(type: 'info' | 'success' | 'warning' | 'error'): string {
    if (type === 'error') {
      return 'bg-red-50/95 dark:bg-red-950/95 border-red-300 dark:border-red-700 text-red-800 dark:text-red-200';
    }
    if (type === 'warning') {
      return 'bg-amber-50/95 dark:bg-amber-950/95 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200';
    }
    if (type === 'success') {
      return 'bg-emerald-50/95 dark:bg-emerald-950/95 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200';
    }
    return 'bg-slate-50/95 dark:bg-slate-900/95 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100';
  }

  async onAuthenticated() {
    this.sessionCheckError.set('');
    await this.journalEntries.initializeAuthenticatedSession();
    if (!this.journalEntries.sessionExpired()) {
      this.isAuthenticated.set(true);
    }
  }

  logout = async () => {
    try {
      await firstValueFrom(this.http.post('/api/auth/logout', {}));
      this.journalEntries.endAuthenticatedSession();
      this.isAuthenticated.set(false);
      this.selected_journal.set("");
    } catch {
      this.notifications.show('Не удалось завершить сессию. Проверьте соединение и повторите попытку.', 'error');
    }
  }

  // Метод возврата (стрелочная функция для сохранения контекста)
  goBack = () => {
    this.selected_journal.set("");
  }

  // Методы выбора журналов
  select_dev_log() {
    this.checkKeyAndSelect("dev_log");
  }

  select_shekinah() {
    this.checkKeyAndSelect("shekinah");
  }

  select_ai_insights() {
    this.checkKeyAndSelect("ai_insights");
  }

  // Общий метод проверки ключа перед входом
  private checkKeyAndSelect(journalId: string) {
    if(this.isAuthenticated()) {
      this.selected_journal.set(journalId);
    }
  }
}
