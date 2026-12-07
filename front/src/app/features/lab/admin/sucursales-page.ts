import { ChangeDetectionStrategy, Component, computed, inject, resource, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';

import { MockApiService } from '@core/api/mock-api.service';
import { SessionService } from '@core/auth/session.service';
import { Id, Sucursal } from '@core/models';
import { iniciales } from '@core/util/format';
import { FieldError } from '@shared/ui/field-error';
import { PageHeader } from '@shared/ui/page-header';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonModule, DialogModule, InputTextModule, MultiSelectModule, PageHeader, FieldError],
  templateUrl: './sucursales-page.html',
})
export default class SucursalesPage {
  protected readonly api = inject(MockApiService);
  private readonly toast = inject(MessageService);
  private readonly fb = inject(FormBuilder);

  protected readonly dialogo = signal(false);
  protected readonly editando = signal<Sucursal | null>(null);
  protected readonly enviado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly ini = iniciales;

  private readonly session = inject(SessionService);
  protected readonly datos = resource({ loader: async () => {
    const [sucursales, usuarios, totales] = await Promise.all([
      this.api.listarSucursales(), this.api.listarUsuarios(), this.api.totalesSucursales(),
    ]);
    return { sucursales, usuarios, totales };
  } });

  protected readonly sucursales = computed(() => {
    const datos = this.datos.value();
    if (!datos) return [];
    const porSucursal = new Map(datos.totales.map(t => [t.sucursalId, t]));
    return datos.sucursales.map(s => ({
      ...s,
      personal: datos.usuarios.filter(u => s.usuarioIds.includes(u.id)),
      abiertas: porSucursal.get(s.id)?.abiertas ?? 0,
      cerradas: porSucursal.get(s.id)?.cerradas ?? 0,
    }));
  });

  protected readonly form = this.fb.nonNullable.group({
    nombre: ['', Validators.required],
    direccion: ['', Validators.required],
    telefono: [''],
    usuarioIds: [[] as Id[]],
  });

  protected abrir(s: Sucursal | null): void {
    this.editando.set(s);
    this.enviado.set(false);
    this.form.reset(s ? { nombre: s.nombre, direccion: s.direccion, telefono: s.telefono, usuarioIds: [...s.usuarioIds] } : undefined);
    this.dialogo.set(true);
  }

  protected async guardar(): Promise<void> {
    this.enviado.set(true);
    if (this.guardando() || this.form.invalid) return;
    this.guardando.set(true);
    try {
      const s = await this.api.guardarSucursal({ ...this.form.getRawValue(), id: this.editando()?.id });
      this.session.actualizarSucursal(s);
      this.dialogo.set(false);
      this.datos.reload();
      this.toast.add({ severity: 'success', summary: 'Sucursal guardada', detail: s.nombre });
    } catch (error) {
      this.toast.add({ severity: 'error', summary: 'No se pudo guardar la sucursal', detail: (error as Error).message });
    } finally {
      this.guardando.set(false);
    }
  }
}
