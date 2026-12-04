import { ComponentLoad } from '../types/chassis';

export const CAD_COMPONENT_PALETTE = [
  '#00e3fd', // Cyan
  '#ff7849', // Safety Orange
  '#a78bfa', // Violet
  '#34d399', // Emerald
  '#fbbf24', // Amber
  '#f472b6', // Rose
  '#38bdf8', // Sky Blue
  '#fb7185', // Coral
];

/**
 * Returns a consistent, visually distinct color for each component load.
 * If a component specifies a custom color different from the default '#ff7849',
 * that custom color is preserved; otherwise a deterministic palette color is used.
 */
export function getComponentDisplayColor(component: ComponentLoad, index: number): string {
  if (component.color && component.color.toLowerCase() !== '#ff7849') {
    return component.color;
  }
  return CAD_COMPONENT_PALETTE[index % CAD_COMPONENT_PALETTE.length];
}
