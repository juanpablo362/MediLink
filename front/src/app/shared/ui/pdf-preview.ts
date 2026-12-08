import { DOCUMENT } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Input,
  OnChanges,
  OnDestroy,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { ButtonModule } from 'primeng/button';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';

@Component({
  selector: 'ml-pdf-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonModule],
  template: `
    <div
      class="flex flex-wrap items-center justify-between gap-2 border-b border-bone-100 p-3"
      aria-label="Páginas del PDF"
    >
      <p-button
        icon="pi pi-chevron-left"
        label="Anterior"
        severity="secondary"
        [text]="true"
        size="small"
        ariaLabel="Página anterior del PDF"
        [disabled]="cargando() || dibujando() || pagina() <= 1"
        (onClick)="mover(-1)"
      />
      <span class="text-sm text-bone-600" aria-live="polite"
        >Página {{ pagina() }} de {{ total() }}</span
      >
      <p-button
        icon="pi pi-chevron-right"
        iconPos="right"
        label="Siguiente"
        severity="secondary"
        [text]="true"
        size="small"
        ariaLabel="Página siguiente del PDF"
        [disabled]="cargando() || dibujando() || pagina() >= total()"
        (onClick)="mover(1)"
      />
    </div>
    @if (error()) {
      <p class="p-5 text-sm text-coral-800" role="alert">
        No se pudo mostrar el PDF. Puedes descargarlo para abrirlo en tu equipo.
      </p>
    } @else if (cargando() || dibujando()) {
      <p class="p-5 text-sm text-bone-600" role="status">Preparando página del PDF…</p>
    }
    <div class="flex items-center justify-center gap-2 border-b border-bone-100 p-2">
      <p-button icon="pi pi-minus" [text]="true" severity="secondary" ariaLabel="Reducir zoom"
        [disabled]="cargando() || dibujando() || error() || zoom() <= 75" (onClick)="ampliar(-25)" />
      <span class="min-w-18 text-center text-sm" aria-live="polite">{{ zoom() }} % del ancho</span>
      <p-button icon="pi pi-plus" [text]="true" severity="secondary" ariaLabel="Aumentar zoom"
        [disabled]="cargando() || dibujando() || error() || zoom() >= 200" (onClick)="ampliar(25)" />
    </div>
    <div class="max-h-[60dvh] overflow-auto bg-bone-100 p-3" tabindex="0" role="region" aria-label="Imagen de la página PDF">
      <div #surface class="min-w-0">
        <canvas
          #canvas
          class="h-auto max-w-none bg-white"
          [style.width.%]="zoom()"
          [class.invisible]="cargando() || dibujando() || error()"
          role="img"
          [attr.aria-label]="'Página ' + pagina() + ' de ' + total() + ' del resultado PDF'"
        ></canvas>
      </div>
    </div>
  `,
})
export class PdfPreview implements AfterViewInit, OnChanges, OnDestroy {
  @Input({ required: true }) archivo!: Blob;
  @ViewChild('canvas', { static: true }) private canvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('surface', { static: true }) private surface!: ElementRef<HTMLElement>;
  private readonly document = inject(DOCUMENT);
  protected readonly cargando = signal(true);
  protected readonly dibujando = signal(false);
  protected readonly error = signal(false);
  protected readonly pagina = signal(1);
  protected readonly total = signal(0);
  protected readonly zoom = signal(100);
  private pdf: PDFDocumentProxy | undefined;
  private carga: PDFDocumentLoadingTask | undefined;
  private render: RenderTask | undefined;
  private resize: ResizeObserver | undefined;
  private resizeFrame: number | undefined;
  private generacion = 0;
  private ancho = 0;
  private listo = false;
  private destruido = false;

  ngAfterViewInit(): void {
    this.listo = true;
    this.resize = new ResizeObserver(() => this.ajustarAncho());
    this.resize.observe(this.surface.nativeElement);
    void this.cargar();
  }

