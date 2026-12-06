import { describe, it, expect } from 'vitest';
import {
  isValidUuid,
  normalizeComponentsForPersistence,
  validateProjectInputsForDatabase,
  mapChassisRowToParams,
  mapComponentRowToLoad,
} from './projectService';
import type { ChassisParameters, ComponentLoad } from '../types/chassis';

describe('projectService pure mapping & validation helpers', () => {
  it('detects valid UUIDs and rejects legacy string component IDs', () => {
    expect(isValidUuid('driver')).toBe(false);
    expect(isValidUuid('comp_1733500000')).toBe(false);
    expect(isValidUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
  });

  it('maps legacy string component IDs to unique UUIDs while preserving valid UUIDs', () => {
    const existingUuid = '550e8400-e29b-41d4-a716-446655440000';
    const input: ComponentLoad[] = [
      { id: 'driver', name: 'Driver', mass: 70, x: 850, y: 350, color: '#ff7849' },
      { id: existingUuid, name: 'Battery', mass: 320, x: 1300, y: 0, color: '#00e3fd' },
      { id: existingUuid, name: 'Duplicate ID Test', mass: 15, x: 900, y: 0 },
    ];

    const { normalized, idRemap } = normalizeComponentsForPersistence(input);

    expect(isValidUuid(normalized[0].id)).toBe(true);
    expect(idRemap['driver']).toBe(normalized[0].id);

    expect(normalized[1].id).toBe(existingUuid);
    expect(idRemap[existingUuid]).toBe(normalized[2].id);
    expect(normalized[2].id).not.toBe(existingUuid);
    expect(isValidUuid(normalized[2].id)).toBe(true);

    // Every normalized ID is distinct
    expect(new Set(normalized.map((c) => c.id)).size).toBe(3);
  });

  it('validates chassis constraints and component rows before DB persistence', () => {
    const validChassis: ChassisParameters = {
      length: 4200,
      width: 1900,
      wheelbase: 2650,
      trackF: 1580,
      trackR: 1580,
      ohF: 850,
      ohR: 700,
    };
    const validComp: ComponentLoad[] = [
      { id: 'driver', name: 'Driver', mass: 70, x: 850, y: 350 },
    ];

    expect(validateProjectInputsForDatabase(validChassis, validComp)).toBeNull();

    expect(
      validateProjectInputsForDatabase({ ...validChassis, wheelbase: 5000 }, validComp)
    ).toContain('exceed overall chassis length');

    expect(
      validateProjectInputsForDatabase(validChassis, [{ id: 'a', name: '  ', mass: 10, x: 0, y: 0 }])
    ).toContain('non-empty name');

    expect(
      validateProjectInputsForDatabase(validChassis, [{ id: 'a', name: 'Motor', mass: -5, x: 0, y: 0 }])
    ).toContain('negative mass');
  });

  it('maps database rows back to frontend ChassisParameters and ComponentLoad types', () => {
    const chassis = mapChassisRowToParams({
      id: 'row-1',
      project_id: 'proj-1',
      length_mm: 4500,
      width_mm: 1950,
      wheelbase_mm: 2800,
      track_f_mm: 1620,
      track_r_mm: 1640,
      oh_f_mm: 900,
      oh_r_mm: 800,
      created_at: '2026-12-07T00:00:00Z',
      updated_at: '2026-12-07T00:00:00Z',
    });

    expect(chassis).toEqual({
      length: 4500,
      width: 1950,
      wheelbase: 2800,
      trackF: 1620,
      trackR: 1640,
      ohF: 900,
      ohR: 800,
    });

    const comp = mapComponentRowToLoad({
      id: '550e8400-e29b-41d4-a716-446655440000',
      project_id: 'proj-1',
      name: 'Battery Pack',
      mass_kg: 380,
      x_mm: 1320,
      y_mm: 0,
      color: '#00e3fd',
      sort_order: 0,
      created_at: '2026-12-07T00:00:00Z',
      updated_at: '2026-12-07T00:00:00Z',
    });

    expect(comp).toEqual({
      id: '550e8400-e29b-41d4-a716-446655440000',
      name: 'Battery Pack',
      mass: 380,
      x: 1320,
      y: 0,
      color: '#00e3fd',
    });
  });
});
