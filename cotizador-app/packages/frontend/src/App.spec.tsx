import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthContext, type AuthContextValue } from '@/hooks/auth.context';

const procesarLista = vi.fn();
const guardarCotizacion = vi.fn();
const buscarProductos = vi.fn();
const cotizaciones = [
  { id: 'c1', creada: '2026-11-19T12:00:00Z', vendedor_alias: 'maria.lopez', origen: 'lista.png', total_lineas: 2, lineas_por_revisar: 1 },
];
const renglones = [
  { id: 'r1', linea_no: 1, sku: 'DEMO-000001', cantidad: 8, vendedor_alias: 'maria.lopez', observaciones: 'Calibre más cercano', descripcion_original: 'track de 4"', certeza: 'Media' },
];

vi.mock('@/lib/rayfin-client', () => ({
  getRayfinClient: async () => ({
    functions: {
      procesarLista: { invoke: procesarLista },
      guardarCotizacion: { invoke: guardarCotizacion },
      buscarProductos: { invoke: buscarProductos },
    },
    data: {
      Cotizacion: {
        select: () => ({ orderBy: () => ({ first: () => ({ executePaginated: async () => ({ items: cotizaciones }) }) }) }),
      },
      CotizacionLinea: {
        select: () => ({ where: () => ({ orderBy: () => ({ execute: async () => renglones }) }) }),
      },
    },
  }),
}));

import App from '@/App';

const auth: AuthContextValue = {
  session: { user: { id: 'sub-1', email: 'Maria.Lopez@contoso.com' }, isAuthenticated: true, isAnonymous: false } as AuthContextValue['session'],
  isAuthenticated: true,
  isLoading: false,
  canSignIn: true,
  signIn: async () => {},
  isSigningIn: false,
  signInError: null,
  config: { kind: 'ready' },
  error: null,
};

const resultado = (lineas: Array<Record<string, unknown>>) => ({
  ok: true, codigo: 'OK', mensaje: '', duracionMs: 35000,
  resumen: { total: lineas.length, alta: 1, media: 1, baja: 0, sinSku: 0, revisar: 1 },
  lineas: lineas.map((l, i) => ({
    n: i + 1, cantidad: 4, texto_original: 'tubos de 2 x 2 x 1.5 galv.', legible: true, sku: 'DEMO-000001',
    descripcion_catalogo: 'TUBO ESTRUC GALVA 50X50X1.50MM 6MTS', presentacion: 'UND', marca: null, linea: 'TUBO ESTRUCTURAL',
    certeza: 'Alta', observaciones: 'Coincide en medidas y acabado.', revisar: false, alternativas: [], ...l,
  })),
});

const dosLineas = () =>
  resultado([
    {},
    { cantidad: null, texto_original: 'furrin #22', sku: 'DEMO-000009', descripcion_catalogo: 'GYPSUM FURRING 2.1/2" #20', certeza: 'Media', observaciones: '⚠️ Solicitado #22; disponible #20.', revisar: true },
  ]);

function montar(irANueva = true) {
  const r = render(
    <AuthContext.Provider value={auth}>
      <App />
    </AuthContext.Provider>,
  );
  if (irANueva) fireEvent.click(screen.getByRole('tab', { name: 'Nueva cotización' }));
  return r;
}

