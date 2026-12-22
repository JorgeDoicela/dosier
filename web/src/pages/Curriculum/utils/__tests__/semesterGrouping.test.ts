import { describe, it, expect } from 'vitest';
import {
    normalizeSemesterInfo,
    extractSemesterOptions,
    groupItemsBySemester,
    matchesSemesterFilter,
} from '../semesterGrouping';

describe('semesterGrouping', () => {
    it('normaliza nombres ordinales de SIGAFI al formato canónico ordenable', () => {
        expect(normalizeSemesterInfo('PRIMERO')).toEqual({
            order: 1,
            key: '1',
            label: 'Primer Semestre',
            shortLabel: '1.º Semestre',
            badgeNumber: '01',
        });
        expect(normalizeSemesterInfo('SEGUNDO')).toMatchObject({ order: 2, key: '2', label: 'Segundo Semestre', badgeNumber: '02' });
        expect(normalizeSemesterInfo('TERCERO')).toMatchObject({ order: 3, key: '3', label: 'Tercer Semestre', badgeNumber: '03' });
        expect(normalizeSemesterInfo('CUARTO')).toMatchObject({ order: 4, key: '4', label: 'Cuarto Semestre', badgeNumber: '04' });
        expect(normalizeSemesterInfo('QUINTO')).toMatchObject({ order: 5, key: '5', label: 'Quinto Semestre', badgeNumber: '05' });
        expect(normalizeSemesterInfo('SEXTO')).toMatchObject({ order: 6, key: '6', label: 'Sexto Semestre', badgeNumber: '06' });
    });

    it('soporta formatos alternativos (dígitos, romanos, nivelación y fallback por idNivel)', () => {
        expect(normalizeSemesterInfo('1ro')).toMatchObject({ order: 1, key: '1', label: 'Primer Semestre' });
        expect(normalizeSemesterInfo('Nivel 3')).toMatchObject({ order: 3, key: '3', label: 'Tercer Semestre' });
        expect(normalizeSemesterInfo('IV Semestre')).toMatchObject({ order: 4, key: '4', label: 'Cuarto Semestre' });
        expect(normalizeSemesterInfo('NIVELACIÓN')).toMatchObject({ order: 0, key: '0', label: 'Nivelación', badgeNumber: '00' });
        expect(normalizeSemesterInfo(undefined, 2)).toMatchObject({ order: 2, key: '2', label: 'Segundo Semestre' });
        expect(normalizeSemesterInfo(undefined, undefined)).toMatchObject({ order: 999, key: 'sin_semestre', label: 'Sin semestre asignado' });
    });

    it('agrupa elementos en orden curricular ascendente preservando el orden interno de cada grupo', () => {
        const items = [
            { id: 1, nombre: 'SGBD II', nivel: 'TERCERO' },
            { id: 2, nombre: 'MATEMATICAS', nivel: 'PRIMERO' },
            { id: 3, nombre: 'PAIT', nivel: 'CUARTO' },
            { id: 4, nombre: 'FUNDAMENTOS', nivel: 'PRIMERO' },
            { id: 5, nombre: 'POO', nivel: 'SEGUNDO' },
            { id: 6, nombre: 'TALLER', nivel: undefined },
        ];

        const groups = groupItemsBySemester(items, (i) => ({ raw: i.nivel }));
        expect(groups.map((g) => g.key)).toEqual(['1', '2', '3', '4', 'sin_semestre']);
        expect(groups[0].items.map((i) => i.nombre)).toEqual(['MATEMATICAS', 'FUNDAMENTOS']);
        expect(groups[1].items.map((i) => i.nombre)).toEqual(['POO']);
        expect(groups[2].items.map((i) => i.nombre)).toEqual(['SGBD II']);
        expect(groups[3].items.map((i) => i.nombre)).toEqual(['PAIT']);
        expect(groups[4].items.map((i) => i.nombre)).toEqual(['TALLER']);
    });

    it('extrae opciones únicas de semestre ordenadas con conteo exacto y filtra correctamente', () => {
        const items = [
            { nivel: 'TERCERO' },
            { nivel: 'PRIMERO' },
            { nivel: 'PRIMERO' },
            { nivel: 'SEGUNDO' },
        ];

        const options = extractSemesterOptions(items, (i) => ({ raw: i.nivel }));
        expect(options).toEqual([
            { value: '1', label: 'Primer Semestre', shortLabel: '1.º Semestre', order: 1, count: 2 },
            { value: '2', label: 'Segundo Semestre', shortLabel: '2.º Semestre', order: 2, count: 1 },
            { value: '3', label: 'Tercer Semestre', shortLabel: '3.º Semestre', order: 3, count: 1 },
        ]);

        expect(matchesSemesterFilter('todos', 'TERCERO')).toBe(true);
        expect(matchesSemesterFilter('1', 'PRIMERO')).toBe(true);
        expect(matchesSemesterFilter('1', 'SEGUNDO')).toBe(false);
    });

    it('normaliza etiquetas personalizadas no canónicas con TitleCase y las ordena alfabéticamente al empatar order', () => {
        expect(normalizeSemesterInfo('  MODULO ESPECIAL  ')).toEqual({
            key: 'modulo_especial',
            label: 'Modulo Especial',
            shortLabel: 'Modulo Especial',
            badgeNumber: '--',
            order: 90,
        });

        const customItems = [
            { id: 1, nivel: 'ZONA PRACTICA' },
            { id: 2, nivel: 'AULA ABIERTA' },
            { id: 3, nivel: 'PRIMERO' },
        ];

        const options = extractSemesterOptions(customItems, (i) => ({ raw: i.nivel }));
        expect(options.map((o) => o.label)).toEqual(['Primer Semestre', 'Aula Abierta', 'Zona Practica']);

        const groups = groupItemsBySemester(customItems, (i) => ({ raw: i.nivel }));
        expect(groups.map((g) => g.label)).toEqual(['Primer Semestre', 'Aula Abierta', 'Zona Practica']);
    });
});
