import { useCallback, useEffect, useMemo, useState } from 'react';

export interface UseBatchSelectionOptions {
    visibleUuids: string[];
    totalMatchingCount: number;
    filterKey: string;
}

export const useBatchSelection = ({
    visibleUuids,
    totalMatchingCount,
    filterKey
}: UseBatchSelectionOptions) => {
    const [selectedUuids, setSelectedUuids] = useState<Set<string>>(() => new Set());
    const [allMatchingFilter, setAllMatchingFilter] = useState(false);

    // Reiniciar selección cuando cambian los filtros activos
    useEffect(() => {
        setSelectedUuids(new Set());
        setAllMatchingFilter(false);
    }, [filterKey]);

    const toggleOne = useCallback((uuid: string) => {
        if (!uuid) return;
        setAllMatchingFilter(false);
        setSelectedUuids(prev => {
            const next = new Set(prev);
            if (next.has(uuid)) next.delete(uuid);
            else next.add(uuid);
            return next;
        });
    }, []);

    const isAllVisibleSelected = useMemo(() => {
        if (allMatchingFilter && totalMatchingCount > 0) return true;
        if (visibleUuids.length === 0) return false;
        return visibleUuids.every(u => selectedUuids.has(u));
    }, [allMatchingFilter, totalMatchingCount, visibleUuids, selectedUuids]);

    const toggleAllVisible = useCallback(() => {
        if (isAllVisibleSelected) {
            setSelectedUuids(new Set());
            setAllMatchingFilter(false);
            return;
        }
        setAllMatchingFilter(false);
        setSelectedUuids(new Set(visibleUuids.filter(Boolean)));
    }, [isAllVisibleSelected, visibleUuids]);

    const selectAllMatching = useCallback(() => {
        setAllMatchingFilter(true);
        setSelectedUuids(new Set(visibleUuids.filter(Boolean)));
    }, [visibleUuids]);

    const clearSelection = useCallback(() => {
        setSelectedUuids(new Set());
        setAllMatchingFilter(false);
    }, []);

    const effectiveCount = allMatchingFilter ? totalMatchingCount : selectedUuids.size;

    return {
        selectedUuids,
        selectedUuidList: useMemo(() => Array.from(selectedUuids), [selectedUuids]),
        allMatchingFilter,
        isAllVisibleSelected,
        effectiveCount,
        isSelected: (uuid: string) => allMatchingFilter || selectedUuids.has(uuid),
        toggleOne,
        toggleAllVisible,
        selectAllMatching,
        clearSelection
    };
};
