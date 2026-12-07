import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { TokenApi } from '@core/api/contracts';

export interface SesionMedico {
  tipo: 'medico';
  medicoId: string;
  nombre: string;
}

interface SesionGuardada {
  medicoId: string;
  nombre: string;
  accessToken: string;
  expira: string;
}

export const MEDICO_STORAGE_KEY = 'medilink.medico.auth';

@Injectable({ providedIn: 'root' })
export class MedicoSessionService {
  private readonly router = inject(Router);
  private readonly state = signal<SesionGuardada | null>(this.leer());
  private vencimiento: ReturnType<typeof setTimeout> | undefined;

  readonly sesion = computed<SesionMedico | null>(() => {
    const s = this.state();
    return s ? { tipo: 'medico', medicoId: s.medicoId, nombre: s.nombre } : null;
  });

  constructor() {
    this.programarVencimiento();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.vencimiento));
  }

  iniciar(response: TokenApi): void {
    if (
      response.sesion.tipo !== 'medico' ||
      response.sesion.rol !== 'medico' ||
      !response.sesion.id ||
      !response.accessToken ||
      response.tokenType.toLowerCase() !== 'bearer' ||
      !(Date.parse(response.expira) > Date.now())
    ) {
      throw new Error('La respuesta de acceso no contiene una sesión médica válida.');
    }
    const saved: SesionGuardada = {
      medicoId: response.sesion.id,
      nombre: response.sesion.nombre,
      accessToken: response.accessToken,
      expira: response.expira,
    };
    this.state.set(saved);
    try {
      sessionStorage.setItem(MEDICO_STORAGE_KEY, JSON.stringify(saved));
    } catch {
      /* La sesión sigue en memoria. */
    }
    this.programarVencimiento();
  }

  token(): string | null {
    const s = this.state();
    if (s && Date.parse(s.expira) <= Date.now()) {
      this.expirar();
      return null;
    }
    return s?.accessToken ?? null;
  }

  vigente(): boolean {
    const s = this.state();
    return !!s && Date.parse(s.expira) > Date.now();
  }

  limpiar(): void {
    clearTimeout(this.vencimiento);
    this.state.set(null);
    try {
      sessionStorage.removeItem(MEDICO_STORAGE_KEY);
    } catch {
      /* Sin almacenamiento persistente. */
    }
  }

  expirar(): void {
    if (!this.state()) return;
    this.limpiar();
    void this.router.navigate(['/sesion-cerrada'], {
      queryParams: { perfil: 'medico', motivo: 'expirada' },
    });
  }

  private programarVencimiento(): void {
    clearTimeout(this.vencimiento);
    const s = this.state();
    if (s)
      this.vencimiento = setTimeout(
        () => this.expirar(),
        Math.max(0, Date.parse(s.expira) - Date.now()),
      );
  }

  private leer(): SesionGuardada | null {
    try {
      const raw = sessionStorage.getItem(MEDICO_STORAGE_KEY);
      if (!raw) return null;
      const value = JSON.parse(raw) as Partial<SesionGuardada>;
      if (
        typeof value.medicoId === 'string' &&
        typeof value.nombre === 'string' &&
        typeof value.accessToken === 'string' &&
        value.accessToken.length > 0 &&
        typeof value.expira === 'string' &&
        Date.parse(value.expira) > Date.now()
      )
        return value as SesionGuardada;
      sessionStorage.removeItem(MEDICO_STORAGE_KEY);
    } catch {
      /* Una sesión inválida no habilita el portal. */
    }
    return null;
  }
}
