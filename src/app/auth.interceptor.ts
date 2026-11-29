import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { API_BASE_URL } from './api.config';
import { AuthSessionService } from './auth-session.service';
import { AuthTokenStore } from './auth-token.store';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const tokens = inject(AuthTokenStore);
  const sessions = inject(AuthSessionService);
  const token = tokens.accessToken();
  const isApiRequest = request.url.startsWith(API_BASE_URL);
  const isAuthRequest = request.url.startsWith(`${API_BASE_URL}/auth/`);

  if (!isApiRequest || isAuthRequest || !token) {
    return next(request);
  }

  tokens.markActivity();
  const authenticatedRequest = request.clone({
    setHeaders: { Authorization: `Bearer ${token}` },
  });

  return next(authenticatedRequest).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401) {
        return throwError(() => error);
      }

      return from(sessions.refreshSession()).pipe(
        switchMap((session) => {
          if (!session) {
            return throwError(() => error);
          }
          return next(
            request.clone({
              setHeaders: { Authorization: `Bearer ${session.accessToken}` },
            }),
          );
        }),
      );
    }),
  );
};
