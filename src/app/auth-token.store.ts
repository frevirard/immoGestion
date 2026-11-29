import { computed, Injectable, signal } from '@angular/core';
import { AuthSession } from './models';

@Injectable({ providedIn: 'root' })
export class AuthTokenStore {
  readonly accessToken = signal<string | null>(null);
  readonly expiresAtEpochMs = signal(0);
  readonly lastActivityAtEpochMs = signal(Date.now());
  readonly isAuthenticated = computed(() => Boolean(this.accessToken()));

  setSession(session: AuthSession): void {
    this.accessToken.set(session.accessToken);
    this.expiresAtEpochMs.set(Date.parse(session.expiresAt));
    this.markActivity();
  }

  markActivity(): void {
    this.lastActivityAtEpochMs.set(Date.now());
  }

  clear(): void {
    this.accessToken.set(null);
    this.expiresAtEpochMs.set(0);
  }
}
