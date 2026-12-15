import { afterNextRender, Component, computed, effect, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Meta } from '@angular/platform-browser';
import { CatalogState, Facet, facetLabels } from './publication.model';
import { PublicationService } from './publication.service';
import { PublicationEntry } from './publication-entry';
import { facetOptions, queryParams, readState, selectPublications } from './publication.utils';

@Component({
  selector: 'app-publication-catalog',
  imports: [ReactiveFormsModule, RouterLink, PublicationEntry],
  templateUrl: './publication-catalog.html',
  styleUrl: './publication-catalog.scss',
})
export class PublicationCatalog {
  readonly data = inject(PublicationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  readonly state = computed(() => readState(this.params()));
  readonly search = new FormControl(this.state().q, { nonNullable: true });
  readonly facets = (Object.entries(facetLabels) as [Facet, string][]).map(([key, label]) => ({
    key,
    label,
  }));
  readonly options = computed(() =>
    Object.fromEntries(this.facets.map((f) => [f.key, facetOptions(this.data.papers(), f.key)])),
  );
  readonly results = computed(() => selectPublications(this.data.papers(), this.state()));
  readonly pages = computed(() =>
    Math.max(1, Math.ceil(this.results().length / this.state().size)),
  );
  readonly page = computed(() => Math.min(this.state().page, this.pages()));
  readonly first = computed(() => (this.page() - 1) * this.state().size);
  readonly visible = computed(() =>
    this.results().slice(this.first(), this.first() + this.state().size),
  );
  readonly last = computed(() => this.first() + this.visible().length);
  readonly links = computed(() => queryParams({ ...this.state(), page: this.page() }));
  readonly active = computed(() =>
    this.facets.flatMap((f) =>
      (this.state().filters[f.key] ?? []).map((value) => ({ key: f.key, label: f.label, value })),
    ),
  );

  constructor() {
    effect(() => this.search.setValue(this.state().q));
    const meta = inject(Meta);
    meta.updateTag({ property: 'og:title', content: 'Publicaciones científicas · UCTS Zone' });
    meta.updateTag({
      property: 'og:description',
      content: 'Consulta la producción científica UCTS.',
    });
    meta.updateTag({
      name: 'description',
      content:
        'Busca y filtra publicaciones UCTS por año, autor, revista, proyecto y línea de investigación.',
    });
    afterNextRender(() => void this.data.load());
  }

  find(event: Event) {
    event.preventDefault();
    this.update({
      q: this.search.value.trim(),
      page: 1,
      sort: this.search.value.trim() ? 'relevance' : 'newest',
    });
  }
  update(changes: Partial<CatalogState>) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: queryParams({ ...this.state(), ...changes }),
    });
  }
  filter(field: Facet, event: Event) {
    const values = Array.from(
      (event.target as HTMLSelectElement).selectedOptions,
      (option) => option.value,
    );
    const filters = { ...this.state().filters, [field]: values };
    if (!values.length) delete filters[field];
    this.update({ filters, page: 1 });
  }
  remove(field: Facet, value: string) {
    const filters = {
      ...this.state().filters,
      [field]: (this.state().filters[field] ?? []).filter((v) => v !== value),
    };
    if (!filters[field]?.length) delete filters[field];
    this.update({ filters, page: 1 });
  }
  clearSearch() {
    this.update({ q: '', page: 1, sort: 'newest' });
  }
  clear() {
    this.search.setValue('');
    this.update({ q: '', filters: {}, sort: 'newest', page: 1 });
  }
  sort(event: Event) {
    this.update({ sort: (event.target as HTMLSelectElement).value, page: 1 });
  }
  resize(event: Event) {
    this.update({ size: Number((event.target as HTMLSelectElement).value), page: 1 });
  }
}
