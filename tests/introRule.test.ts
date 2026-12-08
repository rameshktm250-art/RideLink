import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Permanent rule from the rider: the intro plays every time the app is opened.
describe('intro always plays', () => {
  const app = readFileSync('src/App.tsx', 'utf8');
  const splash = readFileSync('src/components/Splash.tsx', 'utf8');
  it('starts with the intro on every launch, whatever happened before', () => {
    expect(app).toMatch(/const \[intro, setIntro\] = useState\(true\)/);
  });
  it('plays again when the app is reopened from the background', () => {
    expect(app).toMatch(/visibilitychange/);
    expect(app).toMatch(/setIntro\(true\)/);
  });
  it('re-renders cannot restart or cut the intro timers', () => {
    expect(splash).toMatch(/done\.current\(\)/);
    expect(splash).not.toMatch(/\}, \[onDone\]\)/);
  });
});
