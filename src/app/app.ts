import { DOCUMENT } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { ImmoStore } from './immo-store';
import { LoginComponent } from './components/login/login.component';
import { managementPaths, portalPaths } from './navigation-paths';

@Component({
  selector: 'app-root',
  imports: [LoginComponent, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  host: { '(window:hashchange)': 'readResetToken()' },
})
export class App {
  readonly store = inject(ImmoStore);
  private readonly browser = inject(DOCUMENT).defaultView;
  private readonly router = inject(Router);
  private readonly activeRoute = toSignal(this.router.events.pipe(
    filter((event) => event instanceof NavigationEnd),
    map(() => this.router.routerState.snapshot.root.firstChild),
  ), { initialValue: this.router.routerState.snapshot.root.firstChild });
  readonly resetToken = signal('');
  readonly passwordResetCompleted = signal(false);
  readonly canShowWorkspace = computed(() => {
    const user = this.store.currentUser();
    const route = this.activeRoute();
    if (!user || !route) return false;
    if (route.data['area'] === 'portal') return true;
    return route.data['area'] === 'management' &&
      (user.role === 'ADMIN' || (user.role === 'MANAGER' && !route.firstChild?.data['adminOnly']));
  });

  constructor() {
    this.readResetToken();
    effect(() => {
      const route = this.activeRoute();
      if (!route || !this.store.isInitialized() || this.resetToken()) return;
      const user = this.store.currentUser();
      if (user && !this.canShowWorkspace()) {
        const path = user.role === 'USER' ? ['/espace', portalPaths.home] : ['/gestion', managementPaths.dashboard];
        void this.router.navigate(path, { replaceUrl: true });
      } else if (!user && route.routeConfig?.path === '') {
        void this.router.navigate(['/connexion'], { replaceUrl: true });
      }
    });
  }

  readResetToken(): void {
    this.resetToken.set(this.browser?.location.hash.match(/^#reset=([A-Za-z0-9_-]{43})$/)?.[1] ?? '');
  }

  closeReset(completed: boolean): void {
    if (this.browser) {
      const { pathname, search } = this.browser.location;
      this.browser.history.replaceState(this.browser.history.state, '', pathname + search);
    }
    if (completed && this.store.currentUser()) {
      this.store.logout();
    }
    this.passwordResetCompleted.set(completed);
    this.resetToken.set('');
  }
}
