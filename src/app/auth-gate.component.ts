import { Component, EventEmitter, OnDestroy, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-auth-gate',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <section class="w-full max-w-lg mx-auto my-6 px-4" aria-labelledby="auth-gate-title">
      <div class="rounded-3xl bg-white/95 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700/80 shadow-2xl backdrop-blur-xl p-7 sm:p-9 transition-colors">
        <div class="flex flex-col items-center text-center mb-6">
          <div class="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-500/15 via-cyan-400/15 to-indigo-500/20 border border-cyan-500/30 flex items-center justify-center mb-4 shadow-lg shadow-cyan-500/10">
            <span class="text-2xl" aria-hidden="true">{{ isUnlocked() ? '✨' : '🏛️' }}</span>
          </div>
          <h2 id="auth-gate-title" class="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
            Врата доступа
          </h2>
          <p class="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Двухэтапная проверка ключа перед входом в личные журналы
          </p>
        </div>

        <!-- Индикатор двух этапов серверной проверки без раскрытия провайдера -->
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-6 text-xs">
          <div
            class="rounded-xl px-3.5 py-2.5 border transition-colors"
            [ngClass]="stageBadgeClass()"
          >
            <div class="font-bold uppercase tracking-wider text-[10px] opacity-80">Этап I • Идентичность</div>
            <div class="mt-0.5 font-medium">Сверка с серверным эталоном</div>
          </div>
          <div
            class="rounded-xl px-3.5 py-2.5 border transition-colors"
            [ngClass]="stageBadgeClass()"
          >
            <div class="font-bold uppercase tracking-wider text-[10px] opacity-80">Этап II • Подлинность</div>
            <div class="mt-0.5 font-medium">Проверка действительности ключа</div>
          </div>
        </div>

        <form (ngSubmit)="login()" class="space-y-4">
          <div>
            <label for="access-gate-key" class="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2">
              Ключ доступа
            </label>
            <div class="relative flex items-center">
              <input
                id="access-gate-key"
                [type]="showKey() ? 'text' : 'password'"
                name="apiKey"
                [(ngModel)]="apiKey"
                placeholder="Введите секретный ключ доступа..."
                autocomplete="off"
                spellcheck="false"
                [disabled]="isLoggingIn() || isUnlocked()"
                class="w-full px-4 py-3.5 pr-12 rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/90 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 font-mono text-sm focus:outline-none focus:border-blue-500 dark:focus:border-cyan-400 transition-colors"
              />
              <button
                type="button"
                (click)="toggleShowKey()"
                [disabled]="isLoggingIn() || isUnlocked()"
                [attr.aria-label]="showKey() ? 'Скрыть ключ' : 'Показать ключ'"
                class="absolute right-3 p-1.5 rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
              >
                <span aria-hidden="true">{{ showKey() ? '🔒' : '👁️' }}</span>
              </button>
            </div>
          </div>

          @if(loginError()) {
            <div class="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-red-700 dark:text-red-300 text-xs sm:text-sm font-medium" role="alert">
              {{ loginError() }}
            </div>
          }

          @if(isUnlocked()) {
            <div class="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-700/70 text-emerald-700 dark:text-emerald-300 text-xs sm:text-sm font-semibold text-center" role="status">
              ✨ Обе ступени пройдены. Врата открыты!
            </div>
          }

          <button
            type="submit"
            [disabled]="isLoggingIn() || isUnlocked() || !apiKey.trim()"
            class="w-full py-3.5 px-5 rounded-xl font-bold text-sm tracking-wide text-white bg-gradient-to-r from-blue-600 via-cyan-600 to-indigo-600 hover:from-blue-500 hover:via-cyan-500 hover:to-indigo-500 disabled:opacity-45 disabled:cursor-not-allowed shadow-lg shadow-blue-500/20 transition-all cursor-pointer"
          >
            {{ isUnlocked() ? 'Врата открыты ✨' : isLoggingIn() ? 'Проверяем обе ступени…' : 'Проверить и войти' }}
          </button>
        </form>

        <p class="mt-5 text-center text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
          Ключ проверяется исключительно на сервере и не сохраняется в браузере.
        </p>
      </div>
    </section>
  `
})
export class AuthGateComponent implements OnDestroy {
  @Output() authenticated = new EventEmitter<void>();

  apiKey = '';
  showKey = signal(false);
  isLoggingIn = signal(false);
  isUnlocked = signal(false);
  loginError = signal('');

  private http = inject(HttpClient);
  private redirectTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnDestroy() {
    if (this.redirectTimer) {
      clearTimeout(this.redirectTimer);
      this.redirectTimer = null;
    }
  }

  toggleShowKey() {
    this.showKey.update(visible => !visible);
  }

  stageBadgeClass(): string {
    if (this.isUnlocked()) {
      return 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300';
    }
    if (this.isLoggingIn()) {
      return 'bg-cyan-50 dark:bg-cyan-950/40 border-cyan-300 dark:border-cyan-700 text-cyan-800 dark:text-cyan-300 animate-pulse';
    }
    return 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300';
  }

  async login() {
    const trimmedKey = this.apiKey.trim();
    if (!trimmedKey || this.isLoggingIn() || this.isUnlocked()) {
      return;
    }

    // Очищаем поле ввода до сетевого запроса, чтобы ключ не оставался в памяти UI
    this.apiKey = '';
    this.showKey.set(false);
    this.loginError.set('');
    this.isLoggingIn.set(true);

    try {
      await firstValueFrom(this.http.post('/api/auth/login', { apiKey: trimmedKey }));
      this.isUnlocked.set(true);
      this.redirectTimer = setTimeout(() => {
        this.authenticated.emit();
      }, 650);
    } catch (error) {
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      if (status === 401) {
        this.loginError.set('Ключ не прошёл проверку. Проверьте правильность ключа и повторите попытку.');
      } else if (status === 429) {
        this.loginError.set('Слишком много попыток входа. Подождите 15 минут и повторите попытку.');
      } else if (status === 503) {
        this.loginError.set('Сервис проверки временно недоступен. Попробуйте позже.');
      } else if (status === 404 || status === 0) {
        this.loginError.set('Сервер авторизации недоступен. Проверьте запуск API-маршрутов.');
      } else {
        this.loginError.set('Не удалось выполнить вход. Проверьте соединение и повторите попытку.');
      }
    } finally {
      this.apiKey = '';
      this.isLoggingIn.set(false);
    }
  }
}
