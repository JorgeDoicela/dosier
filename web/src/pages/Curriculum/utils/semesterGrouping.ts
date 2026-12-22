export interface SemesterInfo {
    key: string;
    label: string;
    shortLabel: string;
    badgeNumber: string;
    order: number;
}

export interface SemesterOption {
    value: string;
    label: string;
    shortLabel: string;
    order: number;
    count: number;
}

export interface SemesterGroup<T> {
    key: string;
    label: string;
    shortLabel: string;
    badgeNumber: string;
    order: number;
    items: T[];
}

export interface SemesterSource {
    raw?: string | null;
    idNivel?: number | null;
}

interface CanonicalSemester {
    order: number;
    key: string;
    label: string;
    shortLabel: string;
    badgeNumber: string;
}

const CANONICAL_BY_ORDER: Record<number, CanonicalSemester> = {
    0: {
        order: 0,
        key: '0',
        label: 'Nivelación',
        shortLabel: 'Nivelación',
        badgeNumber: '00',
    },
    1: {
        order: 1,
        key: '1',
        label: 'Primer Semestre',
        shortLabel: '1.º Semestre',
        badgeNumber: '01',
    },
    2: {
        order: 2,
        key: '2',
        label: 'Segundo Semestre',
        shortLabel: '2.º Semestre',
        badgeNumber: '02',
    },
    3: {
        order: 3,
        key: '3',
        label: 'Tercer Semestre',
        shortLabel: '3.º Semestre',
        badgeNumber: '03',
    },
    4: {
        order: 4,
        key: '4',
        label: 'Cuarto Semestre',
        shortLabel: '4.º Semestre',
        badgeNumber: '04',
    },
    5: {
        order: 5,
        key: '5',
        label: 'Quinto Semestre',
        shortLabel: '5.º Semestre',
        badgeNumber: '05',
    },
    6: {
        order: 6,
        key: '6',
        label: 'Sexto Semestre',
        shortLabel: '6.º Semestre',
        badgeNumber: '06',
    },
    7: {
        order: 7,
        key: '7',
        label: 'Séptimo Semestre',
        shortLabel: '7.º Semestre',
        badgeNumber: '07',
    },
    8: {
        order: 8,
        key: '8',
        label: 'Octavo Semestre',
        shortLabel: '8.º Semestre',
        badgeNumber: '08',
    },
    9: {
        order: 9,
        key: '9',
        label: 'Noveno Semestre',
        shortLabel: '9.º Semestre',
        badgeNumber: '09',
    },
    10: {
        order: 10,
        key: '10',
        label: 'Décimo Semestre',
        shortLabel: '10.º Semestre',
        badgeNumber: '10',
    },
};

const SIN_SEMESTRE: SemesterInfo = {
    key: 'sin_semestre',
    label: 'Sin semestre asignado',
    shortLabel: 'Sin semestre',
    badgeNumber: '--',
    order: 999,
};

const stripAccents = (value: string): string =>
    value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const toTitleCase = (value: string): string =>
    value
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');

