import { HttpClient } from '@angular/common/http';
import { inject, Service, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Publication } from './publication.model';

function isPublication(value: unknown): value is Publication {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  const textFields = [
    'yearLabel',
    'publicationDate',
    'researchLine',
    'project',
    'journal',
    'quartile',
    'publicationType',
    'doi',
    'pmid',
    'issn',
    'articleUrl',
    'pureUrl',
  ];
  return (
    typeof row['id'] === 'string' &&
    row['id'].trim().length > 0 &&
    row['id'] === row['id'].trim() &&
    typeof row['title'] === 'string' &&
    (row['year'] === null || (typeof row['year'] === 'number' && Number.isInteger(row['year']))) &&
    Array.isArray(row['authors']) &&
    row['authors'].every((author) => typeof author === 'string') &&
    textFields.every((field) => row[field] === null || typeof row[field] === 'string') &&
    row['originalValues'] !== null &&
    typeof row['originalValues'] === 'object' &&
    !Array.isArray(row['originalValues']) &&
    Object.values(row['originalValues']).every((value) => typeof value === 'string')
  );
}

@Service()
export class PublicationService {
  private readonly http = inject(HttpClient);
  readonly papers = signal<Publication[]>([]);
  readonly status = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  private pending: Promise<void> | null = null;
  private needsRefresh = false;

  constructor() {
    inject(Router)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event instanceof NavigationEnd) {
          const path = event.urlAfterRedirects.split(/[?#]/)[0];
          if (path !== '/investigacion' && !path.startsWith('/investigacion/')) {
            // Keep one catalog across searches/details, refresh on the next visit.
            this.needsRefresh = true;
          }
        }
      });
  }

  load(): Promise<void> {
    if (this.pending) return this.pending;
    if (this.status() === 'ready' && !this.needsRefresh) return Promise.resolve();
    this.needsRefresh = false;
    this.status.set('loading');
    this.pending = firstValueFrom(
      this.http.get<unknown>(environment.researchCatalogUrl, {
        cache: 'no-store',
        credentials: 'omit',
        transferCache: false,
      }),
    )
      .then((rows) => {
        if (
          !Array.isArray(rows) ||
          !rows.every(isPublication) ||
          new Set(rows.map((row) => row.id)).size !== rows.length
        ) {
          throw new Error('Invalid catalog');
        }
        this.papers.set(rows);
        this.status.set('ready');
      })
      .catch(() => {
        this.papers.set([]);
        this.status.set('error');
      })
      .finally(() => {
        this.pending = null;
      });
    return this.pending;
  }
}
