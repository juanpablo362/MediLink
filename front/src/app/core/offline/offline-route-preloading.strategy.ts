import { Injectable } from '@angular/core';
import { PreloadingStrategy, Route } from '@angular/router';
import { Observable, of } from 'rxjs';

/** Precarga rutas esenciales para que se puedan abrir sin red tras cargarlas en línea. */
@Injectable({ providedIn: 'root' })
export class OfflineRoutePreloadingStrategy implements PreloadingStrategy {
  preload(route: Route, load: () => Observable<unknown>): Observable<unknown> {
    return route.data?.['preloadOffline'] ? load() : of(null);
  }
}