const parseSemesterOrder = (raw?: string | null): number | null => {
    if (!raw || !raw.trim()) return null;

    const normalized = stripAccents(raw.trim()).toUpperCase();

    if (normalized.includes('NIVELACION') || normalized.includes('PROPEDEUTIC')) {
        return 0;
    }

    // Nombres ordinales en español (ordenados para evitar falsos positivos parciales)
    if (/\bDECIMO\b|\bDECIMA\b/.test(normalized)) return 10;
    if (/\bNOVENO\b|\bNOVENA\b/.test(normalized)) return 9;
    if (/\bOCTAVO\b|\bOCTAVA\b/.test(normalized)) return 8;
    if (/\bSEPTIMO\b|\bSEPTIMA\b/.test(normalized)) return 7;
    if (/\bSEXTO\b|\bSEXTA\b/.test(normalized)) return 6;
    if (/\bQUINTO\b|\bQUINTA\b/.test(normalized)) return 5;
    if (/\bCUARTO\b|\bCUARTA\b/.test(normalized)) return 4;
    if (/\bTERCERO\b|\bTERCER\b|\bTERCERA\b/.test(normalized)) return 3;
    if (/\bSEGUNDO\b|\bSEGUNDA\b/.test(normalized)) return 2;
    if (/\bPRIMERO\b|\bPRIMER\b|\bPRIMERA\b/.test(normalized)) return 1;

    // Dígitos explícitos (ej. "1", "1ro", "2do Semestre", "Nivel 3", "4.º")
    const digitMatch = normalized.match(/\b(10|[1-9])\b|(10|[1-9])(?=\s*(?:RO|DO|TO|MO|VO|NO|ER|RA|DA|TA|º|°|\.|SEMESTRE|NIVEL|CICLO))/);
    if (digitMatch) {
        const parsed = Number(digitMatch[1] ?? digitMatch[2]);
        if (parsed >= 1 && parsed <= 10) return parsed;
    }

    // Números romanos aislados (I..X)
    const romanMap: Record<string, number> = {
        I: 1,
        II: 2,
        III: 3,
        IV: 4,
        V: 5,
        VI: 6,
        VII: 7,
        VIII: 8,
        IX: 9,
        X: 10,
    };
    const tokens = normalized.replace(/[^A-Z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    for (const token of tokens) {
        if (romanMap[token] !== undefined) {
            return romanMap[token];
        }
    }

    return null;
};

/**
 * Normaliza un semestre/nivel proveniente de SIGAFI o de los DTOs del PEA
 * en un descriptor canónico ordenable del 1.º al 10.º semestre.
 */
export const normalizeSemesterInfo = (
    raw?: string | null,
    idNivel?: number | null
): SemesterInfo => {
    const orderFromText = parseSemesterOrder(raw);
    if (orderFromText !== null && CANONICAL_BY_ORDER[orderFromText]) {
        return CANONICAL_BY_ORDER[orderFromText];
    }

    if (raw && raw.trim()) {
        const clean = raw.trim();
        const key = stripAccents(clean).toLowerCase().replace(/\s+/g, '_');
        return {
            key,
            label: toTitleCase(clean),
            shortLabel: toTitleCase(clean),
            badgeNumber: '--',
            order: 90,
        };
    }

    if (typeof idNivel === 'number' && idNivel >= 1 && idNivel <= 10 && CANONICAL_BY_ORDER[idNivel]) {
        return CANONICAL_BY_ORDER[idNivel];
    }

    return SIN_SEMESTRE;
};

/**
 * Extrae las opciones únicas de semestre disponibles en un conjunto de asignaturas/PEAs,
 * ordenadas cronológicamente (Nivelación, 1.º, 2.º, 3.º...).
 */
export const extractSemesterOptions = <T,>(
    items: T[],
    getSource: (item: T) => SemesterSource
): SemesterOption[] => {
    const map = new Map<string, SemesterOption>();

    for (const item of items) {
        const { raw, idNivel } = getSource(item);
        const info = normalizeSemesterInfo(raw, idNivel);
        const existing = map.get(info.key);
        if (existing) {
            existing.count += 1;
        } else {
            map.set(info.key, {
                value: info.key,
                label: info.label,
                shortLabel: info.shortLabel,
                order: info.order,
                count: 1,
            });
        }
    }

    return Array.from(map.values()).sort((a, b) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.label.localeCompare(b.label, 'es');
    });
};

/**
 * Agrupa asignaturas/PEAs en bloques verticales por semestre en orden curricular ascendente,
 * preservando el orden relativo de los elementos dentro de cada semestre.
 */
export const groupItemsBySemester = <T,>(
    items: T[],
    getSource: (item: T) => SemesterSource
): SemesterGroup<T>[] => {
    const map = new Map<string, SemesterGroup<T>>();

    for (const item of items) {
        const { raw, idNivel } = getSource(item);
        const info = normalizeSemesterInfo(raw, idNivel);
        const existing = map.get(info.key);
        if (existing) {
            existing.items.push(item);
        } else {
            map.set(info.key, {
                key: info.key,
                label: info.label,
                shortLabel: info.shortLabel,
                badgeNumber: info.badgeNumber,
                order: info.order,
                items: [item],
            });
        }
    }

    return Array.from(map.values()).sort((a, b) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.label.localeCompare(b.label, 'es');
    });
};

/**
 * Verifica si un item pertenece a la clave de semestre seleccionada en el filtro.
 */
export const matchesSemesterFilter = (
    selectedSemester: string,
    raw?: string | null,
    idNivel?: number | null
): boolean => {
    if (!selectedSemester || selectedSemester === 'todos') return true;
    const info = normalizeSemesterInfo(raw, idNivel);
    return info.key === selectedSemester;
};
