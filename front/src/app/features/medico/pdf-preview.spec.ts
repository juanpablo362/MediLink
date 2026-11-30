import { TestBed } from '@angular/core/testing';
import { providePrimeNG } from 'primeng/config';
import { PdfPreview } from './pdf-preview';

const pdfjs = vi.hoisted(() => ({ getDocument: vi.fn(), GlobalWorkerOptions: { workerSrc: '' } }));
vi.mock('pdfjs-dist', () => pdfjs);

describe('consulta del PDF médico', () => {
  let getPage: ReturnType<typeof vi.fn>;
  let destroy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(): void {}
        disconnect(): void {}
      },
    );
    getPage = vi.fn().mockImplementation(async () => ({
      getViewport: ({ scale }: { scale: number }) => ({ width: 400 * scale, height: 500 * scale }),
      render: () => ({ promise: Promise.resolve(), cancel: vi.fn() }),
    }));
    destroy = vi.fn().mockResolvedValue(undefined);
    pdfjs.getDocument
      .mockReset()
      .mockReturnValue({ promise: Promise.resolve({ numPages: 2, getPage, destroy }), destroy });
    TestBed.configureTestingModule({ imports: [PdfPreview], providers: [providePrimeNG({})] });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  function archivo(): Blob {
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    Object.defineProperty(blob, 'arrayBuffer', {
      value: async () => new Uint8Array([1, 2, 3]).buffer,
    });
    return blob;
  }

  it('muestra las páginas del archivo autorizado y permite avanzar', async () => {
    const fixture = TestBed.createComponent(PdfPreview);
    fixture.componentRef.setInput('archivo', archivo());
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Página 1 de 2');
      expect(getPage).toHaveBeenCalledWith(1);
    });
    const next = fixture.nativeElement.querySelector(
      'button[aria-label="Página siguiente del PDF"]',
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(false);
    next.click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Página 2 de 2');
    });
    expect(getPage).toHaveBeenCalledWith(2);
    expect(next.disabled).toBe(true);
    expect(pdfjs.getDocument.mock.calls[0][0].data).toBeInstanceOf(Uint8Array);
    expect(pdfjs.getDocument.mock.calls[0][0].enableXfa).toBe(false);
  });

  it('libera el documento anterior al cambiar de adjunto y al salir', async () => {
    const fixture = TestBed.createComponent(PdfPreview);
    fixture.componentRef.setInput('archivo', archivo());
    fixture.detectChanges();
    await vi.waitFor(() => expect(getPage).toHaveBeenCalledWith(1));
    fixture.componentRef.setInput('archivo', archivo());
    fixture.detectChanges();
    await vi.waitFor(() => expect(pdfjs.getDocument).toHaveBeenCalledTimes(2));
    expect(destroy).toHaveBeenCalledOnce();
    fixture.destroy();
    expect(destroy).toHaveBeenCalledTimes(2);
  });

  it('ofrece descargar el original si no se puede interpretar el PDF', async () => {
    pdfjs.getDocument.mockImplementation(() => ({
      promise: Promise.reject(new Error('PDF inválido')),
      destroy,
    }));
    const fixture = TestBed.createComponent(PdfPreview);
    fixture.componentRef.setInput('archivo', archivo());
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain(
        'Puedes descargarlo para abrirlo en tu equipo.',
      );
    });
  });
});
