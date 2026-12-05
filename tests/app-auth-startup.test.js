import { describe, expect, it, vi } from 'vitest';
import { of, throwError } from 'rxjs';
import '@angular/compiler';
import { AppComponent } from '../src/app/app.component.ts';

function makeComponent(postResponse = of({ authenticated: false })) {
  const component = Object.create(AppComponent.prototype);
  component.isPreparingLogin = { set: vi.fn() };
  component.startupError = { set: vi.fn() };
  component.isAuthenticated = { set: vi.fn() };
  component.selected_journal = { set: vi.fn() };
  component.http = { post: vi.fn(() => postResponse) };
  component.journalEntries = { endAuthenticatedSession: vi.fn() };
  return component;
}

describe('AppComponent authentication startup', () => {
  it('ends an existing session before requiring fresh login', async () => {
    const component = makeComponent();

    await component.ngOnInit();

    expect(component.http.post).toHaveBeenCalledWith('/api/auth/logout', {});
    expect(component.journalEntries.endAuthenticatedSession).toHaveBeenCalledOnce();
    expect(component.isAuthenticated.set).toHaveBeenCalledWith(false);
    expect(component.selected_journal.set).toHaveBeenCalledWith('');
    expect(component.isPreparingLogin.set).toHaveBeenLastCalledWith(false);
  });

  it('keeps the login gate available and reports an error when logout fails', async () => {
    const component = makeComponent(throwError(() => new Error('offline')));

    await component.ngOnInit();

    expect(component.isAuthenticated.set).toHaveBeenCalledWith(false);
    expect(component.startupError.set).toHaveBeenCalledWith(
      'Не удалось очистить предыдущую сессию. Проверьте доступность API и повторите попытку.'
    );
    expect(component.isPreparingLogin.set).toHaveBeenLastCalledWith(false);
  });
});