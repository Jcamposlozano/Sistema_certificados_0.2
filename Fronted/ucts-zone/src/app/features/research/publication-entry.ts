import { Component, computed, input } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { Publication } from './publication.model';
import { externalLink } from './publication.utils';

@Component({
  selector: 'app-publication-entry',
  imports: [RouterLink],
  styleUrl: './publication-entry.scss',
  template: `
    <article class="publication">
      <div class="publication-meta">
        @if (paper().yearLabel; as year) {
          <span>{{ year }}</span>
        }
        @if (paper().quartile; as quartile) {
          <span class="quartile">{{ quartile }}</span>
        }
        @if (paper().publicationType; as type) {
          <span>{{ type }}</span>
        }
      </div>
      <h3>
        <a [routerLink]="['/investigacion/publicaciones', paper().id]" [queryParams]="params()">{{
          paper().title || 'Publicación sin título registrado'
        }}</a>
      </h3>
      @if (paper().authors.length) {
        <p class="authors">{{ paper().authors.join('; ') }}</p>
      }
      @if (paper().journal; as journal) {
        <p class="journal">{{ journal }}</p>
      }
      @if (paper().researchLine; as line) {
        <p class="line-name">{{ line }}</p>
      }
      @if (paper().doi; as doi) {
        <p class="doi">DOI {{ doi }}</p>
      }
      <div class="entry-actions">
        <a
          class="text-link"
          [routerLink]="['/investigacion/publicaciones', paper().id]"
          [queryParams]="params()"
          >Ficha bibliográfica</a
        >
        @if (link(); as url) {
          <a class="text-link" [href]="url" target="_blank" rel="noopener noreferrer"
            >Publicación original <span class="sr-only">(abre una nueva pestaña)</span> ↗</a
          >
        }
      </div>
    </article>
  `,
})
export class PublicationEntry {
  readonly paper = input.required<Publication>();
  readonly params = input<Params>({});
  readonly link = computed(() => externalLink(this.paper()));
}
