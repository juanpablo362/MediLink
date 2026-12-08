import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { firstValueFrom, Subject } from 'rxjs';

import { environment } from '@env/environment';
import { NuevaOrden, Orden } from '@core/models';
import { SessionService } from '@core/auth/session.service';

export type CatalogoOffline = 'pacientes' | 'medicos' | 'estudios';
export type EstadoOffline = 'pendiente' | 'sincronizando' | 'error';
export type ResultadoOrden =
  | { tipo: 'registrada'; orden: Orden }
  | { tipo: 'pendiente' }
  | { tipo: 'error'; mensaje: string };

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
const DEMORA_REINTENTO_MS = 15_000;

@Injectable({ providedIn: 'root' })
export class OfflineOrdersService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  private readonly _pendientes = signal<OrdenOffline[]>([]);
  private readonly _conectada = signal(typeof navigator === 'undefined' ? true : navigator.onLine);
  private readonly _sincronizadas = new Subject<Orden>();
  private dbPromise?: Promise<IDBDatabase>;
  private revisionLista = 0;
  private temporizador?: ReturnType<typeof setTimeout>;
  private readonly lotesActivos = new Set<string>();
  private readonly enviando = signal(new Set<string>());
  private readonly ambito = computed(() => {
    const sesion = this.session.lab();
    return sesion ? [sesion.usuarioId, sesion.sucursalId] as const : null;
  }, { equal: (a, b) => a?.[0] === b?.[0] && a?.[1] === b?.[1] });

  readonly pendientes = computed(() => {
    const enviando = this.enviando();
    return this._pendientes()
      .filter((orden) => this.enAmbito(orden))
      .map((orden) => enviando.has(orden.id) ? { ...orden, estado: 'sincronizando' as const } : orden);
  });
  readonly conectada = this._conectada.asReadonly();
  readonly sincronizadas$ = this._sincronizadas.asObservable();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this._conectada.set(true);
        this.iniciarSincronizacion();
      });
      window.addEventListener('offline', () => this._conectada.set(false));
    }

    effect(() => {
      this.ambito();
      this._pendientes.set([]);
      void this.recargarPendientes().then(() => this.iniciarSincronizacion()).catch(() => {});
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

  async registrar(orden: OrdenOffline, editar = false): Promise<ResultadoOrden> {
    if (!this.enAmbito(orden)) throw new Error('La orden pertenece a otra sesión o sucursal.');
    if (!editar) return this.enviar(orden, false);

    const respuesta = await this.conBloqueo(orden.id, async () => {
      const guardada = await this.leerOrden(orden.id);
      if (!guardada || guardada.estado !== 'error' || !this.enAmbito(guardada)) return;
      await this.guardarEstado(orden);
      return this.enviar(orden, true);
    });
    if (!respuesta) {
      await this.recargarPendientes();
      throw new Error('La orden ya no está disponible para editar. Revisa la lista de órdenes.');
    }
    return respuesta;
  }

  async reintentar(id: string): Promise<void> {
    if (!this.conectada()) return;
    await this.conBloqueo(id, async () => {
      const orden = await this.leerOrden(id);
      if (orden && this.conectada() && this.enAmbito(orden)) await this.enviar(orden, true);
    });
    await this.recargarPendientes();
  }

  private async recargarPendientes(): Promise<OrdenOffline[]> {
    const revision = ++this.revisionLista;
    const ambito = this.ambito();
    if (!ambito) return [];
    const db = await this.abrirDb();
    const tx = db.transaction('ordenes', 'readonly');
    const porSucursal = tx.objectStore('ordenes').index('porUsuarioSucursal');
    const registros = await resultado<OrdenOffline[]>(porSucursal.getAll(IDBKeyRange.only([...ambito])));
    await transaccionTerminada(tx);
    const lista = registros
      .map((orden) => orden.estado === 'sincronizando' ? { ...orden, estado: 'pendiente' as const } : orden)
      .sort((a, b) => a.creado.localeCompare(b.creado));
    if (revision === this.revisionLista && ambito === this.ambito()) this._pendientes.set(lista);
    return lista;
  }

  private enAmbito(orden: OrdenOffline): boolean {
    const ambito = this.ambito();
    return orden.usuarioId === ambito?.[0] && orden.sucursalId === ambito?.[1];
  }

  private iniciarSincronizacion(): void {
    clearTimeout(this.temporizador);
    this.temporizador = undefined;
    void this.sincronizarPendientes().catch(() => {});
  }

  private programarReintento(): void {
    if (!this.conectada() || this.temporizador !== undefined) return;
    this.temporizador = setTimeout(() => this.iniciarSincronizacion(), DEMORA_REINTENTO_MS);
  }

  private async sincronizarPendientes(): Promise<void> {
    const ambito = this.ambito();
    if (!ambito || !this.conectada()) return;
    const llave = JSON.stringify(ambito);
    if (this.lotesActivos.has(llave)) return;
    this.lotesActivos.add(llave);
    try {
      for (const pendiente of await this.recargarPendientes()) {
        if (!this.enAmbito(pendiente) || !this.conectada()) break;
        if (pendiente.estado !== 'pendiente') continue;
        const envio = await this.conBloqueo(pendiente.id, async () => {
          const orden = await this.leerOrden(pendiente.id);
          if (orden && orden.estado !== 'error' && this.enAmbito(orden) && this.conectada()) {
            return this.enviar(orden, true);
          }
          return undefined;
        });
        if (envio?.tipo === 'pendiente') break;
      }
      if (ambito === this.ambito()) await this.recargarPendientes();
    } finally {
      this.lotesActivos.delete(llave);
      if (this.pendientes().some((orden) => orden.estado === 'pendiente')) this.programarReintento();
    }
  }

  private async conBloqueo<T>(id: string, tarea: () => Promise<T>): Promise<T | undefined> {
    if (this.enviando().has(id)) return;
    this.enviando.update((ids) => new Set([...ids, id]));
    try {
      // Volver a leer la orden bajo el bloqueo evita reenviar cambios obsoletos de otra pestaña.
      const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
      return await (locks ? locks.request(`medilink-orden:${id}`, tarea) : tarea());
    } finally {
      this.enviando.update((ids) => {
        const siguientes = new Set(ids);
        siguientes.delete(id);
        return siguientes;
      });
    }
  }

  private async leerOrden(id: string): Promise<OrdenOffline | undefined> {
    const db = await this.abrirDb();
    return resultado(db.transaction('ordenes', 'readonly').objectStore('ordenes').get(id));
  }

  private async enviar(orden: OrdenOffline, enCola: boolean): Promise<ResultadoOrden> {
    if (!this.conectada() || !this.enAmbito(orden)) {
      await this.guardarEstado({ ...orden, estado: 'pendiente', error: undefined });
      this.programarReintento();
      return { tipo: 'pendiente' };
    }

    let registrada: Orden;
    try {
      registrada = await this.enviarAlServidor(orden);
    } catch (error) {
      const status = error instanceof HttpErrorResponse ? error.status : -1;
      if (status === 0 || status === 408 || status === 429 || status >= 500) {
        await this.guardarEstado({ ...orden, estado: 'pendiente', error: undefined });
        this.programarReintento();
        return { tipo: 'pendiente' };
      }
      const mensaje = mensajeError(error);
      await this.guardarEstado({ ...orden, estado: 'error', error: mensaje });
      return { tipo: 'error', mensaje };
    }

    if (enCola) {
      const db = await this.abrirDb();
      const tx = db.transaction('ordenes', 'readwrite');
      tx.objectStore('ordenes').delete(orden.id);
      await transaccionTerminada(tx);
      await this.recargarPendientes();
      if (this.enAmbito(orden)) this._sincronizadas.next(registrada);
    }
    return { tipo: 'registrada', orden: registrada };
  }

  private async enviarAlServidor(orden: OrdenOffline): Promise<Orden> {
    const solicitud = {
      ...orden.datos,
      notas: orden.datos.notas ?? '',
      sucursalId: orden.sucursalId,
      claveCliente: orden.claveCliente,
    };
    try {
      return await firstValueFrom(this.http.post<Orden>(`${environment.apiUrl}/ordenes`, solicitud, { timeout: 15000 }));
    } catch (error) {
      // Another open tab may have completed this same idempotent request moments earlier.
      if (error instanceof HttpErrorResponse && error.status === 409 && this.enAmbito(orden) && this.conectada()) {
        return firstValueFrom(this.http.post<Orden>(`${environment.apiUrl}/ordenes`, solicitud, { timeout: 15000 }));
      }
      throw error;
    }
  }

  private async guardarEstado(orden: OrdenOffline): Promise<void> {
    const db = await this.abrirDb();
    const tx = db.transaction('ordenes', 'readwrite');
    tx.objectStore('ordenes').put(orden);
    await transaccionTerminada(tx);
    if (this.enAmbito(orden)) await this.recargarPendientes();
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
    const body = error.error as { detail?: string; title?: string; errors?: Record<string, string[]> } | null;
    if (error.status === 401) return 'La sesión venció. Vuelve a iniciar sesión y reintenta.';
    if (error.status === 403) return 'La cuenta ya no tiene permiso para crear órdenes.';
    if (body?.detail) return body.detail;
    if (body?.errors) {
      const errores = Object.values(body.errors).flat().join(' ');
      if (errores) return errores;
    }
    if (body?.title) return body.title;
  }
  return 'El servidor rechazó la orden. Revisa sus datos antes de reintentar.';
}
