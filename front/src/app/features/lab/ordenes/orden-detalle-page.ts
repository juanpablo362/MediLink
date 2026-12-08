import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TooltipModule } from 'primeng/tooltip';

import { MockApiService } from '@core/api/mock-api.service';
import { OrdenesVistaService } from '@core/api/ordenes-vista.service';
import { SessionService } from '@core/auth/session.service';
import { OfflineOrdersService } from '@core/offline/offline-orders.service';
import { edad, folio, nombreCompleto, tamanoLegible } from '@core/util/format';
import { EmptyState } from '@shared/ui/empty-state';
import { FileDropzone } from '@shared/ui/file-dropzone';
import { PdfPreview } from '@shared/ui/pdf-preview';
import { ShareLinkDialog } from '@shared/ui/share-link-dialog';
import { StatusBadge } from '@shared/ui/status-badge';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, CurrencyPipe, ButtonModule, DialogModule, TooltipModule, StatusBadge, FileDropzone, PdfPreview, ShareLinkDialog, EmptyState],
  templateUrl: './orden-detalle-page.html',
  styleUrl: './orden-detalle-page.css',
})
export default class OrdenDetallePage {
  readonly id = input.required<string>();

  protected readonly session = inject(SessionService);
  private readonly api = inject(MockApiService);
  private readonly vista = inject(OrdenesVistaService);
  private readonly offline = inject(OfflineOrdersService);
  private readonly router = inject(Router);
  private readonly toast = inject(MessageService);
  private readonly confirm = inject(ConfirmationService);

  private readonly infoEntrada = this.router.currentNavigation()?.extras.info as { ordenRegistrada?: string } | undefined;
  protected readonly avisoCerrado = signal(false);
  protected readonly mostrarAviso = computed(() => !this.avisoCerrado() && this.infoEntrada?.ordenRegistrada === this.id());

  protected readonly detalle = rxResource({
    params: () => {
      const sucursal = this.session.lab()?.sucursalId;
      return sucursal && this.offline.conectada() ? { id: this.id(), sucursal } : undefined;
    },
    stream: ({ params }) => this.api.cargarOrden(params.id, params.sucursal),
  });
  protected readonly orden = computed(() => {
    const orden = this.vista.porId().get(this.id());
    return orden && orden.sucursalId === this.session.lab()?.sucursalId && !this.detalle.error() ? orden : undefined;
  });
  private readonly seleccionPdf = signal<{ ordenId: string; estudioId: string; adjuntoId: string; nombre: string } | null>(null);
  protected readonly pdfActivo = computed(() => {
    const pdf = this.seleccionPdf();
    const orden = this.orden();
    return orden?.estado === 'cerrada' && pdf?.ordenId === orden.id ? pdf : null;
  });
  protected readonly pdf = rxResource({
    params: () => this.pdfActivo() ?? undefined,
    stream: ({ params }) => this.api.previsualizarPdf(params.ordenId, params.estudioId, params.adjuntoId),
  });
  protected readonly errorPdf = computed(() => {
    const error = this.pdf.error();
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401 || error.status === 403) return 'Tu cuenta no tiene acceso a este PDF.';
      if (error.status === 404) return 'El PDF ya no está disponible o no tienes acceso a la orden.';
      if (error.status === 409) return 'El PDF estará disponible cuando la orden esté lista.';
    }
    return 'No se pudo abrir el PDF. Comprueba la conexión e inténtalo de nuevo.';
  });
  protected readonly completa = computed(() => {
    const o = this.orden();
    return !!o && o.resultadosCargados === o.estudiosDetalle.length;
  });
  protected readonly compartir = signal(false);
  protected readonly procesando = signal(false);
  protected readonly subiendo = signal<string | null>(null);

  protected readonly fmtFolio = folio;
  protected readonly nombre = nombreCompleto;
  protected readonly edadDe = edad;
  protected readonly tamano = tamanoLegible;
  protected readonly sexo = { F: 'Mujer', M: 'Hombre', X: 'Otro' } as const;

  protected verPdf(estudioId: string, adjuntoId: string, nombre: string): void {
    if (this.orden()?.estado !== 'cerrada') return;
    this.seleccionPdf.set({ ordenId: this.id(), estudioId, adjuntoId, nombre });
  }

  protected cerrarPdf(): void {
    this.seleccionPdf.set(null);
  }

  protected async adjuntar(estudioId: string, archivos: File[]): Promise<void> {
    this.subiendo.set(estudioId);
    try {
      await this.api.adjuntar(this.id(), estudioId, archivos);
      this.toast.add({ severity: 'success', summary: 'Archivos adjuntados', detail: archivos.map((a) => a.name).join(', '), life: 3000 });
    } catch (e) {
      this.toast.add({ severity: 'error', summary: 'Error al subir archivo', detail: (e as Error).message });
    } finally {
      this.subiendo.set(null);
    }
  }

  protected async quitar(estudioId: string, adjuntoId: string): Promise<void> {
    try {
      await this.api.quitarAdjunto(this.id(), estudioId, adjuntoId);
    } catch (e) {
      this.toast.add({ severity: 'error', summary: 'No se pudo quitar', detail: (e as Error).message });
    }
  }

  protected async cerrar(): Promise<void> {
    this.procesando.set(true);
    try {
      await this.api.cerrarOrden(this.id());
      this.toast.add({ severity: 'success', summary: 'Orden lista', detail: 'Ya puedes compartir los resultados.' });
      this.compartir.set(true);
    } catch (e) {
      this.toast.add({ severity: 'error', summary: 'No se pudo cerrar', detail: (e as Error).message });
    } finally {
      this.procesando.set(false);
    }
  }

  protected reabrir(): void {
    this.confirm.confirm({
      header: '¿Reabrir la orden?',
      message: 'Los resultados dejarán de poder descargarse hasta que vuelvas a marcarla como lista.',
      icon: 'pi pi-replay',
      acceptLabel: 'Reabrir',
      rejectLabel: 'Cancelar',
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: async () => {
        this.procesando.set(true);
        try {
          await this.api.reabrirOrden(this.id());
          this.toast.add({ severity: 'info', summary: 'Orden reabierta' });
        } catch (e) {
          this.toast.add({ severity: 'error', summary: 'No se pudo reabrir', detail: (e as Error).message });
        } finally {
          this.procesando.set(false);
        }
      },
    });
  }

  protected eliminar(): void {
    const o = this.orden();
    if (!o) return;
    this.confirm.confirm({
      header: `¿Eliminar ${folio(o.folio)}?`,
      message: 'Se borrará la orden y sus archivos. Esta acción no se puede deshacer.',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Eliminar orden',
      rejectLabel: 'Cancelar',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { severity: 'secondary', text: true },
      accept: async () => {
        try {
          await this.api.eliminarOrden(o.id);
          this.toast.add({ severity: 'success', summary: 'Orden eliminada', detail: folio(o.folio) });
          void this.router.navigate(['/lab/ordenes'], { queryParamsHandling: 'preserve' });
        } catch (e) {
          this.toast.add({ severity: 'error', summary: 'No se pudo eliminar', detail: (e as Error).message });
        }
      },
    });
  }

  protected async descargar(estudioId: string, adjuntoId: string, nombreArchivo: string): Promise<void> {
    try {
      await this.api.descargarAdjuntoReal(this.id(), estudioId, adjuntoId, nombreArchivo);
    } catch (e) {
      this.toast.add({ severity: 'error', summary: 'Error al descargar', detail: (e as Error).message });
    }
  }
}
