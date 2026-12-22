import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PageBreadcrumb } from '../PageBreadcrumb';

const renderWithRouter = (ui: React.ReactElement) =>
    render(<MemoryRouter>{ui}</MemoryRouter>);

describe('PageBreadcrumb', () => {
    it('renderiza la ruta jerárquica semántica con botón de retorno automático y aria-current="page"', () => {
        renderWithRouter(
            <PageBreadcrumb
                items={[
                    { label: 'Asistencia', to: '/solicitudes' },
                    { label: 'Buzón de Incidencias' },
                ]}
            />
        );

        const nav = screen.getByRole('navigation', { name: 'Ruta de navegación' });
        expect(nav).toBeTruthy();

        const backLink = screen.getByRole('link', { name: 'Volver a Asistencia' });
        expect(backLink.getAttribute('href')).toBe('/solicitudes');

        const parentLink = screen.getByRole('link', { name: 'Asistencia' });
        expect(parentLink.getAttribute('href')).toBe('/solicitudes');

        const current = screen.getByText('Buzón de Incidencias');
        expect(current.getAttribute('aria-current')).toBe('page');
    });

    it('soporta múltiples niveles y enlaza el botón de retorno al ancestro navegable más cercano', () => {
        renderWithRouter(
            <PageBreadcrumb
                items={[
                    { label: 'Portafolio Docente', to: '/documentacion/mis-proyectos' },
                    { label: 'Expediente', to: '/documentacion/expediente/42' },
                    { label: 'PEA-2026-001', mono: true },
                ]}
            />
        );

        const backLink = screen.getByRole('link', { name: 'Volver a Expediente' });
        expect(backLink.getAttribute('href')).toBe('/documentacion/expediente/42');

        const current = screen.getByText('PEA-2026-001');
        expect(current.getAttribute('aria-current')).toBe('page');
        expect(current.className).toContain('font-mono');
    });

    it('soporta onBack y nodos con onClick renderizando botones accesibles', () => {
        const handleBack = vi.fn();
        const handleParentClick = vi.fn();

        renderWithRouter(
            <PageBreadcrumb
                onBack={handleBack}
                backLabel="Volver a Portafolio Docente"
                items={[
                    { label: 'Portafolio Docente', onClick: handleParentClick },
                    { label: 'Programación Orientada a Objetos' },
                ]}
            />
        );

        const backBtn = screen.getByRole('button', { name: 'Volver a Portafolio Docente' });
        fireEvent.click(backBtn);
        expect(handleBack).toHaveBeenCalledTimes(1);

        const parentBtn = screen.getByRole('button', { name: 'Portafolio Docente' });
        fireEvent.click(parentBtn);
        expect(handleParentClick).toHaveBeenCalledTimes(1);
    });

    it('oculta el botón de retorno cuando showBackButton es false', () => {
        renderWithRouter(
            <PageBreadcrumb
                showBackButton={false}
                items={[
                    { label: 'Registro de Auditoría', to: '/auditoria' },
                    { label: 'Panel LOPDP' },
                ]}
            />
        );

        expect(screen.queryByRole('link', { name: /Volver a/i })).toBeNull();
        expect(screen.getByRole('link', { name: 'Registro de Auditoría' })).toBeTruthy();
        expect(screen.getByText('Panel LOPDP').getAttribute('aria-current')).toBe('page');
    });

    it('aplica la escala visual correspondiente según size (md por defecto vs sm)', () => {
        const { rerender } = renderWithRouter(
            <PageBreadcrumb
                items={[
                    { label: 'Asistencia', to: '/solicitudes' },
                    { label: 'Buzón de Incidencias' },
                ]}
            />
        );

        let nav = screen.getByRole('navigation', { name: 'Ruta de navegación' });
        expect(nav.className).toContain('text-sm');
        expect(nav.className).toContain('sm:text-[15px]');

        rerender(
            <MemoryRouter>
                <PageBreadcrumb
                    size="sm"
                    items={[
                        { label: 'Portafolio Docente', to: '/documentacion/mis-proyectos' },
                        { label: 'PEA-001', mono: true },
                    ]}
                />
            </MemoryRouter>
        );

        nav = screen.getByRole('navigation', { name: 'Ruta de navegación' });
        expect(nav.className).toContain('text-[13px]');
        expect(nav.className).toContain('sm:text-sm');
    });

    it('retorna null si la lista de items está vacía', () => {
        const { container } = renderWithRouter(<PageBreadcrumb items={[]} />);
        expect(container.innerHTML).toBe('');
    });
});
