import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SurfaceCard } from '../SurfaceCard';
import { PageContainer } from '../PageContainer';

describe('SurfaceCard', () => {
    it('renderiza el estándar unificado de borde, radio y superficie sólida por defecto', () => {
        render(<SurfaceCard data-testid="card">Contenido</SurfaceCard>);
        const el = screen.getByTestId('card');
        expect(el.className).toContain('rounded-xl');
        expect(el.className).toContain('border');
        expect(el.className).toContain('border-slate-200');
        expect(el.className).toContain('dark:border-zinc-800');
        expect(el.className).toContain('bg-white');
        expect(el.className).toContain('dark:bg-zinc-950');
    });

    it('soporta variantes dashed y divided', () => {
        render(
            <SurfaceCard data-testid="card" variant="dashed" divided padding="none">
                <div>Fila 1</div>
                <div>Fila 2</div>
            </SurfaceCard>
        );
        const el = screen.getByTestId('card');
        expect(el.className).toContain('border-dashed');
        expect(el.className).toContain('divide-y');
    });

    it('soporta modo interactivo con accesibilidad por teclado (Enter y Space)', () => {
        const onClick = vi.fn();
        render(
            <SurfaceCard interactive onClick={onClick}>
                Tarjeta interactiva
            </SurfaceCard>
        );
        const card = screen.getByRole('button', { name: 'Tarjeta interactiva' });
        expect(card.getAttribute('tabindex')).toBe('0');

        fireEvent.click(card);
        fireEvent.keyDown(card, { key: 'Enter' });
        fireEvent.keyDown(card, { key: ' ' });
        expect(onClick).toHaveBeenCalledTimes(3);
    });
});

describe('PageContainer', () => {
    it('aplica el ancho máximo estándar 1560px y el lienzo institucional', () => {
        const { container } = render(
            <PageContainer>
                <div>Contenido de página</div>
            </PageContainer>
        );
        const main = container.querySelector('main');
        expect(main).not.toBeNull();
        expect(main?.className).toContain('bg-[#f8fafc]');
        expect(main?.className).toContain('dark:bg-[#0b0d11]');
        const inner = main?.firstElementChild;
        expect(inner?.className).toContain('max-w-[1560px]');
        expect(inner?.className).toContain('mx-auto');
    });

    it('soporta modo fullHeight manteniendo el mismo ancho estándar', () => {
        const { container } = render(
            <PageContainer fullHeight>
                <div>Calendario</div>
            </PageContainer>
        );
        const main = container.querySelector('main');
        expect(main?.className).toContain('h-[calc(100vh-56px)]');
        expect(main?.firstElementChild?.className).toContain('max-w-[1560px]');
    });
});
