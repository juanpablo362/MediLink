import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, finalize, firstValueFrom, of, switchMap } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';

import { mensajeApi } from '@core/api/api-error';
import { MedicoApiService } from '@core/api/medico-api.service';
import { OrdenVista } from '@core/api/ordenes-vista.service';
import { Adjunto } from '@core/models';
import { ArchivoService } from '@core/util/archivo.service';
import { folio, nombreCompleto, tamanoLegible } from '@core/util/format';
import { PageHeader } from '@shared/ui/page-header';
import { PdfPreview } from '@shared/ui/pdf-preview';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, ButtonModule, MessageModule, PageHeader, PdfPreview],
  template: `
    <a
      routerLink="/medico"
      class="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-ink-700"
      ><i class="pi pi-arrow-left" aria-hidden="true"></i>Volver a mis pacientes</a
    >
    @if (cargando()) {
      <p class="surface-card p-10 text-center text-bone-600" role="status">Cargando estudio…</p>
    } @else if (error()) {
      <div class="surface-card grid justify-items-start gap-4 p-5" role="alert">
        <p-message severity="error">{{ error() }}</p-message>
        <p-button
          label="Reintentar"
          icon="pi pi-refresh"
          severity="secondary"
          (onClick)="recargar()"
        />
      </div>
    } @else if (estudio(); as e) {
      <ml-page-header
        eyebrow="Resultados del estudio"
        [title]="e.nombre"
        [subtitle]="nombre(orden()?.paciente) + ' · ' + fmtFolio(orden()!.folio)"
      />
      @if (orden()?.estado !== 'cerrada') {
        <p-message class="mt-6 block" severity="info"
          >Los resultados siguen en proceso. Podrás consultarlos cuando el laboratorio los marque
          como listos.</p-message
        >
      } @else {
        <div class="mt-6 grid min-w-0 gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
          <section class="surface-card min-w-0 p-4" aria-label="Archivos del estudio">
            <h2 class="font-semibold">Archivos disponibles</h2>
            <ul class="mt-3 grid gap-3" role="list">
              @for (a of e.adjuntos; track a.id) {
                <li class="rounded-lg border border-bone-200 p-3">
                  <button
                    type="button"
                    class="w-full break-all text-left text-sm font-semibold text-ink-800 hover:underline"
                    [attr.aria-pressed]="seleccionado()?.id === a.id"
                    (click)="elegir(a.id)"
                  >
                    {{ a.nombre }}
                  </button>
                  <p class="mt-1 text-xs text-bone-500">
                    {{ a.tipo === 'pdf' ? 'PDF' : 'DICOM' }} · {{ tamano(a.tamano) }} ·
                    {{ a.fecha | date: 'dd/MM/yyyy' }}
                  </p>
                  <p-button
                    class="mt-3 block"
                    label="Descargar"
                    icon="pi pi-download"
                    size="small"
                    severity="secondary"
                    [outlined]="true"
                    [loading]="descargando().has(a.id)"
                    [ariaLabel]="'Descargar ' + a.nombre"
                    (onClick)="descargar(a)"
                  />
                </li>
              }
            </ul>
          </section>
          <section class="surface-card min-w-0 overflow-hidden" aria-label="Consulta del resultado">
            @if (seleccionado()?.tipo === 'pdf') {
              @if (cargandoPdf()) {
                <p class="p-10 text-center text-bone-600" role="status">Cargando PDF…</p>
              } @else if (errorPdf()) {
                <div class="grid justify-items-start gap-4 p-5" role="alert">
                  <p-message severity="error">{{ errorPdf() }}</p-message>
                  <p-button
                    label="Reintentar PDF"
                    severity="secondary"
                    (onClick)="versionPdf.update(incrementar)"
                  />
                </div>
              } @else if (pdf()) {
                <ml-pdf-preview [archivo]="pdf()!" />
              }
            } @else {
              <div class="grid justify-items-start gap-3 p-6">
                <i class="pi pi-images text-3xl text-ink-600" aria-hidden="true"></i>
                <h2 class="text-lg font-semibold">Estudio DICOM</h2>
                <p class="text-sm leading-relaxed text-bone-600">
                  Descarga el archivo original y ábrelo en tu visor de imágenes médicas.
                </p>
              </div>
            }
          </section>
        </div>
      }
    }
  `,
})
export default class MedicoEstudioPage {
  readonly ordenId = input.required<string>();
  readonly estudioId = input.required<string>();
  readonly archivo = input<string>();
  private readonly api = inject(MedicoApiService);
  private readonly archivos = inject(ArchivoService);
  private readonly toast = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly orden = signal<OrdenVista | null>(null);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly descargando = signal<ReadonlySet<string>>(new Set());
  protected readonly pdf = signal<Blob | null>(null);
  protected readonly cargandoPdf = signal(false);
  protected readonly errorPdf = signal<string | null>(null);
  protected readonly versionPdf = signal(0);
  protected readonly incrementar = (value: number) => value + 1;
  protected readonly fmtFolio = folio;
  protected readonly nombre = nombreCompleto;
  protected readonly tamano = tamanoLegible;
  private readonly version = signal(0);
  private readonly elegido = signal<string | null>(null);
  protected readonly estudio = computed(() =>
    this.orden()?.estudiosDetalle.find((e) => e.id === this.estudioId()),
  );
  protected readonly seleccionado = computed(() => {
    const files = this.estudio()?.adjuntos ?? [];
    return (
      files.find((a) => a.id === this.elegido()) ??
      files.find((a) => a.id === this.archivo()) ??
      files[0]
    );
  });
  private readonly solicitud = computed(() => ({
    id: this.ordenId(),
    estudio: this.estudioId(),
    version: this.version(),
  }));
  private readonly solicitudPdf = computed(() => {
    const selected = this.seleccionado();
    return this.orden()?.estado === 'cerrada' && selected?.tipo === 'pdf'
      ? {
          orden: this.ordenId(),
          estudio: this.estudioId(),
          archivo: selected.id,
          version: this.versionPdf(),
        }
      : null;
  });

