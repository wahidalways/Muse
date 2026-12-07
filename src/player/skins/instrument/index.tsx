import type { SkinModule } from '../types';
import { InstrumentBody } from './Body';
import { coverVisual } from './kit';
import { InstrumentBackdrop, InstrumentPreview } from './Preview';

/**
 * Instrument: Muse as a precision audio component. A smoked-glass readout
 * beside the cover, a tape scale under a lit pointer, keys that press down,
 * function keys that show their value. Graphite in dark, aluminium in light.
 */
export const INSTRUMENT: SkinModule = {
  id: 'instrument',
  label: 'Instrument',
  hint: 'Hi-fi readouts and keys that press down',
  visual: coverVisual,
  Backdrop: InstrumentBackdrop,
  Body: InstrumentBody,
  Preview: InstrumentPreview,
};
