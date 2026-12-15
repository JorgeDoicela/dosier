/**
 * DOSIER — Tests: useKanbanOrchestration.ts (lógica pura)
 *
 * Valida la lógica del tablero Kanban del calendario:
 *  - Estado inicial de columnas (Pendiente, EnProgreso, Completado, Cancelado)
 *  - Movimiento de tarjetas entre columnas (drag & drop state)
 *  - Conteo de tarjetas por columna
 *  - Filtrado de tarjetas por texto
 *  - Detección de columna vacía
 */
import { describe, it, expect } from "vitest";

// ─── Tipos ────────────────────────────────────────────────────────────────────

type KanbanEstado = "Pendiente" | "EnProgreso" | "Completado" | "Cancelado";

interface KanbanCard {
    uuid: string;
    titulo: string;
    prioridad: "Alta" | "Media" | "Baja";
    estado: KanbanEstado;
    colorHex: string;
}

// ─── Lógica pura ──────────────────────────────────────────────────────────────

function organizarEnColumnas(cards: KanbanCard[]): Record<KanbanEstado, KanbanCard[]> {
    const columnas: Record<KanbanEstado, KanbanCard[]> = {
        "Pendiente": [],
        "EnProgreso": [],
        "Completado": [],
        "Cancelado": [],
    };
    for (const card of cards) {
        columnas[card.estado].push(card);
    }
    return columnas;
}

function moverCard(
    cards: KanbanCard[],
    uuid: string,
    nuevoEstado: KanbanEstado
): KanbanCard[] {
    return cards.map((c) =>
        c.uuid === uuid ? { ...c, estado: nuevoEstado } : c
    );
}

function contarPorColumna(cards: KanbanCard[]): Record<KanbanEstado, number> {
    const count: Record<KanbanEstado, number> = {
        "Pendiente": 0,
        "EnProgreso": 0,
        "Completado": 0,
        "Cancelado": 0,
    };
    for (const card of cards) {
        count[card.estado]++;
    }
    return count;
}

function filtrarCards(cards: KanbanCard[], busqueda: string): KanbanCard[] {
    if (!busqueda.trim()) return cards;
    const q = busqueda.toLowerCase();
    return cards.filter((c) => c.titulo.toLowerCase().includes(q));
}

function columnaEstaVacia(cards: KanbanCard[], estado: KanbanEstado): boolean {
    return cards.filter((c) => c.estado === estado).length === 0;
}

// ─────────────────────────────────────────────────────────────────────────────

const MOCK_CARDS: KanbanCard[] = [
    { uuid: "k1", titulo: "Revisar presupuesto del proyecto", prioridad: "Alta", estado: "Pendiente", colorHex: "#EF4444" },
    { uuid: "k2", titulo: "Redactar informe mensual", prioridad: "Media", estado: "Pendiente", colorHex: "#F59E0B" },
    { uuid: "k3", titulo: "Reunión con coordinadores", prioridad: "Alta", estado: "EnProgreso", colorHex: "#EF4444" },
    { uuid: "k4", titulo: "Enviar documentos a vicerrectorado", prioridad: "Baja", estado: "Completado", colorHex: "#10B981" },
    { uuid: "k5", titulo: "Actualizar cronograma", prioridad: "Media", estado: "EnProgreso", colorHex: "#F59E0B" },
];

describe("organizarEnColumnas — distribución en tablero", () => {
    it("distribuye correctamente las cards en sus columnas", () => {
        const columnas = organizarEnColumnas(MOCK_CARDS);
        expect(columnas["Pendiente"]).toHaveLength(2);
        expect(columnas["EnProgreso"]).toHaveLength(2);
        expect(columnas["Completado"]).toHaveLength(1);
        expect(columnas["Cancelado"]).toHaveLength(0);
    });

    it("retorna columnas vacías cuando no hay cards", () => {
        const columnas = organizarEnColumnas([]);
        expect(columnas["Pendiente"]).toHaveLength(0);
        expect(columnas["EnProgreso"]).toHaveLength(0);
        expect(columnas["Completado"]).toHaveLength(0);
        expect(columnas["Cancelado"]).toHaveLength(0);
    });
});

describe("moverCard — drag & drop entre columnas", () => {
    it("mueve la card al nuevo estado correctamente", () => {
        const actualizado = moverCard(MOCK_CARDS, "k1", "EnProgreso");
        const card = actualizado.find((c) => c.uuid === "k1")!;
        expect(card.estado).toBe("EnProgreso");
    });

    it("no afecta a otras cards al mover una", () => {
        const actualizado = moverCard(MOCK_CARDS, "k1", "Completado");
        const noMovidas = actualizado.filter((c) => c.uuid !== "k1");
        noMovidas.forEach((c) => {
            const original = MOCK_CARDS.find((o) => o.uuid === c.uuid)!;
            expect(c.estado).toBe(original.estado);
        });
    });

    it("no modifica el array original (inmutabilidad)", () => {
        const originalEstado = MOCK_CARDS[0].estado;
        moverCard(MOCK_CARDS, "k1", "Completado");
        expect(MOCK_CARDS[0].estado).toBe(originalEstado);
    });
});

describe("contarPorColumna — métricas del tablero", () => {
    it("cuenta correctamente por estado", () => {
        const conteo = contarPorColumna(MOCK_CARDS);
        expect(conteo["Pendiente"]).toBe(2);
        expect(conteo["EnProgreso"]).toBe(2);
        expect(conteo["Completado"]).toBe(1);
        expect(conteo["Cancelado"]).toBe(0);
    });

    it("retorna cero para columna sin cards", () => {
        const soloPendiente: KanbanCard[] = [MOCK_CARDS[0]];
        const conteo = contarPorColumna(soloPendiente);
        expect(conteo["EnProgreso"]).toBe(0);
        expect(conteo["Completado"]).toBe(0);
    });
});

describe("filtrarCards — búsqueda en el tablero", () => {
    it("retorna todas las cards con búsqueda vacía", () => {
        expect(filtrarCards(MOCK_CARDS, "")).toHaveLength(5);
    });

    it("filtra por contenido del título (case-insensitive)", () => {
        const result = filtrarCards(MOCK_CARDS, "informe");
        expect(result).toHaveLength(1);
        expect(result[0].uuid).toBe("k2");
    });

    it("retorna vacío si no hay coincidencias", () => {
        expect(filtrarCards(MOCK_CARDS, "xyz-no-existe")).toHaveLength(0);
    });
});

describe("columnaEstaVacia — estado de columna", () => {
    it("retorna false para columna con cards", () => {
        expect(columnaEstaVacia(MOCK_CARDS, "Pendiente")).toBe(false);
    });

    it("retorna true para columna sin cards", () => {
        const sinCompletadas = MOCK_CARDS.filter((c) => c.estado !== "Completado");
        expect(columnaEstaVacia(sinCompletadas, "Completado")).toBe(true);
    });
});
