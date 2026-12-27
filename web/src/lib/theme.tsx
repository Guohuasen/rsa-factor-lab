import React, { createContext, useContext, useEffect, useState } from 'react';

export type ThemeMode = 'documentary' | 'observatory';

export interface ThemePalette {
  mode: ThemeMode;
  isDoc: boolean;
  projector: boolean;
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
  strokeScale: number;
}

function buildPalette(mode: ThemeMode, projector: boolean): ThemePalette {
  const strokeScale = projector ? 1.35 : 1.0;
  if (mode === 'documentary') {
    return {
      mode,
      isDoc: true,
      projector,
      pColor: projector ? '#edd08d' : '#dec07c',
      pHex: projector ? 0xedd08d : 0xdec07c,
      pDim: projector ? 'rgba(237, 208, 141, 0.36)' : 'rgba(212, 176, 106, 0.28)',
      qColor: projector ? '#89ccfa' : '#73bdf2',
      qHex: projector ? 0x89ccfa : 0x73bdf2,
      qDim: projector ? 'rgba(137, 204, 250, 0.36)' : 'rgba(115, 189, 242, 0.28)',
      machineColor: projector ? '#89ccfa' : '#73bdf2',
      machineHex: projector ? 0x89ccfa : 0x73bdf2,
      alertColor: '#dc4e3e',
      alertHex: 0xdc4e3e,
      successColor: '#edd08d',
      quantumColor: '#a8dcff',
      quantumHex: 0x73bdf2,
      gridColor: projector ? 'rgba(212, 176, 106, 0.16)' : 'rgba(212, 176, 106, 0.10)',
      textMuted: projector ? '#b5ada0' : '#9b9386',
      textMain: '#f2eee5',
      strokeScale,
    };
  }
  return {
    mode,
    isDoc: false,
    projector,
    pColor: '#22d3ee',
    pHex: 0x22d3ee,
    pDim: projector ? 'rgba(34, 211, 238, 0.36)' : 'rgba(34, 211, 238, 0.24)',
    qColor: '#f59e0b',
    qHex: 0xf59e0b,
    qDim: projector ? 'rgba(245, 158, 11, 0.36)' : 'rgba(245, 158, 11, 0.24)',
    machineColor: '#38bdf8',
    machineHex: 0x38bdf8,
    alertColor: '#f43f5e',
    alertHex: 0xf43f5e,
    successColor: '#34d399',
    quantumColor: '#a78bfa',
    quantumHex: 0xa78bfa,
    gridColor: projector ? 'rgba(56, 189, 248, 0.15)' : 'rgba(56, 189, 248, 0.08)',
    textMuted: projector ? '#cbd5e1' : '#94a3b8',
    textMain: '#f1f5f9',
    strokeScale,
  };
}

interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (m: ThemeMode) => void;
  toggleMode: () => void;
  projector: boolean;
  toggleProjector: () => void;
  palette: ThemePalette;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'documentary',
  setMode: () => {},
  toggleMode: () => {},
  projector: false,
  toggleProjector: () => {},
  palette: buildPalette('documentary', false),
});

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<ThemeMode>('documentary');
  const [projector, setProjector] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = mode;
  }, [mode]);

  useEffect(() => {
    document.documentElement.dataset.projector = projector ? 'true' : 'false';
  }, [projector]);

  const toggleMode = () => setMode((m) => (m === 'documentary' ? 'observatory' : 'documentary'));
  const toggleProjector = () => setProjector((p) => !p);
  const palette = buildPalette(mode, projector);

  return (
    <ThemeContext.Provider value={{ mode, setMode, toggleMode, projector, toggleProjector, palette }}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
