import { afterEach, describe, expect, it, vi } from 'vitest';
import { t, translateExact } from '../i18n';

describe('English and Tamil UI translations', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses English when no Tamil language is saved', () => {
    vi.stubGlobal('window', {
      localStorage: { getItem: () => null },
    });

    expect(t('Dashboard')).toBe('Dashboard');
  });

  it('translates UI labels and known status values into Tamil', () => {
    vi.stubGlobal('window', {
      localStorage: { getItem: () => 'ta' },
    });

    expect(t('Dashboard')).toBe('முகப்பு');
    expect(translateExact('Present')).toBe('வருகை');
  });

  it('does not translate names or other unrecognized stored values', () => {
    vi.stubGlobal('window', {
      localStorage: { getItem: () => 'ta' },
    });

    expect(translateExact('Ramesh Kumar')).toBe('Ramesh Kumar');
    expect(translateExact('Custom land name')).toBe('Custom land name');
  });
});
