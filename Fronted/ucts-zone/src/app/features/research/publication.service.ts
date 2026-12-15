import { HttpClient } from '@angular/common/http';
import { inject, Service, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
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
    typeof row['title'] === 'string' &&
    (row['year'] === null || (typeof row['year'] === 'number' && Number.isInteger(row['year']))) &&
    Array.isArray(row['authors']) &&
    row['authors'].every((author) => typeof author === 'string') &&
    textFields.every((field) => row[field] === null || typeof row[field] === 'string') &&
    row['originalValues'] !== null &&
    typeof row['originalValues'] === 'object' &&
    Object.values(row['originalValues']).every((value) => typeof value === 'string')
  );
}

@Service()
export class PublicationService {
  private readonly http = inject(HttpClient);
  readonly papers = signal<Publication[]>([]);
  readonly status = signal<'idle' | 'loading' | 'ready' | 'error'>('idle');
  private pending: Promise<void> | null = null;

  load(): Promise<void> {
    if (this.status() === 'ready') return Promise.resolve();
    if (this.pending) return this.pending;
    this.status.set('loading');
    this.pending = firstValueFrom(this.http.get<unknown>('/data/papers.json'))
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
        this.status.set('error');
      })
      .finally(() => {
        this.pending = null;
      });
    return this.pending;
  }
}
