import type { Layout } from '../engine/types';
import { apartment } from './apartment';
import { school } from './school';
import { hall } from './hall';

export const BUNDLED: Layout[] = [apartment, school, hall];
export const DEFAULT_LAYOUT = apartment;
export const bundledById = (id: string): Layout | undefined => BUNDLED.find((l) => l.id === id);
