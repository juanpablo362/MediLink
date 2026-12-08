import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, TemplateRef, computed, contentChild, inject, input } from '@angular/core';

import { MockApiService } from '@core/api/mock-api.service';

@Component({
  selector: 'ml-carga-laboratorio',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  host: { class: 'block' },
  template: `
    @if (fallidos().length) {
      <div class="surface-card mt-4 flex flex-wrap items-center gap-3 p-4">
        <p class="text-sm text-bone-700" role="alert">No se pudo cargar {{ etiqueta() }}.</p>
        <button type="button" class="text-sm font-semibold text-ink-700 underline" (click)="reintentar()">Reintentar</button>
      </div>
    } @else if (pendiente()) {
      <p class="sr-only" role="status">Cargando {{ etiqueta() }}…</p>
      <div class="surface-card mt-4 divide-y divide-bone-100" aria-hidden="true">
        @for (ancho of ['w-3/5', 'w-2/5', 'w-1/2']; track ancho) {
          <div class="flex h-16 items-center justify-between gap-4 px-4 sm:px-5">
            <div class="flex-1 space-y-2">
              <div class="h-3 rounded bg-bone-200" [class]="ancho"></div>
              <div class="h-2 w-1/3 rounded bg-bone-100"></div>
            </div>
            <div class="h-3 w-12 rounded bg-bone-100"></div>
          </div>
        }
      </div>
    } @else {
      <ng-container [ngTemplateOutlet]="contenido()" />
    }
  `,
})
export class CargaLaboratorio {
  private readonly api = inject(MockApiService);
  readonly recursos = input.required<readonly (keyof MockApiService['cargas'])[]>();
  readonly etiqueta = input.required<string>();
  protected readonly contenido = contentChild.required(TemplateRef);
  protected readonly fallidos = computed(() => this.recursos().filter(k => this.api.cargas[k].status() === 'error'));
  protected readonly pendiente = computed(() => this.recursos().some(k =>
    this.api.cargas[k].status() === 'loading' || this.api.cargas[k].status() === 'idle',
  ));

  protected reintentar(): void {
    for (const k of this.fallidos()) this.api.cargas[k].reload();
  }
}
