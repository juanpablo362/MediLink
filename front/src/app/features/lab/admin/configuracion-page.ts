import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';

import { MockApiService } from '@core/api/mock-api.service';
import { Institucion } from '@core/models';
import { FieldError } from '@shared/ui/field-error';
import { PageHeader } from '@shared/ui/page-header';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonModule, InputTextModule, InputNumberModule, PageHeader, FieldError],
  templateUrl: './configuracion-page.html',
})
export default class ConfiguracionPage {
  private readonly api = inject(MockApiService);
  private readonly toast = inject(MessageService);
  private readonly fb = inject(FormBuilder);

  protected readonly enviado = signal(false);
  protected readonly guardando = signal(false);

  protected readonly form = this.fb.nonNullable.group({
    nombre: ['', Validators.required],
    razonSocial: ['', Validators.required],
    rfc: ['', [Validators.required, Validators.pattern(/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/i)]],
    telefono: ['', Validators.required],
    correo: ['', [Validators.required, Validators.email]],
    direccion: ['', Validators.required],
    vigenciaEnlaceDias: [7, [Validators.required, Validators.min(1), Validators.max(30)]],
  });

  protected readonly cargando = signal(false);
  protected readonly original = signal<Institucion | null>(null);

  constructor() {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.cargando.set(true);
    try {
      this.original.set(await this.api.obtenerInstitucion());
      this.restaurar();
    } catch {
      this.original.set(null);
    } finally {
      this.cargando.set(false);
    }
  }

  protected restaurar(): void {
    const datos = this.original();
    if (datos) this.form.reset(datos);
  }

  protected async guardar(): Promise<void> {
    this.enviado.set(true);
    if (this.guardando() || !this.original() || this.form.invalid) return;
    this.guardando.set(true);
    this.form.disable();
    const v = this.form.getRawValue();
    try {
      this.original.set(await this.api.guardarInstitucion({ ...v, rfc: v.rfc.toUpperCase() }));
      this.restaurar();
      this.toast.add({ severity: 'success', summary: 'Configuración guardada' });
    } catch (error) {
      this.toast.add({ severity: 'error', summary: 'No se pudo guardar la configuración', detail: (error as Error).message });
    } finally {
      this.form.enable();
      this.guardando.set(false);
    }
  }
}
