import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'inbox',
    pathMatch: 'full',
  },
  {
    path: 'inbox',
    loadComponent: () =>
      import('./pages/inbox/inbox.component').then((m) => m.InboxComponent),
  },
  {
    path: 'feedback/:id',
    loadComponent: () =>
      import('./pages/feedback-detail/feedback-detail.component').then(
        (m) => m.FeedbackDetailComponent
      ),
  },
  {
    path: 'themes',
    loadComponent: () =>
      import('./pages/themes/themes.component').then((m) => m.ThemesComponent),
  },
  {
    path: 'product-areas',
    loadComponent: () =>
      import('./pages/product-areas/product-areas.component').then(
        (m) => m.ProductAreasComponent
      ),
  },
];
