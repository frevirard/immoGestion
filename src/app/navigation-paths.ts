export const managementPaths = {
  dashboard: 'tableau-de-bord',
  estates: 'biens',
  properties: 'lots',
  collections: 'encaissements',
  expenses: 'depenses',
  tenants: 'locataires',
  'add-property': 'ajouter-un-lot',
  managers: 'gerants',
  listings: 'annonces',
} as const;

export const portalPaths = {
  home: 'accueil',
  'my-listings': 'mes-annonces',
  messages: 'messagerie',
  account: 'mon-compte',
} as const;

export type AppPage = keyof typeof managementPaths;
export type UserPortalPage = keyof typeof portalPaths;

export const managementAdminPages: readonly AppPage[] = ['estates', 'add-property', 'managers', 'listings'];
