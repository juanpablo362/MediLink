import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, catchError, debounceTime, finalize, of, switchMap } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { MessageModule } from 'primeng/message';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { SelectButtonModule } from 'primeng/selectbutton';

import { FiltrosOrdenesMedico, SolicitudDescarga } from '@core/api/contracts';
import { mensajeApi } from '@core/api/api-error';
import { MedicoApiService } from '@core/api/medico-api.service';
import { OrdenVista } from '@core/api/ordenes-vista.service';
import { EstadoOrden } from '@core/models';
import { ArchivoService } from '@core/util/archivo.service';
import { EmptyState } from '@shared/ui/empty-state';
import { PageHeader } from '@shared/ui/page-header';
import { SearchField } from '@shared/ui/search-field';
import { MedicoResultadoCard } from './medico-resultado-card';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    ButtonModule,
    DatePickerModule,
    SelectButtonModule,
    MessageModule,
    PaginatorModule,
    PageHeader,
    SearchField,
    MedicoResultadoCard,
    EmptyState,
  ],
  templateUrl: './medico-estudios-page.html',
})
export default class MedicoEstudiosPage {
  private readonly api = inject(MedicoApiService);
  private readonly archivos = inject(ArchivoService);
  private readonly toast = inject(MessageService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly hoy = new Date();
  protected readonly estados: { label: string; value: 'todas' | EstadoOrden }[] = [
    { label: 'Todas', value: 'todas' },
    { label: 'Listas', value: 'cerrada' },
    { label: 'En proceso', value: 'abierta' },
  ];
  protected readonly consulta = signal('');
  protected readonly rango = signal<(Date | null)[] | null>(null);
  protected readonly estado = signal<'todas' | EstadoOrden>('todas');
  protected readonly pagina = signal(1);
  protected readonly tamano = signal(25);
  protected readonly ordenes = signal<OrdenVista[]>([]);
  protected readonly total = signal(0);
  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly descargando = signal<ReadonlySet<string>>(new Set());
  private readonly version = signal(0);
  protected readonly hayFiltros = computed(
    () => !!this.consulta() || !!this.rango()?.[0] || this.estado() !== 'todas',
  );
  private readonly filtros = computed(() => {
    const [desde, hasta] = this.rango() ?? [];
    return {
      page: this.pagina(),
      pageSize: this.tamano(),
      q: this.consulta(),
      version: this.version(),
      estado: this.estado() === 'todas' ? undefined : (this.estado() as EstadoOrden),
      desde: desde ? limiteDia(desde, false) : undefined,
      hasta: (hasta ?? desde) ? limiteDia((hasta ?? desde)!, true) : undefined,
    } satisfies FiltrosOrdenesMedico & { version: number };
  });

  constructor() {
    toObservable(this.filtros)
      .pipe(
        debounceTime(250),
        switchMap((filters) => {
          this.cargando.set(true);
          this.error.set(null);
          this.ordenes.set([]);
          this.total.set(0);
          return this.api.listarOrdenes(filters).pipe(
            catchError((error) => {
              this.error.set(mensajeApi(error));
              return of(null);
            }),
            finalize(() => this.cargando.set(false)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((page) => {
        if (page) {
          this.total.set(page.total);
          const lastPage = Math.max(1, Math.ceil(page.total / this.tamano()));
          if (this.pagina() > lastPage) this.pagina.set(lastPage);
          else this.ordenes.set(page.items);
        }
      });
  }

  protected buscar(value: string): void {
    this.consulta.set(value);
    this.pagina.set(1);
  }
  protected cambiarRango(value: (Date | null)[] | null): void {
    this.rango.set(value);
    this.pagina.set(1);
  }
  protected cambiarEstado(value: 'todas' | EstadoOrden): void {
    this.estado.set(value);
    this.pagina.set(1);
  }
  protected cambiarPagina(event: PaginatorState): void {
    this.pagina.set((event.page ?? 0) + 1);
    this.tamano.set(event.rows ?? 25);
  }
  protected recargar(): void {
    this.version.update((value) => value + 1);
  }
  protected limpiar(): void {
    this.consulta.set('');
    this.rango.set(null);
    this.estado.set('todas');
    this.pagina.set(1);
  }

  protected async descargar(request: SolicitudDescarga): Promise<void> {
    if (this.descargando().has(request.archivo.id)) return;
    this.descargando.update((ids) => new Set(ids).add(request.archivo.id));
    try {
      const blob = await firstValueFrom(
        this.api
          .contenido(request.ordenId, request.estudioId, request.archivo.id)
          .pipe(takeUntilDestroyed(this.destroyRef)),
      );
      if (this.destroyRef.destroyed) return;
      this.archivos.guardar(blob, request.archivo.nombre);
      this.toast.add({
        severity: 'success',
        summary: 'Descarga iniciada',
        detail: request.archivo.nombre,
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
        next.delete(request.archivo.id);
        return next;
      });
    }
  }
}

function limiteDia(value: Date, fin: boolean): string {
  const date = new Date(value);
  if (fin) date.setHours(23, 59, 59, 999);
  else date.setHours(0, 0, 0, 0);
  return date.toISOString();
}
