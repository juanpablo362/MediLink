import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';

import { SolicitudDescarga } from '@core/api/contracts';
import { OrdenVista } from '@core/api/ordenes-vista.service';
import { edad, folio, nombreCompleto, tamanoLegible } from '@core/util/format';
import { StatusBadge } from '@shared/ui/status-badge';

@Component({
  selector: 'ml-medico-resultado-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, ButtonModule, StatusBadge],
  host: { class: 'block' },
  template: `
    @let o = orden();
    <article class="surface-card overflow-hidden" [attr.aria-labelledby]="'orden-' + o.id">
      <header
        class="flex flex-wrap items-start justify-between gap-3 border-b border-bone-100 px-4 py-4 sm:px-5"
      >
        <div class="min-w-0">
          <p class="folio text-bone-500">
            {{ fmtFolio(o.folio) }} · {{ o.fechaRegistro | date: 'dd/MM/yyyy' }}
          </p>
          <h2 [id]="'orden-' + o.id" class="mt-0.5 break-words text-base font-semibold">
            {{ nombre(o.paciente) }}
          </h2>
          @if (o.paciente) {
            <p class="text-sm text-bone-500">{{ edadDe(o.paciente.fechaNacimiento) }} años</p>
          }
        </div>
        <ml-status-badge [estado]="o.estado" />
      </header>
      <ul class="divide-y divide-bone-100" role="list">
        @for (e of o.estudiosDetalle; track e.id) {
          <li class="px-4 py-4 sm:px-5">
            <div class="flex items-center gap-3">
              <i
                class="pi text-lg"
                [class]="e.dicom ? 'pi-images text-ink-600' : 'pi-file-pdf text-coral-700'"
                aria-hidden="true"
              ></i>
              <span class="min-w-0 flex-1 text-sm font-medium text-ink-950">{{ e.nombre }}</span>
            </div>
            @if (o.estado === 'cerrada') {
              <ul class="mt-3 grid gap-3" role="list">
                @for (a of e.adjuntos; track a.id) {
                  <li class="flex flex-wrap items-center gap-2 rounded-lg bg-bone-50 px-3 py-2">
                    <span class="min-w-0 flex-1 break-all text-xs text-bone-600"
                      >{{ a.nombre }} · {{ tamano(a.tamano) }}</span
                    >
                    @if (a.tipo === 'pdf') {
                      <a
                        [routerLink]="['/medico/visor', o.id, e.id]"
                        [queryParams]="{ archivo: a.id }"
                        class="rounded-lg px-2 py-2 text-sm font-semibold text-ink-700 hover:bg-ink-50"
                        [attr.aria-label]="'Ver PDF ' + a.nombre"
                        >Ver PDF</a
                      >
                    }
                    <p-button
                      icon="pi pi-download"
                      label="Descargar"
                      severity="secondary"
                      [outlined]="true"
                      size="small"
                      [loading]="descargando().has(a.id)"
                      [ariaLabel]="'Descargar ' + a.nombre"
                      (onClick)="descarga.emit({ ordenId: o.id, estudioId: e.id, archivo: a })"
                    />
                  </li>
                }
              </ul>
              @if (e.adjuntos.some(esDicom)) {
                <a
                  [routerLink]="['/medico/visor', o.id, e.id]"
                  class="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-ink-700"
                >
                  <i class="pi pi-folder-open" aria-hidden="true"></i>Ver archivos del estudio
                </a>
              }
            } @else {
              <p class="mt-2 text-xs text-bone-500">
                Resultados en proceso · entrega {{ o.fechaEntrega | date: 'dd/MM/yyyy' }}
              </p>
            }
          </li>
        }
      </ul>
    </article>
  `,
})
export class MedicoResultadoCard {
  readonly orden = input.required<OrdenVista>();
  readonly descargando = input<ReadonlySet<string>>(new Set());
  readonly descarga = output<SolicitudDescarga>();
  protected readonly fmtFolio = folio;
  protected readonly nombre = nombreCompleto;
  protected readonly edadDe = edad;
  protected readonly tamano = tamanoLegible;
  protected readonly esDicom = (a: { tipo: string }) => a.tipo === 'dicom';
}
