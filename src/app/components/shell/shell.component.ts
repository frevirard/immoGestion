import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { ImmoStore } from '../../immo-store';
import { DashboardComponent } from '../dashboard/dashboard.component';
import { CollectionsPageComponent } from '../collections-page/collections-page.component';
import { ExpensesPageComponent } from '../expenses-page/expenses-page.component';
import { EstatesPageComponent } from '../estates-page/estates-page.component';
import { ListingsAdminPageComponent } from '../listings-admin-page/listings-admin-page.component';
import { ManagersPageComponent } from '../managers-page/managers-page.component';
import { PropertyFormComponent } from '../property-form/property-form.component';
import { PropertiesPageComponent } from '../properties-page/properties-page.component';
import { TenantsPageComponent } from '../tenants-page/tenants-page.component';
import { LucideIconComponent, type LucideIconName } from '../lucide-icon.component';

import { AppPage, managementPaths } from '../../navigation-paths';
import { WorkspaceSwitcherComponent } from '../workspace-switcher.component';

@Component({
  selector: 'app-shell',
  imports: [
    DashboardComponent,
    CollectionsPageComponent,
    ExpensesPageComponent,
    EstatesPageComponent,
    ListingsAdminPageComponent,
    ManagersPageComponent,
    PropertyFormComponent,
    PropertiesPageComponent,
    TenantsPageComponent,
    LucideIconComponent,
    WorkspaceSwitcherComponent,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent {
  readonly store = inject(ImmoStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly activePage = signal<AppPage>(this.pageFromRoute());
  readonly selectedMonth = signal(new Date().toISOString().slice(0, 7));
  readonly notice = signal('');
  readonly isMenuOpen = signal(false);

  readonly navItems = computed(() => {
    const common = [
      { id: 'dashboard' as const, label: 'Tableau de bord', helper: 'Vue globale' },
      ...(this.isAdmin() ? [{ id: 'estates' as const, label: 'Bien', helper: 'Dossiers immobiliers' }] : []),
      { id: 'properties' as const, label: 'Lots', helper: 'Consulter le parc' },
      { id: 'collections' as const, label: 'Encaissements', helper: 'Collecter les loyers' },
      { id: 'expenses' as const, label: 'Dépenses', helper: 'Suivre les charges' },
      { id: 'tenants' as const, label: 'Locataires', helper: 'CRUD locataires' },
    ];

    if (!this.isAdmin()) {
      return common;
    }

    return [
      ...common,
      { id: 'add-property' as const, label: 'Ajouter un lot', helper: 'Création' },
      { id: 'managers' as const, label: 'Gérants', helper: 'Comptes agents' },
      { id: 'listings' as const, label: 'Annonces', helper: 'Boost & visibilité' },
    ];
  });

  constructor() {
    this.router.events.pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed()).subscribe(() => {
      const page = this.pageFromRoute();
      if (page === this.activePage()) return;
      this.activePage.set(page);
      this.notice.set('');
      this.closeMenu();
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.workspace')?.scrollTo?.({ top: 0 }));
    });
  }

  setPage(page: AppPage): void {
    this.closeMenu();
    void this.router.navigate([managementPaths[page]], { relativeTo: this.route });
  }

  private pageFromRoute(): AppPage {
    return this.route.snapshot.firstChild?.data['page'] ?? 'dashboard';
  }

  toggleMenu(): void {
    this.isMenuOpen.update((isOpen) => !isOpen);
  }

  closeMenu(): void {
    this.isMenuOpen.set(false);
  }

  navIcon(page: AppPage): LucideIconName {
    const icons: Record<AppPage, LucideIconName> = {
      dashboard: 'layout-dashboard',
      estates: 'home',
      properties: 'building-2',
      collections: 'hand-coins',
      expenses: 'receipt-text',
      tenants: 'users',
      'add-property': 'plus-circle',
      managers: 'user-plus',
      listings: 'megaphone',
    };

    return icons[page];
  }

  setSelectedMonth(event: Event): void {
    const value = (event.target as HTMLInputElement).value;

    if (value) {
      this.selectedMonth.set(value);
    }
  }

  handleNotice(message: string): void {
    this.notice.set(message);
  }

  logout(): void {
    this.store.logout();
    void this.router.navigate(['/connexion'], { replaceUrl: true });
  }

  isAdmin(): boolean {
    return this.store.currentUser()?.role === 'ADMIN';
  }
}
