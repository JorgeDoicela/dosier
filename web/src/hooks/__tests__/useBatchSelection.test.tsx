import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, renderHook, act } from '@testing-library/react';
import { useBatchSelection } from '../useBatchSelection';
import { BatchDownloadBar } from '../../components/Common/BatchDownloadBar';

const mockAddToast = vi.fn();
const mockDescargarLotePeas = vi.fn();

vi.mock('../../api/NotificationsContext', () => ({
    useNotifications: () => ({ addToast: mockAddToast }),
}));

vi.mock('../../services/peaService', () => ({
    descargarLotePeas: (...args: any[]) => mockDescargarLotePeas(...args),
}));

describe('useBatchSelection', () => {
    it('alterna selección individual, todos visibles, todos según filtro, limpieza y reset por filterKey', () => {
        const { result, rerender } = renderHook(
            ({ visibleUuids, totalMatchingCount, filterKey }) =>
                useBatchSelection({ visibleUuids, totalMatchingCount, filterKey }),
            {
                initialProps: {
                    visibleUuids: ['u1', 'u2'],
                    totalMatchingCount: 5,
                    filterKey: 'k1',
                },
            }
        );

        expect(result.current.effectiveCount).toBe(0);
        expect(result.current.isAllVisibleSelected).toBe(false);

        act(() => result.current.toggleOne(''));
        expect(result.current.effectiveCount).toBe(0);

        act(() => result.current.toggleOne('u1'));
        expect(result.current.isSelected('u1')).toBe(true);
        expect(result.current.effectiveCount).toBe(1);

        act(() => result.current.toggleOne('u1'));
        expect(result.current.effectiveCount).toBe(0);

        act(() => result.current.toggleAllVisible());
        expect(result.current.isAllVisibleSelected).toBe(true);
        expect(result.current.selectedUuidList).toEqual(['u1', 'u2']);

        act(() => result.current.toggleAllVisible());
        expect(result.current.effectiveCount).toBe(0);

        act(() => result.current.selectAllMatching());
        expect(result.current.allMatchingFilter).toBe(true);
        expect(result.current.effectiveCount).toBe(5);
        expect(result.current.isSelected('u99')).toBe(true);

        act(() => result.current.clearSelection());
        expect(result.current.effectiveCount).toBe(0);

        act(() => result.current.toggleOne('u2'));
        rerender({ visibleUuids: ['u1', 'u2'], totalMatchingCount: 5, filterKey: 'k2' });
        expect(result.current.effectiveCount).toBe(0);
    });
});

describe('BatchDownloadBar', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('no renderiza si totalMatchingCount es 0', () => {
        const { container } = render(
            <BatchDownloadBar
                totalMatchingCount={0}
                effectiveCount={0}
                allMatchingFilter={false}
                selectedUuids={[]}
                isAllVisibleSelected={false}
                onToggleAllVisible={vi.fn()}
                onSelectAllMatching={vi.fn()}
                onClearSelection={vi.fn()}
                filterPayload={{ id_periodo: 'OCT2026' }}
            />
        );
        expect(container.firstChild).toBeNull();
    });

    it('descarga con selección vacía (allMatching), con resolvedFilterUuids, cambia formato y maneja errores Blob y JSON', async () => {
        const onSelectAllMatching = vi.fn();
        mockDescargarLotePeas.mockResolvedValueOnce({ fileName: 'lote.zip', totalDocumentos: 3 });

        const { rerender } = render(
            <BatchDownloadBar
                totalMatchingCount={3}
                effectiveCount={0}
                allMatchingFilter={false}
                selectedUuids={[]}
                isAllVisibleSelected={false}
                onToggleAllVisible={vi.fn()}
                onSelectAllMatching={onSelectAllMatching}
                onClearSelection={vi.fn()}
                filterPayload={{ id_periodo: 'OCT2026' }}
            />
        );

        fireEvent.change(screen.getByLabelText('Formato de descarga en lote'), {
            target: { value: 'pdf_consolidado' },
        });
        fireEvent.click(screen.getByRole('button', { name: /Descargar/i }));

        await waitFor(() => {
            expect(onSelectAllMatching).toHaveBeenCalled();
            expect(mockDescargarLotePeas).toHaveBeenCalledWith({
                id_periodo: 'OCT2026',
                formato: 'pdf_consolidado',
                all_matching_filter: true,
                uuids: [],
            });
            expect(mockAddToast).toHaveBeenCalledWith(
                'Descarga en lote lista',
                expect.stringContaining('lote.zip'),
                'success'
            );
        });

        // Error con Blob JSON
        const blobJson = new Blob([JSON.stringify({ error: 'Sin PEAs aprobados' })], { type: 'application/json' });
        mockDescargarLotePeas.mockRejectedValueOnce({ response: { data: blobJson } });

        rerender(
            <BatchDownloadBar
                totalMatchingCount={2}
                effectiveCount={2}
                allMatchingFilter={true}
                selectedUuids={['u1', 'u2']}
                resolvedFilterUuids={['u1', 'u2']}
                isAllVisibleSelected={true}
                onToggleAllVisible={vi.fn()}
                onSelectAllMatching={onSelectAllMatching}
                onClearSelection={vi.fn()}
                filterPayload={{ id_periodo: 'OCT2026' }}
            />
        );

        fireEvent.click(screen.getByRole('button', { name: /Descargar/i }));
        await waitFor(() => {
            expect(mockAddToast).toHaveBeenCalledWith('Error en descarga en lote', 'Sin PEAs aprobados', 'error');
        });

        // Error con Blob no-JSON
        const blobText = new Blob(['no-json'], { type: 'text/plain' });
        mockDescargarLotePeas.mockRejectedValueOnce({ message: 'Error de red', response: { data: blobText } });
        fireEvent.click(screen.getByRole('button', { name: /Descargar/i }));
        await waitFor(() => {
            expect(mockAddToast).toHaveBeenCalledWith('Error en descarga en lote', 'Error de red', 'error');
        });

        // Error con objeto JSON directo + selección manual
        mockDescargarLotePeas.mockRejectedValueOnce({ response: { data: { message: 'Permiso denegado' } } });
        rerender(
            <BatchDownloadBar
                totalMatchingCount={2}
                effectiveCount={1}
                allMatchingFilter={false}
                selectedUuids={['u1']}
                isAllVisibleSelected={false}
                onToggleAllVisible={vi.fn()}
                onSelectAllMatching={onSelectAllMatching}
                onClearSelection={vi.fn()}
                filterPayload={{ id_periodo: 'OCT2026' }}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: /Descargar/i }));
        await waitFor(() => {
            expect(mockAddToast).toHaveBeenCalledWith('Error en descarga en lote', 'Permiso denegado', 'error');
        });
    });
});
