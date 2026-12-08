import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injectable, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { MessageService } from 'primeng/api';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { switchMap, timer } from 'rxjs';

import { MockApiService } from '@core/api/mock-api.service';
import { OrdenesVistaService } from '@core/api/ordenes-vista.service';
import { SessionService } from '@core/auth/session.service';
import { EstadoOrden } from '@core/models';
import { EstadoOffline, OfflineOrdersService } from '@core/offline/offline-orders.service';
import { coincide, folio, nombreCompleto } from '@core/util/format';
import { EmptyState } from '@shared/ui/empty-state';
import { PageHeader } from '@shared/ui/page-header';
import { SearchField } from '@shared/ui/search-field';
import { StatusBadge } from '@shared/ui/status-badge';
import { injectOrdenesSucursal } from './ordenes-sucursal';

type Filtro = 'todas' | EstadoOrden;
type OrdenCampo = 'folio' | 'entrega';

@Injectable({ providedIn: 'root' })
class BusquedaHistorial {
  private readonly session = inject(SessionService);
  private readonly ambito = computed(() => {
    const sesion = this.session.lab();
    return sesion ? JSON.stringify([sesion.usuarioId, sesion.sucursalId]) : undefined;
  });
  // Conservar la búsqueda al volver del detalle sin escribir nombres en el historial del navegador.
  readonly consulta = linkedSignal({ source: this.ambito, computation: () => '' });
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, DatePipe, FormsModule, TableModule, SelectButtonModule, SkeletonModule, PageHeader, SearchField, StatusBadge, EmptyState],
  templateUrl: './ordenes-page.html',
})
export default class OrdenesPage {
  readonly estado = input<string>();
  readonly pagina = input<string>();
  readonly limite = input<string>();
  readonly sort = input<string>();
  readonly dir = input<string>();

  private readonly ordenes = injectOrdenesSucursal();
  private readonly api = inject(MockApiService);
  private readonly vista = inject(OrdenesVistaService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(MessageService);
  protected readonly offline = inject(OfflineOrdersService);
  protected readonly estadosOffline: Record<EstadoOffline, string> = {
    pendiente: 'Pendiente',
    sincronizando: 'Sincronizando',
    error: 'Error',
  };

  protected readonly filtro = computed<Filtro>(() => {
    const estado = this.estado();
    return estado === 'abierta' || estado === 'cerrada' ? estado : 'todas';
  });
  protected readonly consulta = inject(BusquedaHistorial).consulta;
  protected readonly fmtFolio = folio;
  protected readonly nombre = nombreCompleto;
  protected readonly opciones = [
    { label: 'Todas', value: 'todas' },
    { label: 'En proceso', value: 'abierta' },
    { label: 'Listas', value: 'cerrada' },
  ];
  protected readonly campo = computed<OrdenCampo>(() => this.sort() === 'entrega' ? 'entrega' : 'folio');
  protected readonly asc = computed(() => this.dir() === 'asc');
  protected readonly paginaActual = computed(() => {
    const n = Number(this.pagina());
    return Number.isInteger(n) && n >= 1 && n <= 1_000_000 ? n : 1;
  });
  protected readonly porPagina = computed(() => [10, 25, 50].includes(Number(this.limite())) ? Number(this.limite()) : 10);
  protected readonly filasEsqueleto = computed(() => Array.from({ length: this.porPagina() }, (_, i) => i));
  private readonly revision = signal(0);
  private readonly sucursal = computed(() => this.session.lab()?.sucursalId);

  protected readonly historial = rxResource({
    params: () => {
      const sucursal = this.sucursal();
      return this.offline.conectada() && sucursal ? {
        sucursal, pagina: this.paginaActual(), limite: this.porPagina(), q: this.consulta().trim().slice(0, 200),
        estado: this.filtro(), campo: this.campo(), asc: this.asc(), revision: this.revision(),
      } : undefined;
    },
    stream: ({ params }) => timer(params.q ? 250 : 0).pipe(switchMap(() =>
      this.api.historialOrdenes(params.sucursal, params.pagina, params.limite, params.q, params.estado, params.campo, params.asc),
    )),
  });

  protected readonly filtradasOffline = computed(() => {
    const f = this.filtro();
    const q = this.consulta();
    const ordenes = this.ordenes().filter(
      (o) =>
        (f === 'todas' || o.estado === f) &&
        coincide(
          q,
          folio(o.folio),
          o.folio,
          nombreCompleto(o.paciente),
          o.medicoNombre,
          ...o.estudiosDetalle.map((e) => e.nombre),
        ),
    );
    return ordenes.sort((a, b) => {
      const orden = this.campo() === 'entrega'
        ? Date.parse(a.fechaEntrega) - Date.parse(b.fechaEntrega) || a.folio - b.folio
        : a.folio - b.folio;
      return this.asc() ? orden : -orden;
    });
  });
  protected readonly total = computed(() => !this.offline.conectada() ? this.filtradasOffline().length
    : this.historial.hasValue() ? this.historial.value().total : 0);
  protected readonly paginas = computed(() => Math.max(1, Math.ceil(this.total() / this.porPagina())));
  protected readonly filas = computed(() => {
    if (this.offline.conectada()) return this.historial.hasValue() ? this.vista.preparar(this.historial.value().items) : [];
    const inicio = (this.paginaVisible() - 1) * this.porPagina();
    return this.filtradasOffline().slice(inicio, inicio + this.porPagina());
  });
  protected readonly paginaVisible = computed(() => this.offline.conectada()
    ? this.paginaActual() : Math.min(this.paginaActual(), this.paginas()));

  constructor() {
    this.offline.sincronizadas$.pipe(takeUntilDestroyed()).subscribe(() => this.revision.update((i) => i + 1));
    effect(() => {
      if (this.historial.hasValue() && this.historial.value().pageNumber === this.paginaActual()
          && this.paginaActual() > this.paginas()) {
        this.cambiar({ pagina: this.paginas() > 1 ? this.paginas() : null });
      }
    });
  }

  protected cambiar(params: Params): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: params, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected buscar(consulta: string): void {
    this.consulta.set(consulta);
    this.cambiar({ pagina: null });
  }

  protected ordenar(campo: OrdenCampo): void {
    this.cambiar({ sort: campo === 'folio' ? null : campo, dir: campo === this.campo() && !this.asc() ? 'asc' : null, pagina: null });
  }

  protected abrirFila(evento: MouseEvent, id: string): void {
    const objetivo = evento.target;
    if (!(objetivo instanceof Element) || evento.button !== 0 || evento.ctrlKey || evento.metaKey ||
        evento.shiftKey || evento.altKey || objetivo.closest('a, button, input, select, textarea, [role="button"]') ||
        window.getSelection()?.type === 'Range') return;
    void this.router.navigate([id], { relativeTo: this.route, queryParamsHandling: 'preserve' });
  }

  protected resumenEstudios(estudios: { nombre: string }[]): string {
    return estudios.map((estudio) => estudio.nombre).join(', ');
  }

  protected async reintentar(id: string): Promise<void> {
    try {
      await this.offline.reintentar(id);
    } catch {
      this.toast.add({
        severity: 'error',
        summary: 'No se pudo reintentar el envío',
        detail: 'Vuelve a intentarlo desde Órdenes pendientes.',
      });
    }
  }
}
