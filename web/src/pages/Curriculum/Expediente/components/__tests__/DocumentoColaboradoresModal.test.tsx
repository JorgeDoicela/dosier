import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { DocumentoColaboradoresModal } from '../DocumentoColaboradoresModal';
import { documentPortfolioService } from '../../../../../services/documentPortfolioService';

const mockShowToast = vi.fn();

vi.mock('../../../../../api/NotificationsContext', () => ({
    useNotifications: () => ({ showToast: mockShowToast }),
}));

vi.mock('../../../../../services/documentPortfolioService', () => ({
    documentPortfolioService: {
        getColaboradores: vi.fn(),
        getDocentesDirectorio: vi.fn(),
        inviteColaborador: vi.fn(),
        removeColaborador: vi.fn(),
    },
}));

vi.mock('../../../../../components/Common/GeistSelect', () => ({
    GeistSelect: ({
        value,
        onChange,
        options,
        disabled,
        placeholder,
    }: {
        value: string;
        onChange: (val: string) => void;
        options: Array<{ value: string; label: string }>;
        disabled?: boolean;
        placeholder?: string;
    }) => (
        <select
            aria-label={placeholder || 'select'}
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
        >
            {options.map((opt) => (
                <option key={`${opt.value}-${opt.label}`} value={opt.value}>
                    {opt.label}
                </option>
            ))}
        </select>
    ),
}));

