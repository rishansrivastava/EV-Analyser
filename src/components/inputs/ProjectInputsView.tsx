import React, { useState } from 'react';
import { ChassisParameters, ComponentLoad, CalculationResults } from '../../types/chassis';
import { ChassisParametersForm } from './ChassisParametersForm';
import { AppliedLoadsTable } from './AppliedLoadsTable';
import { InputSummary } from './InputSummary';
import { ChassisCADWorkspace3D } from './ChassisCADWorkspace3D';
import { validateChassisParameters, validateComponentMatrix } from '../../physics/validator';
import type { SaveStatus } from '../layout/Sidebar';
import { Play, Save } from 'lucide-react';

interface ProjectInputsViewProps {
  chassis: ChassisParameters;
  components: ComponentLoad[];
  results: CalculationResults;
  onUpdateChassis: (updated: ChassisParameters) => void;
  onUpdateComponent: (id: string, updated: Partial<ComponentLoad>) => void;
  onAddComponent: () => void;
  onRemoveComponent: (id: string) => void;
  onNavigateToSimulation: () => void;
  saveStatus?: SaveStatus;
  saveError?: string | null;
  onSaveInputs?: () => void;
}

export const ProjectInputsView: React.FC<ProjectInputsViewProps> = ({
  chassis,
  components,
  results,
  onUpdateChassis,
  onUpdateComponent,
  onAddComponent,
  onRemoveComponent,
  onNavigateToSimulation,
  saveStatus = 'saved',
  saveError,
  onSaveInputs,
}) => {
  const [validationError, setValidationError] = useState<string | undefined>(undefined);
  const [selectedComponentId, setSelectedComponentId] = useState<string | null>(null);

  const handleRunAnalysis = () => {
    const chassisVal = validateChassisParameters(chassis);
    if (!chassisVal.isValid) {
      const firstErrKey = Object.keys(chassisVal.errors)[0];
      setValidationError(`Chassis Geometry Error: ${chassisVal.errors[firstErrKey]}`);
      return;
    }

    const compVal = validateComponentMatrix(components);
    if (!compVal.isValid) {
      setValidationError(`Load Matrix Error: ${compVal.error}`);
      return;
    }

    if (!results.equilibrium.isValid && results.equilibrium.warningMessage) {
      setValidationError(results.equilibrium.warningMessage);
      return;
    }

    setValidationError(undefined);
    onNavigateToSimulation();
  };

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* View Header Banner */}
      <div className="flex flex-wrap justify-between items-center bg-surface-container-low p-6 rounded-xl border border-outline-variant/30 shadow-xl gap-4">
        <div>
          <h1 className="text-xl font-mono font-bold text-on-surface">Project Inputs &amp; Configuration</h1>
          <p className="text-xs font-sans text-on-surface-variant mt-1">
            Specify chassis boundary geometry parameters and component mass matrix.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {onSaveInputs && (
            <button
              type="button"
              onClick={onSaveInputs}
              disabled={saveStatus === 'saving'}
              className="bg-surface-container-high hover:bg-surface-bright text-secondary-fixed px-4 py-3 rounded-lg font-mono font-semibold text-xs border border-outline-variant/40 flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>
                {saveStatus === 'saving'
                  ? 'SAVING...'
                  : saveStatus === 'unsaved'
                  ? 'SAVE INPUTS'
                  : 'SAVED'}
              </span>
            </button>
          )}
          <button
            onClick={handleRunAnalysis}
            className="bg-secondary-container hover:brightness-110 text-on-secondary-container px-6 py-3 rounded-lg font-mono font-bold text-sm tracking-wider flex items-center gap-2 shadow-lg transition-all cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" /> ▶ RUN ANALYSIS
          </button>
        </div>
      </div>

      {saveError && (
        <div className="p-3 bg-error-container/50 border border-error/50 rounded-xl text-xs font-mono text-on-error-container">
          Save Error: {saveError}
        </div>
      )}

      {/* Main Inputs Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        {/* Left Column: Form & Loads Table */}
        <div className="xl:col-span-2 space-y-6">
          <ChassisParametersForm chassis={chassis} onChange={onUpdateChassis} />
          <AppliedLoadsTable
            components={components}
            onUpdateComponent={onUpdateComponent}
            onAddComponent={onAddComponent}
            onRemoveComponent={onRemoveComponent}
            selectedComponentId={selectedComponentId}
            onSelectComponent={setSelectedComponentId}
          />
        </div>

        {/* Right Column: Summary & Quick Actions */}
        <div>
          <InputSummary
            results={results}
            componentCount={components.length}
            onRunAnalysis={handleRunAnalysis}
            validationError={validationError}
          />
        </div>
      </div>

      {/* Full-Width Interactive 3D CAD Geometry Workspace */}
      <ChassisCADWorkspace3D
        chassis={chassis}
        components={components}
        results={results}
        selectedComponentId={selectedComponentId}
        onSelectComponent={setSelectedComponentId}
      />
    </div>
  );
};
