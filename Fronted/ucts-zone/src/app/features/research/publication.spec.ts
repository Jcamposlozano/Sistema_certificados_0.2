import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { convertToParamMap, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Publication } from './publication.model';
import { PublicationService } from './publication.service';
import {
  externalLink,
  facetOptions,
  httpUrl,
  queryParams,
  readState,
  selectPublications,
  statistics,
  timeline,
} from './publication.utils';
import { researchRoutes } from './research.routes';
import { routes } from '../../app.routes';
import { environment } from '../../../environments/environment';
import { environment as productionEnvironment } from '../../../environments/environment.production';

function paper(id: string, changes: Partial<Publication> = {}): Publication {
  return {
    id,
    title: 'Salud pública',
    year: 2024,
    yearLabel: '2024',
    publicationDate: null,
    researchLine: 'Cuidado crítico',
    project: 'Proyecto Uno',
    authors: ['Autora Álvarez'],
    journal: 'Revista científica',
    quartile: 'Q1',
    publicationType: null,
    doi: null,
    pmid: null,
    issn: null,
    articleUrl: null,
    pureUrl: null,
    originalValues: {},
    ...changes,
  };
}
const papers = [
  paper('one'),
  paper('two', {
    title: 'Respiratory outcomes',
    year: 2023,
    yearLabel: '2023',
    researchLine: 'Infecciones',
    quartile: 'Q2',
    authors: ['Autor Dos'],
  }),
  paper('three', { title: 'Estudio', year: null, yearLabel: '2024-2025' }),
];

describe('Publication search and data rules', () => {
  it('searches titles, authors and metadata independent of accent, case and spaces', () => {
    const state = readState(convertToParamMap({ q: '  SALUD  publica ' }));
    expect(selectPublications(papers, state).map((p) => p.id)).toEqual(['one']);
    expect(selectPublications(papers, { ...state, q: 'alvarez' }).length).toBe(2);
    expect(selectPublications(papers, { ...state, q: 'revista cientifica' }).length).toBe(3);
    expect(selectPublications(papers, { ...state, q: 'absent' })).toEqual([]);
  });

  it('combines filters, handles incomplete years, ordering and statistics', () => {
    const state = readState(
      convertToParamMap({ researchLine: 'Cuidado crítico', quartile: 'Q1', yearLabel: '2024' }),
    );
    expect(selectPublications(papers, state).map((p) => p.id)).toEqual(['one']);
    expect(
      selectPublications(papers, { ...state, filters: {}, sort: 'oldest' }).map((p) => p.id),
    ).toEqual(['two', 'one', 'three']);
    expect(selectPublications(papers, { ...state, filters: {}, sort: 'za' })[0].id).toBe('one');
    expect(statistics(papers)).toEqual({
      total: 3,
      q1: 2,
      lines: 2,
      journals: 1,
      period: '2023–2024',
    });
    expect(timeline(papers).map((p) => [p.year, p.count])).toEqual([
      [2023, 1],
      [2024, 1],
    ]);
    expect(
      facetOptions(papers, 'authors').find((option) => option.value === 'Autora Álvarez')?.count,
    ).toBe(2);
  });

  it('roundtrips URL filters, rejects invalid pagination and prioritizes valid external links', () => {
    const state = readState(
      convertToParamMap({ q: 'COVID', authors: ['Uno', 'Dos'], size: '50', page: '2', sort: 'az' }),
    );
    expect(readState(convertToParamMap(queryParams(state)))).toEqual(state);
    expect(readState(convertToParamMap({ page: '-2', size: '100000' })).size).toBe(10);
    const base = paper('one', {
      pureUrl: 'https://pure.example.org/p',
      articleUrl: 'https://article.example.org',
      doi: '10.1234/test',
      pmid: '1234',
    });
    expect(externalLink(base)).toBe('https://pure.example.org/p');
    expect(externalLink({ ...base, pureUrl: 'javascript:alert(1)' })).toBe(
      'https://article.example.org/',
    );
    expect(externalLink({ ...base, pureUrl: null, articleUrl: null })).toBe(
      'https://doi.org/10.1234/test',
    );
    expect(externalLink({ ...base, pureUrl: null, articleUrl: null, doi: null })).toBe(
      'https://pubmed.ncbi.nlm.nih.gov/1234/',
    );
    expect(externalLink(paper('empty'))).toBeNull();
    expect(httpUrl('file:///tmp/file')).toBeNull();
    expect(httpUrl('https://user:secret@example.org')).toBeNull();
  });
});

