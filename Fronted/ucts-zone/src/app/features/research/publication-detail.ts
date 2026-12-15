import {
  afterNextRender,
  Component,
  computed,
  effect,
  inject,
  signal,
  DestroyRef,
  DOCUMENT,
} from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { Meta, Title } from '@angular/platform-browser';
import { PublicationService } from './publication.service';
import { externalLink, queryParams, readState } from './publication.utils';

@Component({
  selector: 'app-publication-detail',
  imports: [RouterLink],
  templateUrl: './publication-detail.html',
  styleUrl: './publication-detail.scss',
})
export class PublicationDetail {
  readonly data = inject(PublicationService);
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  readonly back = queryParams(readState(this.route.snapshot.queryParamMap));
  readonly paper = computed(() => this.data.papers().find((p) => p.id === this.params().get('id')));
  readonly link = computed(() => {
    const paper = this.paper();
    return paper ? externalLink(paper) : null;
  });
  readonly message = signal('');

  constructor() {
    const meta = inject(Meta),
      title = inject(Title);
    const bibliographic = [
      'citation_title',
      'citation_author',
      'citation_publication_date',
      'citation_journal_title',
      'citation_doi',
      'citation_pmid',
      'citation_issn',
    ];
    const clear = () => bibliographic.forEach((name) => meta.removeTag('name="' + name + '"'));
    effect(() => {
      const paper = this.paper();
      clear();
      const heading = paper?.title || 'Ficha bibliográfica';
      title.setTitle(heading + ' · UCTS Zone');
      meta.updateTag({
        name: 'description',
        content: paper
          ? [paper.title, paper.journal, paper.yearLabel].filter(Boolean).join(' · ')
          : 'Consulta los datos bibliográficos de la producción científica UCTS.',
      });
      meta.updateTag({ property: 'og:title', content: heading });
      meta.updateTag({
        property: 'og:description',
        content: paper?.journal || 'Producción científica UCTS',
      });
      meta.updateTag({ property: 'og:url', content: this.document.location.href.split('?')[0] });
      if (paper) {
        const fields = {
          citation_title: paper.title,
          citation_publication_date: paper.publicationDate,
          citation_journal_title: paper.journal,
          citation_doi: paper.doi,
          citation_pmid: paper.pmid,
          citation_issn: paper.issn,
        };
        for (const [name, content] of Object.entries(fields))
          if (content) meta.addTag({ name, content });
        paper.authors.forEach((content) => meta.addTag({ name: 'citation_author', content }, true));
      }
    });
    inject(DestroyRef).onDestroy(() => {
      clear();
      meta.removeTag('property="og:url"');
    });
    afterNextRender(() => void this.data.load());
  }

  async copy(value: string, label: string) {
    try {
      const clipboard = this.document.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error('Clipboard unavailable');
      await clipboard.writeText(value);
      this.message.set(label + ' copiado.');
    } catch {
      this.message.set(
        'No se pudo copiar. Puedes seleccionar y copiar el texto desde esta página.',
      );
    }
  }

  share() {
    return this.copy(this.document.location.href, 'Enlace');
  }
}
