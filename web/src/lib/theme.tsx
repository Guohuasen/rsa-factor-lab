import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'documentary' | 'observatory';

export interface ThemePalette {
  mode: ThemeMode;
  isDoc: boolean;
  // Core semantic strokes for Canvas2D & WebGL
  pColor: string;
  pHex: number;
  pDim: string;
  qColor: string;
  qHex: number;
  qDim: string;
  machineColor: string;
  machineHex: number;
  alertColor: string;
  alertHex: number;
  successColor: string;
  quantumColor: string;
  quantumHex: number;
  gridColor: string;
  textMuted: string;
  textMain: string;
}

const DOC_PALETTE: ThemePalette = {
  mode: 'documentary',
  isDoc: true,
  pColor: '#d4b06a',       // Archival Gold (human intuition / hidden p factor)
  pHex: 0xd4b06a,
  pDim: 'rgba(212, 176, 106, 0.28)',
  qColor: '#6fb8f0',       // Machine Signal Blue (companion q factor / machine signal)
  qHex: 0x6fb8f0,
  qDim: 'rgba(111, 184, 240, 0.28)',
  machineColor: '#6fb8f0',
  machineHex: 0x6fb8f0,
  alertColor: '#d64536',   // Vermilion seal crimson (collisions / singularities)
  alertHex: 0xd64536,
  successColor: '#e6c57a', // Luminous gold highlight
  quantumColor: '#a8dcff', // High-luminance icy blue-violet
  quantumHex: 0x6fb8f0,
  gridColor: 'rgba(212, 176, 106, 0.08)',
  textMuted: '#8a8275',
  textMain: '#e9e5dc',
};

const OBS_PALETTE: ThemePalette = {
  mode: 'observatory',
  isDoc: false,
  pColor: '#22d3ee',
  pHex: 0x22d3ee,
  pDim: 'rgba(34, 211, 238, 0.24)',
  qColor: '#f59e0b',
  qHex: 0xf59e0b,
  qDim: 'rgba(245, 158, 11, 0.24)',
  machineColor: '#38bdf8',
  machineHex: 0x38bdf8,
  alertColor: '#f43f5e',
  alertHex: 0xf43f5e,
  successColor: '#34d399',
  quantumColor: '#a78bfa',
  quantumHex: 0xa78bfa,
  gridColor: 'rgba(56, 189, 248, 0.07)',
  textMuted: '#94a3b8',
  textMain: '#e2e8f0',
};

interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  toggleMode: () => void;
  palette: ThemePalette;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'documentary',
  setMode: () => {},
  toggleMode: () => {},
  palette: DOC_PALETTE,
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<ThemeMode>('documentary');

  useEffect(() => {
    document.documentElement.dataset.theme = mode;
  }, [mode]);

  const toggleMode = () => setMode((m) => (m === 'documentary' ? 'observatory' : 'documentary'));
  const palette = mode === 'documentary' ? DOC_PALETTE : OBS_PALETTE;

  return (
    <ThemeContext.Provider value={{ mode, setMode, toggleMode, palette }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
