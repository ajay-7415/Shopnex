import fs from 'fs';
import path from 'path';

describe('Release archive documentation', () => {
  const rootDir = path.resolve(__dirname, '../../');

  it('documents how to recreate the source bundle', () => {
    const readme = fs.readFileSync(path.join(rootDir, 'README.md'), 'utf8');
    expect(readme).toContain('git archive --format=zip');
  });

  it('excludes internal review files from the customer archive', () => {
    const attributes = fs.readFileSync(path.join(rootDir, '.gitattributes'), 'utf8');
    expect(attributes).toContain('/docs/due-diligence export-ignore');
    expect(attributes).toContain('/repo_report_detail.json export-ignore');
  });
});
