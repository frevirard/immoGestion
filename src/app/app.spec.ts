import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { AuthSessionService } from './auth-session.service';
import { ImmoStore } from './immo-store';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear();

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideHttpClient(),
        provideRouter(routes),
        {
          provide: AuthSessionService,
          useValue: {
            restoreSession: () => Promise.resolve(null),
            login: () => Promise.reject(new Error('Non utilisé dans ce test.')),
            logout: () => Promise.resolve(),
          },
        },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the login screen', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    expect(fixture.componentInstance.store.isInitialized()).toBe(false);
    expect(fixture.nativeElement.querySelector('.app-bootstrap-screen')).toBeTruthy();

    await fixture.whenStable();
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    const loginInputs = Array.from(compiled.querySelectorAll<HTMLInputElement>('.auth-form input'));

    expect(compiled.textContent).toContain('Trouve, publie et échange autour de l’immobilier.');
    expect(compiled.querySelector('form')).toBeTruthy();
    expect(compiled.querySelector('button[type="submit"]')?.textContent).toContain('Se connecter');
    expect(loginInputs.map((input) => input.value)).toEqual(['', '']);
    expect(compiled.querySelector('.demo-box')).toBeNull();
    expect(compiled.querySelector('.app-bootstrap-screen')).toBeNull();
  });

  it('conserve le lien direct vers un écran de gestion pendant la connexion', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/gestion/gerants');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(router.url).toBe('/gestion/gerants');
    expect(router.routerState.snapshot.root.firstChild?.firstChild?.data['page']).toBe('managers');
    expect(fixture.nativeElement.querySelector('app-login')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-shell')).toBeNull();
  });

  it('ouvre le lien direct après connexion et met à jour l’URL depuis le menu', async () => {
    const user = signal<{ id: string; role: 'MANAGER'; name: string } | null>(null);
    TestBed.overrideProvider(ImmoStore, { useValue: {
      isInitialized: () => true,
      isLoading: () => false,
      apiError: () => '',
      currentUser: user,
      tenants: () => [],
      visibleProperties: () => [],
      visibleExpenses: () => [],
      publishedListings: () => [],
      myListings: () => [],
      myListingMessages: () => [],
      unreadListingMessagesCount: () => 0,
      refresh: async () => undefined,
      refreshTenants: async () => undefined,
    } });
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/gestion/locataires');
    user.set({ id: 'manager-test', role: 'MANAGER', name: 'Gérant de test' });
    await fixture.whenStable();
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement;
    expect(host.querySelector('app-tenants-page')).toBeTruthy();
    const expense = [...host.querySelectorAll<HTMLButtonElement>('.sidebar-nav button')]
      .find((button) => button.textContent?.includes('Dépenses'))!;
    expense.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(router.url).toBe('/gestion/depenses');
    expect(host.querySelector('app-expenses-page')).toBeTruthy();
    expect(host.querySelector('app-tenants-page')).toBeNull();

    expect(host.querySelector('.workspace-link')?.getAttribute('href')).toBe('/espace/accueil');
    const trySwitch = [...host.querySelectorAll<HTMLButtonElement>('dialog button')]
      .find((button) => button.textContent?.includes('Essayer la bascule'))!;
    trySwitch.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(router.url).toBe('/espace/accueil');
    expect(host.querySelector('app-user-portal')).toBeTruthy();
    expect(host.querySelector('.workspace-link')?.getAttribute('href')).toBe('/gestion/tableau-de-bord');
    expect(host.querySelector('#workspace-guide-title')?.textContent).toBe('Tu as changé d’espace');
    host.querySelector<HTMLButtonElement>('app-workspace-switcher dialog .primary-button')!.click();
    expect(localStorage.getItem('togo-habitat:workspace-guide:v1:manager-test')).toBe('1');

    await router.navigateByUrl('/gestion/locataires');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(host.querySelector('app-workspace-switcher dialog[open]')).toBeNull();
    expect(user()?.role).toBe('MANAGER');
  });
});