describe('DocumentoColaboradoresModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('no renderiza nada cuando isOpen es false o instanceUuid es null', () => {
        const { container, rerender } = render(
            <DocumentoColaboradoresModal
                isOpen={false}
                onClose={vi.fn()}
                instanceUuid="uuid-1"
                documentTitle="PEA Oficial"
            />
        );
        expect(container.firstChild).toBeNull();

        rerender(
            <DocumentoColaboradoresModal
                isOpen={true}
                onClose={vi.fn()}
                instanceUuid={null}
                documentTitle="PEA Oficial"
            />
        );
        expect(container.firstChild).toBeNull();
    });

    it('carga colaboradores con distintos estados, filtra directorio, invita y retira colaboradores', async () => {
        const onChanged = vi.fn();
        const onClose = vi.fn();

        (documentPortfolioService.getColaboradores as ReturnType<typeof vi.fn>).mockResolvedValue([
            {
                id_colaborador: 1,
                id_sigafi_docente: 'DOC-1',
                nombre_docente: 'Ana Pérez',
                rol_colaboracion: 'COAUTOR',
                estado_invitacion: 'Aceptado',
            },
            {
                id_colaborador: 2,
                id_sigafi_docente: 'DOC-2',
                nombre_docente: '',
                rol_colaboracion: 'REVISOR',
                estado_invitacion: 'Rechazado',
            },
            {
                id_colaborador: 3,
                id_sigafi_docente: 'DOC-3',
                nombre_docente: 'Luis Gómez',
                rol_colaboracion: 'COAUTOR',
                estado_invitacion: 'Pendiente',
            },
        ]);

        (documentPortfolioService.getDocentesDirectorio as ReturnType<typeof vi.fn>).mockResolvedValue([
            { id_sigafi: 'DOC-1', nombre_completo: 'Ana Pérez' },
            { id_sigafi: 'DOC-2', nombre_completo: 'Docente Rechazado' },
            { id_sigafi: 'DOC-4', nombre_completo: 'María Ruiz' },
        ]);

        (documentPortfolioService.inviteColaborador as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce({
                id_colaborador: 4,
                id_sigafi_docente: 'DOC-4',
                nombre_docente: 'María Ruiz',
                rol_colaboracion: 'REVISOR',
                estado_invitacion: 'Pendiente',
            })
            .mockRejectedValueOnce(new Error('invite-error'));

        (documentPortfolioService.removeColaborador as ReturnType<typeof vi.fn>)
            .mockResolvedValueOnce(undefined)
            .mockRejectedValueOnce(new Error('remove-error'));

        render(
            <DocumentoColaboradoresModal
                isOpen={true}
                onClose={onClose}
                instanceUuid="uuid-doc-1"
                documentTitle="Plan Analítico"
                asignaturaNombre="Programación I"
                onChanged={onChanged}
            />
        );

        await waitFor(() => {
            expect(screen.getByText('Ana Pérez')).toBeInTheDocument();
        });

        expect(screen.getByText('Activo')).toBeInTheDocument();
        expect(screen.getByText('Rechazado')).toBeInTheDocument();
        expect(screen.getByText('Invitación pendiente')).toBeInTheDocument();
        expect(screen.getByText('DOC-2')).toBeInTheDocument();

        // Click en contenido interno no debe cerrar el modal (stopPropagation)
        fireEvent.click(screen.getByText('Colaboradores del documento'));
        expect(onClose).not.toHaveBeenCalled();

        // Esperar debounce del directorio (200ms)
        await waitFor(
            () => {
                expect(documentPortfolioService.getDocentesDirectorio).toHaveBeenCalledWith('');
            },
            { timeout: 1000 }
        );

        // Buscar docente
        const searchInput = screen.getByPlaceholderText(/Buscar docente/i);
        fireEvent.change(searchInput, { target: { value: 'María' } });

        await waitFor(
            () => {
                expect(documentPortfolioService.getDocentesDirectorio).toHaveBeenCalledWith('María');
            },
            { timeout: 1000 }
        );

        // Seleccionar docente (DOC-4 está disponible, DOC-1 filtrado porque ya está activo)
        const docenteSelect = screen.getByLabelText('Seleccionar docente...');
        fireEvent.change(docenteSelect, { target: { value: 'DOC-4' } });

        // Seleccionar rol REVISOR
        const rolSelect = screen.getByLabelText('Rol...');
        fireEvent.change(rolSelect, { target: { value: 'REVISOR' } });

        // Invitar -> éxito
        fireEvent.click(screen.getByRole('button', { name: 'Invitar' }));
        await waitFor(() => {
            expect(documentPortfolioService.inviteColaborador).toHaveBeenCalledWith('uuid-doc-1', 'DOC-4', 'REVISOR');
            expect(onChanged).toHaveBeenCalled();
            expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Invitación enviada', type: 'success' }));
        });

        // Invitar DOC-2 (que estaba rechazado, sigue disponible en directorio) -> error
        fireEvent.change(docenteSelect, { target: { value: 'DOC-2' } });
        fireEvent.click(screen.getByRole('button', { name: 'Invitar' }));
        await waitFor(() => {
            expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'No se pudo invitar', type: 'error' }));
        });

        // Retirar colaborador -> éxito
        const retirarButtons = screen.getAllByRole('button', { name: 'Retirar' });
        fireEvent.click(retirarButtons[0]);
        await waitFor(() => {
            expect(documentPortfolioService.removeColaborador).toHaveBeenCalled();
            expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Colaborador retirado', type: 'info' }));
        });

        // Retirar otro colaborador -> error
        const retirarButtons2 = screen.getAllByRole('button', { name: 'Retirar' });
        fireEvent.click(retirarButtons2[0]);
        await waitFor(() => {
            expect(mockShowToast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Error al retirar colaborador', type: 'error' }));
        });

        // Cerrar desde botón Cerrar
        fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('maneja errores al cargar colaboradores y directorio mostrando estado vacío', async () => {
        (documentPortfolioService.getColaboradores as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('fail-colabs'));
        (documentPortfolioService.getDocentesDirectorio as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('fail-dir'));

        render(
            <DocumentoColaboradoresModal
                isOpen={true}
                onClose={vi.fn()}
                instanceUuid="uuid-err"
                documentTitle="PEA Oficial"
            />
        );

        await waitFor(() => {
            expect(screen.getByText(/aún no tiene colaboradores externos asignados/i)).toBeInTheDocument();
        });

        await waitFor(
            () => {
                expect(documentPortfolioService.getDocentesDirectorio).toHaveBeenCalled();
            },
            { timeout: 1000 }
        );

        await act(async () => {
            await new Promise((r) => setTimeout(r, 50));
        });
        expect(screen.getByText('Sin docentes disponibles')).toBeInTheDocument();
    });
});
