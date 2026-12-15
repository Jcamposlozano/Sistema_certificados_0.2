import { afterNextRender, Component, computed, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Meta } from '@angular/platform-browser';
import { PublicationService } from './publication.service';
import { PublicationEntry } from './publication-entry';
import { facetOptions, selectPublications, statistics, timeline } from './publication.utils';

@Component({
  selector: 'app-research-home',
  imports: [RouterLink, ReactiveFormsModule, PublicationEntry],
  templateUrl: './research-home.html',
  styleUrl: './research-home.scss',
})
export class ResearchHome {
  readonly data = inject(PublicationService);
  private readonly router = inject(Router);
  readonly search = new FormControl('', { nonNullable: true });
  readonly stats = computed(() => statistics(this.data.papers()));
  readonly lines = computed(() => facetOptions(this.data.papers(), 'researchLine'));
  readonly recent = computed(() =>
    selectPublications(this.data.papers(), {
      q: '',
      filters: {},
      sort: 'newest',
      page: 1,
      size: 10,
    }).slice(0, 6),
  );
  readonly years = computed(() => timeline(this.data.papers()));
  readonly undated = computed(() => this.data.papers().filter((p) => p.year === null).length);

  constructor() {
    const meta = inject(Meta);
    meta.updateTag({
      name: 'description',
      content:
        'Explora la producción científica UCTS por autores, revistas, proyectos y líneas de investigación.',
    });
    meta.updateTag({ property: 'og:title', content: 'Producción científica UCTS' });
    meta.updateTag({
      property: 'og:description',
      content: 'Conocimiento que transforma la salud.',
    });
    afterNextRender(() => void this.data.load());
  }

  find(event: Event) {
    event.preventDefault();
    void this.router.navigate(['/investigacion/publicaciones'], {
      queryParams: { q: this.search.value.trim() || null },
    });
  }
}