  ngOnChanges(): void {
    if (this.listo) void this.cargar();
  }
  ngOnDestroy(): void {
    this.destruido = true;
    this.generacion++;
    this.resize?.disconnect();
    if (this.resizeFrame !== undefined)
      this.document.defaultView?.cancelAnimationFrame(this.resizeFrame);
    this.render?.cancel();
    void this.carga?.destroy().catch(() => undefined);
  }

  protected mover(delta: number): void {
    if (this.dibujando() || this.cargando()) return;
    const page = this.pagina() + delta;
    if (page >= 1 && page <= this.total()) void this.dibujar(page);
  }

  protected ampliar(delta: number): void {
    if (this.cargando() || this.dibujando() || this.error()) return;
    this.zoom.update((zoom) => Math.max(75, Math.min(200, zoom + delta)));
    void this.dibujar(this.pagina());
  }

  private async cargar(): Promise<void> {
    const generation = ++this.generacion;
    this.render?.cancel();
    const anterior = this.carga;
    this.carga = undefined;
    this.pdf = undefined;
    this.cargando.set(true);
    this.dibujando.set(false);
    this.error.set(false);
    this.total.set(0);
    this.pagina.set(1);
    this.zoom.set(100);
    try {
      await anterior?.destroy();
      const pdfjs = await import('pdfjs-dist');
      const bytes = new Uint8Array(await this.archivo.arrayBuffer());
      if (this.destruido || generation !== this.generacion) return;
      const base = new URL('assets/pdfjs/', this.document.baseURI).href;
      pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
      const loading = pdfjs.getDocument({
        data: bytes,
        cMapUrl: base + 'cmaps/',
        cMapPacked: true,
        standardFontDataUrl: base + 'standard_fonts/',
        wasmUrl: base + 'wasm/',
        enableXfa: false,
      });
      this.carga = loading;
      const pdf = await loading.promise;
      if (this.destruido || generation !== this.generacion) {
        await loading.destroy();
        return;
      }
      this.pdf = pdf;
      this.total.set(pdf.numPages);
      this.cargando.set(false);
      await this.dibujar(1);
    } catch {
      if (!this.destruido && generation === this.generacion) {
        this.error.set(true);
        this.cargando.set(false);
      }
    }
  }

  private async dibujar(numero: number): Promise<void> {
    if (!this.pdf || this.destruido || this.dibujando()) return;
    const generation = this.generacion;
    this.error.set(false);
    this.dibujando.set(true);
    try {
      const page = await this.pdf.getPage(numero);
      if (this.destruido || generation !== this.generacion) return;
      this.ancho = this.surface.nativeElement.clientWidth;
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.max(0.1, this.ancho * this.zoom() / 100 / natural.width) });
      const dpi = Math.min(this.document.defaultView?.devicePixelRatio ?? 1, 2,
        4096 / viewport.width, 4096 / viewport.height);
      const canvas = this.canvas.nativeElement;
      canvas.width = Math.ceil(viewport.width * dpi);
      canvas.height = Math.ceil(viewport.height * dpi);
      this.render = page.render({
        canvas,
        viewport,
        transform: dpi === 1 ? undefined : [dpi, 0, 0, dpi, 0, 0],
      });
      await this.render.promise;
      if (!this.destruido && generation === this.generacion) this.pagina.set(numero);
    } catch {
      if (!this.destruido && generation === this.generacion) this.error.set(true);
    } finally {
      if (!this.destruido && generation === this.generacion) {
        this.dibujando.set(false);
        this.ajustarAncho();
      }
    }
  }

  private ajustarAncho(): void {
    if (!this.pdf || this.destruido || this.dibujando() || this.cargando() || this.error()) return;
    const width = this.surface.nativeElement.clientWidth;
    if (width <= 0 || Math.abs(width - this.ancho) <= 1) return;
    const view = this.document.defaultView;
    if (!view) return;
    if (this.resizeFrame !== undefined) view.cancelAnimationFrame(this.resizeFrame);
    this.resizeFrame = view.requestAnimationFrame(() => {
      this.resizeFrame = undefined;
      if (!this.destruido && !this.dibujando()) void this.dibujar(this.pagina());
    });
  }
}
