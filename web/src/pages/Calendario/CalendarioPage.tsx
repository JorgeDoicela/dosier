import React, { useEffect, useRef } from 'react';
import { Calendar } from 'lucide-react';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import 'react-big-calendar/lib/addons/dragAndDrop/styles.css';
import './CalendarioPage.css';
import { PageHeader } from '../../components/Common/PageHeader';
import { PageContainer } from '../../components/Common/PageContainer';

import { CalendarioSidebar } from './components/CalendarioSidebar';
import { CalendarioHeader } from './components/CalendarioHeader';
import { CalendarView } from './components/CalendarView';
import { KanbanView } from './components/KanbanView';
import { EventoFormDrawer } from './components/EventoFormDrawer';
import { EventoDetailDrawer } from './components/EventoDetailDrawer';
import { EventoAlcanceMenu } from './components/EventoAlcanceMenu';

import { useCalendarioEvents } from './hooks/useCalendarioEvents';
import { useKanbanOrchestration } from './hooks/useKanbanOrchestration';

export const CalendarioPage: React.FC = () => {
    const {
        loading,
        eventos,
        setEventos,
        currentDate,
        view,
        setView,
        filteredEventos,
        calendarVisibleEventos,
        showPeaActivity,
        setShowPeaActivity,
        peaActivityCount,
        proximosEventos,
        selectedEvent,
        setSelectedEvent,
        isFormOpen,
        setIsFormOpen,
        isEditing,
        formTitulo,
        setFormTitulo,
        formDescripcion,
        setFormDescripcion,
        formTipo,
        setFormTipo,
        formColorHex,
        setFormColorHex,
        formFechaInicio,
        setFormFechaInicio,
        formFechaFin,
        setFormFechaFin,
        formPrioridad,
        setFormPrioridad,
        formEstado,
        setFormEstado,
        formAlertaDias,
        setFormAlertaDias,
        formRecurrenciaAnual,
        setFormRecurrenciaAnual,
        formEsPrivado,
        setFormEsPrivado,
        formEsNormativo,
        setFormEsNormativo,
        formRolesVisibles,
        setFormRolesVisibles,
        formAlcance,
        aplicarAlcanceDefaults,
        formIdCarrera,
        setFormIdCarrera,
        formCodigoPlantilla,
        setFormCodigoPlantilla,
        formDestinatarioCarreras,
        setFormDestinatarioCarreras,
        formDestinatarioDocentes,
        setFormDestinatarioDocentes,
        formParentContext,
        carrerasUsuario,
        plantillasCatalogo,
        docentesCatalogo,
        selectedCarreraId,
        setSelectedCarreraId,
        selectedPlantillaCode,
        setSelectedPlantillaCode,
        canPublishInstituto,
        canCreateCoordinacion,
        canAssignDocentes,
        slotMenuState,
        closeSlotMenu,
        handleSelectSlotAlcance,
        handleNewEventClick,
        handleOpenDesglose,
        handleSelectSlot,
        handleEditEventClick,
        handleSaveEvent,
        handleDeleteEvent,
        handleQuickComplete,
        handleEventDrop,
        handleEventResize,
        fetchEventos,
        handleNavigate,
        handleSelectEvent,
        handleGoToEventAction,
        eventStyleGetter,
        isDraggable,
        handleNavigateClick,
        getLabelFecha,
    } = useCalendarioEvents();

    const {
        viewMode,
        setViewMode,
        draggingUuid,
        dragOverColumn,
        setDragOverColumn,
        handleDragStart,
        handleGlobalDragEnd,
        handleDragOver,
        handleDrop,
    } = useKanbanOrchestration({
        eventos,
        setEventos,
        fetchEventos,
        currentDate,
    });

    const slotMenuRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!slotMenuState) return;
        const handleOutside = (e: MouseEvent) => {
            if (slotMenuRef.current && !slotMenuRef.current.contains(e.target as Node)) {
                closeSlotMenu();
            }
        };
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') closeSlotMenu();
        };
        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('keydown', handleKey);
        return () => {
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('keydown', handleKey);
        };
    }, [slotMenuState, closeSlotMenu]);

    return (
        <PageContainer fullHeight>
            <PageHeader
                kicker="Planificación Académica y Documental"
                icon={Calendar}
                title="Calendario Académico y Planificación Documental"
                description="Planificación en cascada de documentos institucionales, plazos normativos y actividades por carrera."
                className="mb-0"
            />

            {/* Contenedor principal */}
            <div className="flex flex-1 gap-6 min-h-0 overflow-hidden">
                <CalendarioSidebar
                    proximosEventos={proximosEventos}
                    setSelectedEvent={setSelectedEvent}
                />

                <div className={`calendario-main ${loading ? 'calendario-loading' : ''}`}>
                    <CalendarioHeader
                        viewMode={viewMode}
                        setViewMode={setViewMode}
                        view={view}
                        setView={setView}
                        handleNavigateClick={handleNavigateClick}
                        getLabelFecha={getLabelFecha}
                        handleNewEventClick={handleNewEventClick}
                        carrerasUsuario={carrerasUsuario}
                        selectedCarreraId={selectedCarreraId}
                        setSelectedCarreraId={setSelectedCarreraId}
                        plantillasCatalogo={plantillasCatalogo}
                        selectedPlantillaCode={selectedPlantillaCode}
                        setSelectedPlantillaCode={setSelectedPlantillaCode}
                        canPublishInstituto={canPublishInstituto}
                        canCreateCoordinacion={canCreateCoordinacion}
                        canAssignDocentes={canAssignDocentes}
                        showPeaActivity={showPeaActivity}
                        setShowPeaActivity={setShowPeaActivity}
                        peaActivityCount={peaActivityCount}
                    />

                    {viewMode === 'calendar' ? (
                        <CalendarView
                            view={view}
                            setView={setView}
                            currentDate={currentDate}
                            filteredEventos={calendarVisibleEventos}
                            handleSelectEvent={handleSelectEvent}
                            handleSelectSlot={handleSelectSlot}
                            handleNavigate={handleNavigate}
                            eventStyleGetter={eventStyleGetter}
                            handleEventDrop={handleEventDrop}
                            handleEventResize={handleEventResize}
                            isDraggable={isDraggable}
                            selectedSlotRange={slotMenuState ? { fechaInicio: slotMenuState.fechaInicio, fechaFin: slotMenuState.fechaFin } : null}
                        />
                    ) : (
                        <KanbanView
                            filteredEventos={filteredEventos}
                            dragOverColumn={dragOverColumn}
                            draggingUuid={draggingUuid}
                            handleDragOver={handleDragOver}
                            setDragOverColumn={setDragOverColumn}
                            handleDrop={handleDrop}
                            handleDragStart={handleDragStart}
                            handleGlobalDragEnd={handleGlobalDragEnd}
                            setSelectedEvent={setSelectedEvent}
                            handleQuickComplete={handleQuickComplete}
                            handleEditEventClick={handleEditEventClick}
                            handleDeleteEvent={handleDeleteEvent}
                            handleGoToEventAction={handleGoToEventAction}
                            hasCarreras={carrerasUsuario.length > 0}
                            canCreateCoordinacion={canCreateCoordinacion}
                            canPublishInstituto={canPublishInstituto}
                        />
                    )}
                </div>
            </div>

            {/* Event Detail Drawer */}
            <EventoDetailDrawer
                selectedEvent={selectedEvent}
                onClose={() => setSelectedEvent(null)}
                handleQuickComplete={handleQuickComplete}
                handleEditEventClick={handleEditEventClick}
                handleDeleteEvent={handleDeleteEvent}
                handleGoToEventAction={handleGoToEventAction}
                handleOpenDesglose={handleOpenDesglose}
            />

            {/* Event Form Drawer */}
            <EventoFormDrawer
                isOpen={isFormOpen}
                onClose={() => setIsFormOpen(false)}
                isEditing={isEditing}
                handleSaveEvent={handleSaveEvent}
                formTitulo={formTitulo}
                setFormTitulo={setFormTitulo}
                formDescripcion={formDescripcion}
                setFormDescripcion={setFormDescripcion}
                formTipo={formTipo}
                setFormTipo={setFormTipo}
                formColorHex={formColorHex}
                setFormColorHex={setFormColorHex}
                formFechaInicio={formFechaInicio}
                setFormFechaInicio={setFormFechaInicio}
                formFechaFin={formFechaFin}
                setFormFechaFin={setFormFechaFin}
                formPrioridad={formPrioridad}
                setFormPrioridad={setFormPrioridad}
                formEstado={formEstado}
                setFormEstado={setFormEstado}
                formAlertaDias={formAlertaDias}
                setFormAlertaDias={setFormAlertaDias}
                formRecurrenciaAnual={formRecurrenciaAnual}
                setFormRecurrenciaAnual={setFormRecurrenciaAnual}
                formEsPrivado={formEsPrivado}
                setFormEsPrivado={setFormEsPrivado}
                formEsNormativo={formEsNormativo}
                setFormEsNormativo={setFormEsNormativo}
                formRolesVisibles={formRolesVisibles}
                setFormRolesVisibles={setFormRolesVisibles}
                formAlcance={formAlcance}
                aplicarAlcanceDefaults={aplicarAlcanceDefaults}
                formIdCarrera={formIdCarrera}
                setFormIdCarrera={setFormIdCarrera}
                formCodigoPlantilla={formCodigoPlantilla}
                setFormCodigoPlantilla={setFormCodigoPlantilla}
                formDestinatarioCarreras={formDestinatarioCarreras}
                setFormDestinatarioCarreras={setFormDestinatarioCarreras}
                formDestinatarioDocentes={formDestinatarioDocentes}
                setFormDestinatarioDocentes={setFormDestinatarioDocentes}
                formParentContext={formParentContext}
                carrerasUsuario={carrerasUsuario}
                plantillasCatalogo={plantillasCatalogo}
                docentesCatalogo={docentesCatalogo}
                canPublishInstituto={canPublishInstituto}
                canCreateCoordinacion={canCreateCoordinacion}
                canAssignDocentes={canAssignDocentes}
            />

            {/* Menú contextual de alcance al presionar un día del calendario */}
            {slotMenuState && (
                <div
                    ref={slotMenuRef}
                    style={{ position: 'fixed', top: slotMenuState.y, left: slotMenuState.x, zIndex: 60 }}
                >
                    <EventoAlcanceMenu
                        showCarrera={carrerasUsuario.length > 0}
                        canCreateCoordinacion={canCreateCoordinacion}
                        canPublishInstituto={canPublishInstituto}
                        canAssignDocentes={canAssignDocentes}
                        onSelect={handleSelectSlotAlcance}
                    />
                </div>
            )}
        </PageContainer>
    );
};
