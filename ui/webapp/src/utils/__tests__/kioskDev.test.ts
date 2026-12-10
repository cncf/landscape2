import { describe, expect, it } from 'vitest';

import { resolveKioskDevPath } from '../../../kioskDev.js';

describe('resolveKioskDevPath', () => {
  it('keeps root kiosk and api paths unchanged when base_path is absent', () => {
    expect(resolveKioskDevPath('/kiosk.html')).toBe('/kiosk.html');
    expect(resolveKioskDevPath('/api/projects/kubernetes.json')).toBe('/api/projects/kubernetes.json');
  });

  it('strips configured base_path from kiosk and api paths', () => {
    expect(resolveKioskDevPath('/landscape/kiosk.html', '/landscape')).toBe('/kiosk.html');
    expect(resolveKioskDevPath('/landscape/kiosk.html', 'landscape/')).toBe('/kiosk.html');
    expect(resolveKioskDevPath('/landscape/api/projects/kubernetes.json', '/landscape')).toBe(
      '/api/projects/kubernetes.json'
    );
    expect(resolveKioskDevPath('/landscape', '/landscape')).toBe('/');
  });
});
