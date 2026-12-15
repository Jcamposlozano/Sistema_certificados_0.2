import { Routes } from '@angular/router';

export const researchRoutes: Routes = [
  {
    path: '',
    title: 'Producción científica · UCTS Zone',
    loadComponent: () => import('./research-home').then((m) => m.ResearchHome),
  },
  {
    path: 'publicaciones',
    title: 'Publicaciones científicas · UCTS Zone',
    loadComponent: () => import('./publication-catalog').then((m) => m.PublicationCatalog),
  },
  {
    path: 'publicaciones/:id',
    title: 'Ficha bibliográfica · UCTS Zone',
    loadComponent: () => import('./publication-detail').then((m) => m.PublicationDetail),
  },
];
