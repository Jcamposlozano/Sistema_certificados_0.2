import { ParamMap, Params } from '@angular/router';
import { CatalogState, Facet, facetLabels, Publication } from './publication.model';

export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function httpUrl(value: string | null): string | null {
  if (!value || /\s/.test(value)) return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function externalLink(paper: Publication): string | null {
  const direct = httpUrl(paper.pureUrl) ?? httpUrl(paper.articleUrl);
  if (direct) return direct;
  if (paper.doi && /^10\.\d{4,9}\/\S+$/i.test(paper.doi))
    return 'https://doi.org/' + encodeURI(paper.doi).replace(/#/g, '%23').replace(/\?/g, '%3F');
  return paper.pmid && /^[1-9]\d{0,9}$/.test(paper.pmid)
    ? 'https://pubmed.ncbi.nlm.nih.gov/' + paper.pmid + '/'
    : null;
}

export function readState(params: ParamMap): CatalogState {
  const filters: CatalogState['filters'] = {};
  for (const facet of Object.keys(facetLabels) as Facet[]) {
    const values = params.getAll(facet).filter(Boolean);
    if (values.length) filters[facet] = [...new Set(values)];
  }
  const q = params.get('q')?.trim() ?? '';
  const sort = params.get('sort') ?? (q ? 'relevance' : 'newest');
  return {
    q,
    filters,
    sort: ['newest', 'oldest', 'az', 'za', 'relevance'].includes(sort) ? sort : 'newest',
    page: Math.max(1, Number.parseInt(params.get('page') ?? '', 10) || 1),
    size: [10, 20, 50].includes(Number(params.get('size'))) ? Number(params.get('size')) : 10,
  };
}

export function queryParams(state: CatalogState): Params {
  return {
    ...(state.q ? { q: state.q } : {}),
    ...state.filters,
    sort: state.sort,
    page: state.page,
    size: state.size,
  };
}

function relevance(paper: Publication, query: string): number {
  const terms = normalize(query).split(' ').filter(Boolean);
  const fields: [string, number][] = [
    [paper.title, 8],
    [paper.authors.join(' '), 5],
    [paper.journal ?? '', 3],
    [paper.doi ?? '', 3],
    [paper.pmid ?? '', 3],
    [paper.project ?? '', 2],
    [paper.researchLine ?? '', 2],
  ];
  let score = 0;
  for (const term of terms) {
    const match = fields.reduce(
      (sum, [value, weight]) => sum + (normalize(value).includes(term) ? weight : 0),
      0,
    );
    if (!match) return 0;
    score += match;
  }
  return score;
}

export function selectPublications(papers: Publication[], state: CatalogState): Publication[] {
  const scores = new Map(papers.map((p) => [p.id, relevance(p, state.q)]));
  const selected = papers.filter(
    (p) =>
      (!state.q || (scores.get(p.id) ?? 0) > 0) &&
      (Object.entries(state.filters) as [Facet, string[]][]).every(([field, values]) => {
        const current = field === 'authors' ? p.authors : [p[field] ?? ''];
        return values.some((value) => current.includes(value));
      }),
  );
  return selected.sort((a, b) => {
    if (state.sort === 'az' || state.sort === 'za')
      return (
        (state.sort === 'az' ? 1 : -1) * a.title.localeCompare(b.title, 'es') ||
        a.id.localeCompare(b.id)
      );
    if (state.sort === 'relevance' && state.q) {
      const difference = (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0);
      if (difference) return difference;
    }
    // Undated records always follow dated ones, including oldest-first.
    const stamp = (p: Publication) =>
      p.publicationDate ?? (p.year !== null ? String(p.year) + '-01-01' : null);
    const left = stamp(a),
      right = stamp(b);
    if (!left || !right) return left ? -1 : right ? 1 : a.id.localeCompare(b.id);
    return (
      (state.sort === 'oldest' ? 1 : -1) * left.localeCompare(right) ||
      a.title.localeCompare(b.title, 'es')
    );
  });
}

export function facetOptions(papers: Publication[], field: Facet) {
  const counts = new Map<string, number>();
  for (const paper of papers) {
    const values = field === 'authors' ? paper.authors : [paper[field]];
    for (const value of new Set(values)) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => a.value.localeCompare(b.value, 'es'));
}

export function statistics(papers: Publication[]) {
  const years = papers.flatMap((p) => (p.year !== null ? [p.year] : []));
  return {
    total: papers.length,
    q1: papers.filter((p) => p.quartile === 'Q1').length,
    lines: new Set(papers.map((p) => p.researchLine).filter(Boolean)).size,
    journals: new Set(papers.map((p) => normalize(p.journal ?? '')).filter(Boolean)).size,
    period: years.length ? Math.min(...years) + '–' + Math.max(...years) : null,
  };
}

export function timeline(papers: Publication[]) {
  const counts = new Map<number, number>();
  for (const paper of papers)
    if (paper.year !== null) counts.set(paper.year, (counts.get(paper.year) ?? 0) + 1);
  const max = Math.max(1, ...counts.values());
  return [...counts]
    .sort(([a], [b]) => a - b)
    .map(([year, count]) => ({ year, count, width: (count / max) * 100 }));
}
