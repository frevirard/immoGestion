import { Routes } from '@angular/router';
import { ShellComponent } from './components/shell/shell.component';
import { UserPortalComponent } from './components/user-portal/user-portal.component';
import { AppPage, managementAdminPages, managementPaths, portalPaths } from './navigation-paths';

export const routes: Routes = [
  { path: '', pathMatch: 'full', children: [] },
  { path: 'connexion', children: [] },
  {
    path: 'gestion',
    component: ShellComponent,
    data: { area: 'management' },
    children: [
      { path: '', pathMatch: 'full', redirectTo: managementPaths.dashboard },
      ...Object.entries(managementPaths).map(([page, path]) => ({
        path,
        data: { page, adminOnly: managementAdminPages.includes(page as AppPage) },
        children: [],
      })),
    ],
  },
  {
    path: 'espace',
    component: UserPortalComponent,
    data: { area: 'portal' },
    children: [
      { path: '', pathMatch: 'full', redirectTo: portalPaths.home },
      ...Object.entries(portalPaths).map(([page, path]) => ({ path, data: { page }, children: [] })),
    ],
  },
  { path: '**', redirectTo: '' },
];
