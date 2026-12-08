import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { PaginatorModule, PaginatorState } from 'primeng/paginator';
import { PasswordModule } from 'primeng/password';

import { MockApiService } from '@core/api/mock-api.service';
import { Medico } from '@core/models';
import { coincide, iniciales } from '@core/util/format';
import { EmptyState } from '@shared/ui/empty-state';
import { FieldError } from '@shared/ui/field-error';
import { PageHeader } from '@shared/ui/page-header';
import { SearchField } from '@shared/ui/search-field';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, ButtonModule, DialogModule, InputTextModule, PaginatorModule, PasswordModule, PageHeader, SearchField, EmptyState, FieldError],
  templateUrl: './medicos-page.html',
})
export default class MedicosPage {
  private readonly api = inject(MockApiService);
  private readonly toast = inject(MessageService);
  private readonly fb = inject(FormBuilder);

  protected readonly consulta = signal('');
  private readonly inicioSolicitado = signal(0);
  protected readonly porPagina = 12;
  protected readonly dialogo = signal(false);
  protected readonly editando = signal<Medico | null>(null);
  protected readonly enviado = signal(false);
  protected readonly guardando = signal(false);
  protected readonly ini = iniciales;

  protected readonly filtrados = computed(() =>
    this.api.medicos().filter((m) => coincide(this.consulta(), m.nombre, m.especialidad, m.cedula)),
  );
  protected readonly inicio = computed(() => {
    const ultimaPagina = Math.max(0, Math.ceil(this.filtrados().length / this.porPagina) - 1);
    return Math.min(this.inicioSolicitado(), ultimaPagina * this.porPagina);
  });
  protected readonly medicosPagina = computed(() =>
    this.filtrados().slice(this.inicio(), this.inicio() + this.porPagina),
  );

  protected readonly form = this.fb.nonNullable.group({
    nombre: ['', Validators.required],
    especialidad: ['', Validators.required],
    cedula: ['', [Validators.required, Validators.pattern(/^\d{7,8}$/)]],
    telefono: [''],
    correo: ['', [Validators.required, Validators.email]],
    usuario: ['', Validators.required],
    contrasena: [''],
  });

  protected buscar(consulta: string): void {
    this.consulta.set(consulta);
    this.inicioSolicitado.set(0);
  }

  protected cambiarPagina(evento: PaginatorState): void {
    this.inicioSolicitado.set(evento.first ?? 0);
  }

  protected abrir(m: Medico | null): void {
    this.editando.set(m);
    this.enviado.set(false);
    this.form.reset({ ...(m ?? {}), contrasena: '' });
    this.form.controls.contrasena.setValidators(m ? [Validators.minLength(12)] : [Validators.required, Validators.minLength(12)]);
    this.form.controls.contrasena.updateValueAndValidity();
    this.dialogo.set(true);
  }

  protected async guardar(): Promise<void> {
    this.enviado.set(true);
    if (this.form.invalid) return;
    this.guardando.set(true);
    try {
      const datos = this.form.getRawValue();
      const m = await this.api.guardarMedico({ ...datos, id: this.editando()?.id });
      this.dialogo.set(false);
      this.toast.add({ severity: 'success', summary: 'Médico guardado', detail: m.nombre });
    } catch (e) {
      this.toast.add({ severity: 'error', summary: 'No se pudo guardar', detail: (e as Error).message });
    } finally {
      this.guardando.set(false);
    }
  }
}
