import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, effect, inject, signal } from '@angular/core';
import { firstValueFrom, Subject } from 'rxjs';

import { environment } from '@env/environment';
import { NuevaOrden, Orden } from '@core/models';
import { SessionService } from '@core/auth/session.service';

export type CatalogoOffline = 'pacientes' | 'medicos' | 'estudios';
export type EstadoOffline = 'pendiente' | 'sincronizando' | 'error';

export interface OrdenOffline {
  id: string;
  claveCliente: string;
  usuarioId: string;
  sucursalId: string;
  creado: string;
  pacienteNombre: string;
  medicoNombre: string;
  estudios: { id: string; nombre: string }[];
  total: number;
  datos: NuevaOrden;
  estado: EstadoOffline;
  error?: string;
}

interface CatalogoGuardado {
  clave: string;
  datos: unknown[];
  actualizado: string;
}

const DB_NAME = 'medilink-offline';
const DB_VERSION = 1;

@Injectable({ providedIn: 'root' })
export class OfflineOrdersService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly _pendientes = signal<OrdenOffline[]>([]);
  private readonly _conectada = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  private readonly _sincronizadas = new Subject<Orden>();
  private dbPromise?: Promise<IDBDatabase>;
  private cargandoUsuario = '';
  private readonly sincronizando = new Set<string>();

  readonly pendientes = this._pendientes.asReadonly();
  readonly conectada = this._conectada.asReadonly();
  readonly sincronizadas$ = this._sincronizadas.asObservable();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this._conectada.set(true);
        void this.sincronizarPendientes().catch(() => {});
      });
      window.addEventListener('offline', () => this._conectada.set(false));
    }

    effect(() => {
      const sesion = this.session.lab();
      if (!sesion) {
        this.cargandoUsuario = '';
        this._pendientes.set([]);
        return;
      }
      const llave = `${sesion.usuarioId}|${sesion.sucursalId}`;
      if (llave === this.cargandoUsuario) return;
      this.cargandoUsuario = llave;
      void this.cargarYSincronizar(sesion.usuarioId, sesion.sucursalId).catch(() => {});
    });
  }

  async guardarCatalogo<T>(usuarioId: string, sucursalId: string, tipo: CatalogoOffline, datos: T[]): Promise<void> {
    const db = await this.abrirDb();
    const entrada: CatalogoGuardado = {
      clave: this.claveCatalogo(usuarioId, sucursalId, tipo),
      datos,
      actualizado: new Date().toISOString(),
    };
    const tx = db.transaction('catalogos', 'readwrite');
    tx.objectStore('catalogos').put(entrada);
    await transaccionTerminada(tx);
  }

  async leerCatalogo<T>(usuarioId: string, sucursalId: string, tipo: CatalogoOffline): Promise<T[] | null> {
    const db = await this.abrirDb();
    const tx = db.transaction('catalogos', 'readonly');
    const entrada = (await resultado(tx.objectStore('catalogos').get(this.claveCatalogo(usuarioId, sucursalId, tipo)))) as
      | CatalogoGuardado
      | undefined;
    await transaccionTerminada(tx);
    return (entrada?.datos as T[] | undefined) ?? null;
  }

  async encolar(orden: OrdenOffline): Promise<void> {
    const db = await this.abrirDb();
    const tx = db.transaction('ordenes', 'readwrite');
    tx.objectStore('ordenes').put(orden);
    await transaccionTerminada(tx);
    await this.recargarPendientes();
  }

  async reintentar(id: string): Promise<void> {
    const orden = this._pendientes().find((x) => x.id === id);
    if (!orden || !this._conectada()) return;
    const lista = { ...orden, estado: 'pendiente' as const, error: undefined };
    await this.guardarEstado(lista);
    await this.enviar(lista);
  }

  async descartar(id: string): Promise<void> {
    const db = await this.abrirDb();
    const tx = db.transaction('ordenes', 'readwrite');
    tx.objectStore('ordenes').delete(id);
    await transaccionTerminada(tx);
    await this.recargarPendientes();
  }

  private async cargarYSincronizar(usuarioId: string, sucursalId: string): Promise<void> {
    await this.recargarPendientes(usuarioId, sucursalId);
    if (this._conectada()) await this.sincronizarPendientes();
  }

  private async recargarPendientes(usuarioId?: string, sucursalId?: string): Promise<void> {
    const sesion = this.session.lab();
    const usuario = usuarioId ?? sesion?.usuarioId;
    const sucursal = sucursalId ?? sesion?.sucursalId;
    if (!usuario || !sucursal) {
      this._pendientes.set([]);
      return;
    }
    const db = await this.abrirDb();
    const tx = db.transaction('ordenes', 'readonly');
    const porSucursal = tx.objectStore('ordenes').index('porUsuarioSucursal');
    const registros = (await resultado(porSucursal.getAll(IDBKeyRange.only([usuario, sucursal])))) as OrdenOffline[];
    await transaccionTerminada(tx);
    this._pendientes.set(registros.map((x) => (x.estado === 'sincronizando' ? { ...x, estado: 'pendiente' } : x)));
  }

  private async sincronizarPendientes(): Promise<void> {
    if (!this._conectada()) return;
    const sesion = this.session.lab();
    if (!sesion) return;
    const llaveSesion = `${sesion.usuarioId}|${sesion.sucursalId}`;
    if (this.sincronizando.has(llaveSesion)) return;
    this.sincronizando.add(llaveSesion);
    try {
      await this.recargarPendientes(sesion.usuarioId, sesion.sucursalId);
      for (const orden of this._pendientes()) {
        if (orden.estado !== 'pendiente' || !this._conectada()) continue;
        const resultado = await this.enviar(orden);
        if (resultado === 'transitorio') break;
      }
    } finally {
      this.sincronizando.delete(llaveSesion);
    }
  }

  private async enviar(orden: OrdenOffline): Promise<'ok' | 'transitorio' | 'error'> {
    const enviando = { ...orden, estado: 'sincronizando' as const, error: undefined };
    await this.guardarEstado(enviando);
    try {
      const registrada = await this.enviarAlServidor(orden);
      await this.descartar(orden.id);
      this._sincronizadas.next(registrada);
      return 'ok';
    } catch (error) {
      const estadoHttp = error instanceof HttpErrorResponse ? error.status : -1;
      const transitorio = estadoHttp === 0 || estadoHttp === 408 || estadoHttp === 429 || estadoHttp >= 500 || !this._conectada();
      const actualizado: OrdenOffline = {
        ...orden,
        estado: transitorio ? 'pendiente' : 'error',
        error: transitorio ? undefined : mensajeError(error),
      };
      await this.guardarEstado(actualizado);
      if (transitorio && this._conectada() && typeof window !== 'undefined') {
        window.setTimeout(() => void this.sincronizarPendientes(), 15_000);
      }
      return transitorio ? 'transitorio' : 'error';
    }
  }

  private async enviarAlServidor(orden: OrdenOffline): Promise<Orden> {
    const solicitud = {
      ...orden.datos,
      sucursalId: orden.sucursalId,
      claveCliente: orden.claveCliente,
    };
    try {
      return await firstValueFrom(this.http.post<Orden>(`${environment.apiUrl}/ordenes`, solicitud));
    } catch (error) {
      // Another open tab may have completed this same idempotent request moments earlier.
      if (error instanceof HttpErrorResponse && error.status === 409) {
        return firstValueFrom(this.http.post<Orden>(`${environment.apiUrl}/ordenes`, solicitud));
      }
      throw error;
    }
  }

  private async guardarEstado(orden: OrdenOffline): Promise<void> {
    const db = await this.abrirDb();
    const tx = db.transaction('ordenes', 'readwrite');
    tx.objectStore('ordenes').put(orden);
    await transaccionTerminada(tx);
    this._pendientes.update((items) => {
      const index = items.findIndex((x) => x.id === orden.id);
      if (index < 0) return [...items, orden];
      return items.map((x) => (x.id === orden.id ? orden : x));
    });
  }

  private claveCatalogo(usuarioId: string, sucursalId: string, tipo: CatalogoOffline): string {
    return `${usuarioId}|${sucursalId}|${tipo}`;
  }

  private abrirDb(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') {
          reject(new Error('Este navegador no permite guardar órdenes sin conexión.'));
          return;
        }
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          const ordenes = db.createObjectStore('ordenes', { keyPath: 'id' });
          ordenes.createIndex('porUsuarioSucursal', ['usuarioId', 'sucursalId']);
          db.createObjectStore('catalogos', { keyPath: 'clave' });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('No se pudo abrir el almacenamiento local.'));
      });
    }
    return this.dbPromise;
  }
}

function resultado<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo leer el almacenamiento local.'));
  });
}

function transaccionTerminada(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('No se pudo guardar el almacenamiento local.'));
  });
}

function mensajeError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error as { detail?: string; title?: string } | null;
    if (body?.detail) return body.detail;
    if (error.status === 401) return 'La sesión venció. Vuelve a iniciar sesión y reintenta.';
    if (error.status === 403) return 'La cuenta ya no tiene permiso para crear órdenes.';
    if (body?.title) return body.title;
  }
  return 'El servidor rechazó la orden. Revisa sus datos antes de reintentar.';
}
