import { createContext, useContext, type ReactNode } from 'react';
import type { PaneLook } from './types';

const NO_LOOK: PaneLook = {};
const PaneLookContext = createContext<PaneLook>(NO_LOOK);

/** A designed skin's look for the shared Lyrics and Up Next panes. Outside one, the panes look as they always have. */
export function PaneLookProvider({ look, children }: { look: PaneLook; children: ReactNode }) {
  return <PaneLookContext.Provider value={look}>{children}</PaneLookContext.Provider>;
}

export const usePaneLook = () => useContext(PaneLookContext);