describe('Public catalog loading', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
      ],
    }),
  );
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('loads the configured endpoint once without browser or hydration caching', async () => {
    const service = TestBed.inject(PublicationService);
    const pending = service.load();
    expect(service.load()).toBe(pending);
    const req = TestBed.inject(HttpTestingController).expectOne(environment.researchCatalogUrl);
    expect(req.request.withCredentials).toBe(false);
    expect(req.request.method).toBe('GET');
    expect(req.request.cache).toBe('no-store');
    expect(req.request.credentials).toBe('omit');
    expect(req.request.transferCache).toBe(false);
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(productionEnvironment.researchCatalogUrl).toBe('/data/papers.json');
    req.flush(papers);
    await pending;
    await service.load();
    expect(service.status()).toBe('ready');
    expect(service.papers().length).toBe(3);
  });

  it('reuses data during queries/details and gets updated data when revisiting the module', async () => {
    const router = TestBed.inject(Router);
    const service = TestBed.inject(PublicationService);
    const http = TestBed.inject(HttpTestingController);
    await router.navigateByUrl('/investigacion');
    const initial = service.load();
    expect(service.status()).toBe('loading');
    http.expectOne(environment.researchCatalogUrl).flush(papers);
    await initial;
    for (const url of [
      '/investigacion/publicaciones?q=salud&quartile=Q1&page=2',
      '/investigacion/publicaciones/one',
      '/investigacion/publicaciones?q=salud',
    ]) {
      await router.navigateByUrl(url);
      await service.load();
      http.expectNone(environment.researchCatalogUrl);
    }
    await router.navigateByUrl('/');
    await router.navigateByUrl('/investigacion');
    const refresh = service.load();
    expect(service.load()).toBe(refresh);
    http.expectOne(environment.researchCatalogUrl).flush([paper('updated')]);
    await refresh;
    expect(service.papers().map((row) => row.id)).toEqual(['updated']);
  });

  it('does not retain an HTTP response across full app reloads', async () => {
    const http = TestBed.inject(HttpTestingController);
    for (let visit = 0; visit < 2; visit++) {
      const scope = TestBed.runInInjectionContext(() => new PublicationService());
      const pending = scope.load();
      http.expectOne(environment.researchCatalogUrl).flush([paper('version-' + visit)]);
      await pending;
      expect(scope.papers()[0].id).toBe('version-' + visit);
    }
  });

  it.each([
    ['object instead of array', { publications: papers }],
    ['HTML instead of JSON', '<html>Not found</html>'],
    ['missing fields', [{ id: 'missing' }]],
    ['empty ID', [paper(' ')]],
    ['duplicate IDs', [paper('same'), paper('same')]],
    ['invalid authors', [{ ...paper('bad'), authors: 'Not an array' }]],
    ['invalid year', [{ ...paper('bad'), year: '2024' }]],
    ['invalid original values', [{ ...paper('bad'), originalValues: [] }]],
  ])('rejects %s and permits retry with a valid empty catalog', async (_, payload) => {
    const service = TestBed.inject(PublicationService);
    const http = TestBed.inject(HttpTestingController);
    const pending = service.load();
    http.expectOne(environment.researchCatalogUrl).flush(payload);
    await pending;
    expect(service.status()).toBe('error');
    expect(service.papers()).toEqual([]);
    const retry = service.load();
    http.expectOne(environment.researchCatalogUrl).flush([]);
    await retry;
    expect(service.status()).toBe('ready');
    expect(service.papers()).toEqual([]);
  });

  it('offers retry after an HTTP error without crashing other routes', async () => {
    const service = TestBed.inject(PublicationService);
    const pending = service.load();
    TestBed.inject(HttpTestingController)
      .expectOne('/data/papers.json')
      .flush('', { status: 503, statusText: 'Unavailable' });
    await pending;
    expect(service.status()).toBe('error');
    const retry = service.load();
    TestBed.inject(HttpTestingController).expectOne('/data/papers.json').flush([]);
    await retry;
    expect(service.status()).toBe('ready');
    expect(service.papers()).toEqual([]);
  });
});

describe('Research navigation', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'investigacion', children: researchRoutes }]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    const service = TestBed.inject(PublicationService);
    service.papers.set(
      Array.from({ length: 23 }, (_, n) => paper('p' + n, { title: 'Publicación ' + n })),
    );
    service.status.set('ready');
  });

  it('paginates, navigates directly to a detail and retains the result query', async () => {
    const harness = await RouterTestingHarness.create(
      '/investigacion/publicaciones?q=publicacion&page=2',
    );
    expect(harness.routeNativeElement?.querySelectorAll('app-publication-entry').length).toBe(10);
    const link = harness.routeNativeElement?.querySelector<HTMLAnchorElement>('.publication h3 a');
    expect(link?.getAttribute('href')).toContain('page=2');
    await harness.navigateByUrl(link!.getAttribute('href')!);
    expect(harness.routeNativeElement?.textContent).toContain('Ficha');
    expect(
      harness.routeNativeElement
        ?.querySelector<HTMLAnchorElement>('.bibliographic>a')
        ?.getAttribute('href'),
    ).toContain('page=2');
    await harness.navigateByUrl('/investigacion/publicaciones/absent');
    expect(harness.routeNativeElement?.textContent).toContain('Publicación no encontrada');
    await harness.navigateByUrl('/investigacion/publicaciones?page=100&size=50');
    expect(harness.routeNativeElement?.textContent).toContain('Página 1 de 1');
    expect(routes.some((r) => r.path === 'certificados')).toBe(true);
  });

  it('submits the hero search and synchronizes the catalog field with browser navigation', async () => {
    const harness = await RouterTestingHarness.create('/investigacion');
    const input =
      harness.routeNativeElement!.querySelector<HTMLInputElement>('input[type=search]')!;
    input.value = 'publicacion';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    harness
      .routeNativeElement!.querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toContain('/investigacion/publicaciones?q=publicacion');
    await harness.navigateByUrl('/investigacion/publicaciones?q=otra');
    harness.detectChanges();
    expect(
      harness.routeNativeElement!.querySelector<HTMLInputElement>('#catalog-query')!.value,
    ).toBe('otra');
  });

  it('uses query parameters as the source of truth for filters and navigation', async () => {
    const harness = await RouterTestingHarness.create('/investigacion/publicaciones?quartile=Q1');
    expect(harness.routeNativeElement?.querySelectorAll('.active-filters button').length).toBe(1);
    const clear = harness.routeNativeElement?.querySelector<HTMLButtonElement>('.clear');
    clear?.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).not.toContain('quartile=');
    await harness.navigateByUrl('/investigacion/publicaciones?quartile=Q4');
    expect(harness.routeNativeElement?.textContent).toContain('No encontramos publicaciones');
  });
});
