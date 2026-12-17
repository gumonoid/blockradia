import { useEffect, useState } from 'react';
import { investigationStorage } from '../../lib/investigation-storage';
export const themes = [
  ['light', 'Светлая'],
  ['dark', 'Тёмная'],
  ['black', 'Чёрная'],
  ['forest', 'Тёмно-зелёная'],
  ['ruby', 'Тёмно-рубиновая'],
  ['cream', 'Кремовая'],
];
export const DEFAULT_HEX_COLOR = '#8159cc';
export function normalizeHex(value: string) {
  const digits = value.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(digits)) return '#' + digits;
  if (/^[0-9a-f]{3}$/.test(digits)) return '#' + [...digits].map((digit) => digit.repeat(2)).join('');
  return null;
}
export function useTheme(persist: (key: string, value: any) => void) {
  const [theme, setTheme] = useState('light');
  const [hexColor, setHexColor] = useState(DEFAULT_HEX_COLOR);
  const [hexInput, setHexInput] = useState(DEFAULT_HEX_COLOR);
  const [hexError, setHexError] = useState(false);
  useEffect(() => {
    try {
      const raw = investigationStorage.getItem('blockradia-theme');
      let saved = raw;
      try {
        saved = JSON.parse(raw ?? 'null');
      } catch {
        /* Read older plain-string preferences. */
      }
      const savedColor: unknown = JSON.parse(investigationStorage.getItem('blockradia-hex-color') ?? 'null');
      const color = typeof savedColor === 'string' ? normalizeHex(savedColor) : null;
      if (color) setHexColor(color);
      if (saved && (themes.some(([id]) => id === saved) || (saved === 'hex' && color))) setTheme(saved);
      // With no saved choice, follow the system's dark setting on first run.
      else if (!raw && window.matchMedia?.('(prefers-color-scheme: dark)').matches) setTheme('dark');
    } catch {}
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.style.colorScheme = theme === 'light' || theme === 'cream' ? 'light' : 'dark';
    if (theme === 'hex') {
      root.style.setProperty('--hex-base', hexColor);
      setHexInput(hexColor);
    } else {
      root.style.removeProperty('--hex-base');
      const background = getComputedStyle(root).getPropertyValue('--bg');
      setHexInput(normalizeHex(background) ?? DEFAULT_HEX_COLOR);
    }
    setHexError(false);
  }, [theme, hexColor]);
  function chooseTheme(value: string) {
    setTheme(value);
    persist('blockradia-theme', value);
  }
  function applyHexTheme() {
    const color = normalizeHex(hexInput);
    if (!color) {
      setHexError(true);
      return;
    }
    setHexColor(color);
    setHexInput(color);
    setHexError(false);
    setTheme('hex');
    persist('blockradia-hex-color', color);
    persist('blockradia-theme', 'hex');
  }
  return { theme, hexColor, hexInput, setHexInput, hexError, setHexError, chooseTheme, applyHexTheme };
}
