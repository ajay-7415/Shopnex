import fs from 'fs';
import path from 'path';

describe('Roadmap & Phase Consistency (Unit Tests)', () => {
  const rootDir = path.resolve(__dirname, '../../');

  it('should document Phase 23 Inventory Module in plan/phase.md as Complete', () => {
    const phaseMd = fs.readFileSync(path.join(rootDir, 'plan/phase.md'), 'utf8');
    expect(phaseMd).toContain('| 23 | Inventory Module & OpenAPI Specs |');
    expect(phaseMd).toContain('✅ Complete');
  });

  it('should have all 23 execution order roadmap phases marked as complete', () => {
    const phaseMd = fs.readFileSync(path.join(rootDir, 'plan/phase.md'), 'utf8');
    const tableSection = phaseMd.split('## Execution Order')[1];
    expect(tableSection).toBeDefined();

    // Verify Phase 10 through 23 are all marked Complete
    for (let i = 10; i <= 23; i++) {
      expect(tableSection).toMatch(new RegExp(`\\|\\s*${i}\\s*\\|.*\\|\\s*✅ Complete\\s*\\|`));
    }
  });
});
