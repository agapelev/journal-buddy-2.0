import { Injectable, signal } from '@angular/core';

export type NotificationType = 'info' | 'success' | 'warning' | 'error';

export interface NotificationState {
    text: string;
    type: NotificationType;
}

@Injectable({ providedIn: 'root' })
export class NotificationService {
    // Сигнал для хранения текущего уведомления
    notification = signal<NotificationState | null>(null);
    private hideTimer: ReturnType<typeof setTimeout> | null = null;

    show(msg: string, type: NotificationType = 'info', durationMs = 4500) {
        if (this.hideTimer) {
            clearTimeout(this.hideTimer);
            this.hideTimer = null;
        }

        this.notification.set({ text: msg, type });

        // Автоматически скрываем через заданное время
        this.hideTimer = setTimeout(() => {
            this.notification.set(null);
            this.hideTimer = null;
        }, durationMs);
    }

    dismiss() {
        if (this.hideTimer) {
            clearTimeout(this.hideTimer);
            this.hideTimer = null;
        }
        this.notification.set(null);
    }
}
