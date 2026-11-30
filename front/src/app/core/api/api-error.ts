import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError } from 'rxjs';

export function mensajeApi(
  error: unknown,
  fallback = 'No se pudo completar la solicitud. Intenta de nuevo.',
): string {
  if (error instanceof TimeoutError)
    return 'El servidor tardó demasiado en responder. Intenta de nuevo.';
  if (!(error instanceof HttpErrorResponse)) return fallback;
  if (error.status === 0)
    return 'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.';
  if (error.status === 401) return 'Usuario o contraseña incorrectos, o sesión vencida.';
  if (error.status === 403) return 'Tu cuenta no tiene permiso para realizar esta acción.';
  if (error.status === 404) return 'El estudio o archivo ya no está disponible.';
  if (error.status === 409)
    return 'Los resultados ya no están disponibles para descargar. Actualiza la consulta.';
  if (error.status === 429)
    return 'Demasiados intentos. Espera un momento antes de volver a intentar.';
  if (error.status >= 500)
    return 'El servidor no está disponible en este momento. Intenta más tarde.';
  return typeof error.error?.title === 'string' ? error.error.title : fallback;
}