  constructor() {
    toObservable(this.solicitud)
      .pipe(
        switchMap((request) => {
          this.cargando.set(true);
          this.error.set(null);
          this.orden.set(null);
          this.elegido.set(null);
          return this.api.obtenerOrden(request.id).pipe(
            catchError((error) => {
              this.error.set(mensajeApi(error));
              return of(null);
            }),
            finalize(() => this.cargando.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((order) => {
        if (order && !order.estudiosDetalle.some((e) => e.id === this.estudioId()))
          this.error.set('El estudio no pertenece a esta orden.');
        else this.orden.set(order);
      });
    toObservable(this.solicitudPdf)
      .pipe(
        switchMap((request) => {
          this.limpiarPdf();
          this.errorPdf.set(null);
          this.cargandoPdf.set(!!request);
          if (!request) return of(null);
          return this.api.contenido(request.orden, request.estudio, request.archivo).pipe(
            catchError((error) => {
              this.errorPdf.set(mensajeApi(error));
              return of(null);
            }),
            finalize(() => this.cargandoPdf.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((blob) => {
        if (!blob) return;
        if (blob.type.split(';')[0] !== 'application/pdf') {
          this.errorPdf.set('El archivo recibido no es un PDF.');
          return;
        }
        this.pdf.set(blob);
      });
    this.destroyRef.onDestroy(() => this.limpiarPdf());
  }

  protected elegir(id: string): void {
    this.elegido.set(id);
  }
  protected recargar(): void {
    this.version.update((value) => value + 1);
  }
  protected async descargar(archivo: Adjunto): Promise<void> {
    if (this.orden()?.estado !== 'cerrada' || this.descargando().has(archivo.id)) return;
    this.descargando.update((ids) => new Set(ids).add(archivo.id));
    try {
      const blob = await firstValueFrom(
        this.api
          .contenido(this.ordenId(), this.estudioId(), archivo.id)
          .pipe(takeUntilDestroyed(this.destroyRef)),
      );
      if (this.destroyRef.destroyed) return;
      this.archivos.guardar(blob, archivo.nombre);
      this.toast.add({
        severity: 'success',
        summary: 'Descarga iniciada',
        detail: archivo.nombre,
        life: 2500,
      });
    } catch (error) {
      if (!this.destroyRef.destroyed)
        this.toast.add({
          severity: 'error',
          summary: 'No se pudo descargar el resultado',
          detail: mensajeApi(error),
        });
    } finally {
      this.descargando.update((ids) => {
        const next = new Set(ids);
        next.delete(archivo.id);
        return next;
      });
    }
  }

  private limpiarPdf(): void {
    this.pdf.set(null);
  }
}
