export interface Publication {
  id: string;
  title: string;
  year: number | null;
  yearLabel: string | null;
  publicationDate: string | null;
  researchLine: string | null;
  project: string | null;
  authors: string[];
  journal: string | null;
  quartile: string | null;
  publicationType: string | null;
  doi: string | null;
  pmid: string | null;
  issn: string | null;
  articleUrl: string | null;
  pureUrl: string | null;
  originalValues: Record<string, string>;
}

export const facetLabels = {
  yearLabel: 'Año',
  researchLine: 'Línea de investigación',
  project: 'Proyecto',
  authors: 'Autor',
  journal: 'Revista',
  quartile: 'Cuartil',
  publicationType: 'Tipo de publicación',
} as const;
export type Facet = keyof typeof facetLabels;

export interface CatalogState {
  q: string;
  filters: Partial<Record<Facet, string[]>>;
  sort: string;
  page: number;
  size: number;
}