async function pegarYProcesar() {
  fireEvent.change(screen.getByLabelText('O pega el texto de la lista'), { target: { value: '4 tubos de 2 x 2 x 1.5 galv.' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Procesar lista' })));
}

describe('Cotizador', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('abre en la arquitectura como página de inicio y permite empezar una cotización desde el marco', () => {
    montar(false);
    expect(screen.getByRole('tab', { name: 'Arquitectura' })).toHaveAttribute('aria-selected', 'true');
    const marco = screen.getByTitle('Arquitectura del cotizador con IA') as HTMLIFrameElement;
    expect(marco.getAttribute('src')).toMatch(/^\/arquitectura\.html\?embed=1&theme=(light|dark)$/);
    expect(screen.queryByRole('button', { name: 'Procesar lista' })).toBeNull();
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: { tipo: 'arquitectura:empezar' }, origin: window.location.origin, source: marco.contentWindow }));
    });
    expect(screen.getByRole('tab', { name: 'Nueva cotización' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Procesar lista' })).toBeDisabled();
  });

  it('ignora mensajes de otros orígenes o de otras ventanas', () => {
    montar(false);
    const marco = screen.getByTitle('Arquitectura del cotizador con IA') as HTMLIFrameElement;
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: { tipo: 'arquitectura:empezar' }, origin: 'https://otro.example', source: marco.contentWindow }));
      window.dispatchEvent(new MessageEvent('message', { data: { tipo: 'arquitectura:empezar' }, origin: window.location.origin, source: window }));
    });
    expect(screen.getByRole('tab', { name: 'Arquitectura' })).toHaveAttribute('aria-selected', 'true');
  });
  it('muestra el título, el aviso de datos de demostración y el alias del vendedor', () => {
    montar();
    expect(screen.getByRole('heading', { level: 1, name: 'Cotizador con IA' })).toBeVisible();
    expect(screen.getByText('Datos de demostración')).toBeVisible();
    expect(screen.getByText('maria.lopez')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Procesar lista' })).toBeDisabled();
  });

  it('procesa el texto pegado y muestra la propuesta con su resumen', async () => {
    procesarLista.mockResolvedValue(dosLineas());
    montar();
    await pegarYProcesar();
    expect(await screen.findByText(/2 renglones · 1 Alta · 1 Media · 0 Baja · 1 por revisar/)).toBeVisible();
    expect(procesarLista).toHaveBeenCalledWith(
      { entrada: { archivos: [{ tipo: 'texto', nombre: 'texto pegado', contenido: '4 tubos de 2 x 2 x 1.5 galv.' }] } },
      expect.objectContaining({ timeoutMs: 240000 }),
    );
    expect(screen.getByText('TUBO ESTRUC GALVA 50X50X1.50MM 6MTS')).toBeVisible();
  });

  it('no deja guardar mientras falte una cantidad y lo permite al completarla', async () => {
    procesarLista.mockResolvedValue(dosLineas());
    montar();
    await pegarYProcesar();
    const guardar = await screen.findByRole('button', { name: 'Guardar cotización' });
    expect(guardar).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Falta completar 1 renglón');
    fireEvent.change(screen.getByLabelText('Cantidad del renglón 2'), { target: { value: '40' } });
    expect(guardar).toBeEnabled();
  });

  it('guarda con los datos corregidos y confirma con el alias que devuelve el servidor', async () => {
    procesarLista.mockResolvedValue(dosLineas());
    guardarCotizacion.mockResolvedValue({ ok: true, codigo: 'OK', mensaje: '', cotizacionId: 'c1', vendedor_alias: 'maria.lopez', lineasGuardadas: 2 });
    montar();
    await pegarYProcesar();
    fireEvent.change(await screen.findByLabelText('Cantidad del renglón 2'), { target: { value: '40,5' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Guardar cotización' })));
    const llamada = guardarCotizacion.mock.calls[0]![0].entrada;
    expect(llamada.origen).toBe('texto pegado');
    expect(llamada.lineas).toHaveLength(2);
    expect(llamada.lineas[0]).toMatchObject({ n: 1, sku: 'DEMO-000001', cantidad: 4, certeza: 'Alta' });
    expect(llamada.lineas[1]).toMatchObject({ n: 2, sku: 'DEMO-000009', cantidad: 40.5, certeza: 'Media' });
    expect(await screen.findByRole('heading', { name: 'Cotización guardada' })).toBeVisible();
    expect(screen.getByText('maria.lopez', { selector: 'strong' })).toBeVisible();
  });

  it('muestra el mensaje del servidor si la lista no se pudo procesar y permite reintentar', async () => {
    procesarLista.mockResolvedValue({ ok: false, codigo: 'SIN_LINEAS', mensaje: 'No se encontraron renglones.', lineas: [], resumen: {}, duracionMs: 1 });
    montar();
    await pegarYProcesar();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se encontraron renglones.');
    expect(screen.getByRole('button', { name: 'Procesar lista' })).toBeEnabled();
  });

  it('quita un renglón de la propuesta', async () => {
    procesarLista.mockResolvedValue(dosLineas());
    montar();
    await pegarYProcesar();
    fireEvent.click(await screen.findByRole('button', { name: 'Quitar el renglón 2' }));
    expect(screen.getByText(/1 renglones · 1 Alta · 0 Media/)).toBeVisible();
  });

  it('cambia el SKU con el buscador y deja constancia en las observaciones', async () => {
    procesarLista.mockResolvedValue(resultado([{ alternativas: [{ sku: 'DEMO-000002', descripcion: 'TUBO ESTRUC GALVA 50X50X1.80MM 6MTS' }] }]));
    montar();
    await pegarYProcesar();
    fireEvent.click(await screen.findByRole('button', { name: 'Cambiar artículo' }));
    const dialogo = await screen.findByRole('dialog');
    fireEvent.click(within(dialogo).getByText('TUBO ESTRUC GALVA 50X50X1.80MM 6MTS'));
    expect(screen.getByText('SKU DEMO-000002')).toBeVisible();
    expect((screen.getByLabelText('Observaciones del renglón 1') as HTMLTextAreaElement).value).toContain('SKU cambiado por el vendedor (antes DEMO-000001)');
  });

  it('el historial lista las cotizaciones guardadas y abre sus renglones', async () => {
    montar();
    fireEvent.click(screen.getByRole('tab', { name: 'Mis cotizaciones' }));
    const cabecera = await screen.findByRole('button', { name: /2 renglones/ });
    fireEvent.click(cabecera);
    await waitFor(() => expect(screen.getByText('DEMO-000001')).toBeVisible());
    expect(screen.getByText('Calibre más cercano')).toBeVisible();
  });
});
