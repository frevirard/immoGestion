import { DOCUMENT } from '@angular/common';
import { HttpBackend, HttpClient } from '@angular/common/http';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { API_BASE_URL } from './api.config';
import { AuthTokenStore } from './auth-token.store';
import { AuthSession } from './models';

const REQUEST_TIMEOUT_MS = 15_000;
const ACTIVE_WINDOW_MS = 5 * 60_000;
const REFRESH_THRESHOLD_MS = 15 * 60_000;
const MONITOR_INTERVAL_MS = 60_000;

@Injectable({ providedIn: 'root' })
export class AuthSessionService {
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly tokens = inject(AuthTokenStore);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private refreshPromise: Promise<AuthSession | null> | null = null;

  constructor() {
    this.startActivityMonitoring();
  }

  async login(email: string, password: string): Promise<AuthSession> {
    const session = await firstValueFrom(
      this.http
        .post<AuthSession>(
          `${API_BASE_URL}/auth/login`,
          { email, password },
          { withCredentials: true },
        )
        .pipe(timeout(REQUEST_TIMEOUT_MS)),
    );
    this.tokens.setSession(session);
    return session;
  }

  async requestPasswordReset(email: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${API_BASE_URL}/auth/password-reset/request`, { email })
        .pipe(timeout(REQUEST_TIMEOUT_MS)),
    );
  }

  async completePasswordReset(token: string, password: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(`${API_BASE_URL}/auth/password-reset/complete`, { token, password })
        .pipe(timeout(REQUEST_TIMEOUT_MS)),
    );
  }

  async restoreSession(): Promise<AuthSession | null> {
    return this.refreshSession();
  }

  refreshSession(): Promise<AuthSession | null> {
    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = this.requestRefresh().finally(() => {
      this.refreshPromise = null;
    });
    return this.refreshPromise;
  }

  async logout(): Promise<void> {
    this.tokens.clear();
    try {
      await firstValueFrom(
        this.http
          .post<void>(`${API_BASE_URL}/auth/logout`, {}, { withCredentials: true })
          .pipe(timeout(REQUEST_TIMEOUT_MS)),
      );
    } catch {
      // La session locale est déjà supprimée ; une indisponibilité réseau ne doit pas bloquer la sortie.
    }
  }

  private async requestRefresh(): Promise<AuthSession | null> {
    try {
      const session = await firstValueFrom(
        this.http
          .post<AuthSession>(`${API_BASE_URL}/auth/refresh`, {}, { withCredentials: true })
          .pipe(timeout(REQUEST_TIMEOUT_MS)),
      );
      this.tokens.setSession(session);
      return session;
    } catch {
      this.tokens.clear();
      return null;
    }
  }

  private startActivityMonitoring(): void {
    const activityEvents = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    const markActivity = () => this.tokens.markActivity();

    activityEvents.forEach((eventName) =>
      this.document.addEventListener(eventName, markActivity, { passive: true }),
    );

    const visibilityListener = () => {
      if (this.document.visibilityState === 'visible') {
        markActivity();
        void this.renewIfNeeded();
      }
    };
    this.document.addEventListener('visibilitychange', visibilityListener);

    const intervalId = setInterval(() => void this.renewIfNeeded(), MONITOR_INTERVAL_MS);
    this.destroyRef.onDestroy(() => {
      activityEvents.forEach((eventName) =>
        this.document.removeEventListener(eventName, markActivity),
      );
      this.document.removeEventListener('visibilitychange', visibilityListener);
      clearInterval(intervalId);
    });
  }

  private async renewIfNeeded(): Promise<void> {
    if (!this.tokens.accessToken()) {
      return;
    }

    const now = Date.now();
    const expiresAt = this.tokens.expiresAtEpochMs();
    if (!Number.isFinite(expiresAt) || now >= expiresAt) {
      this.tokens.clear();
      return;
    }

    const recentlyActive = now - this.tokens.lastActivityAtEpochMs() <= ACTIVE_WINDOW_MS;
    if (recentlyActive && expiresAt - now <= REFRESH_THRESHOLD_MS) {
      await this.refreshSession();
    }
  }
}
