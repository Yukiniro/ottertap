import { existsSync } from 'node:fs';
import path from 'node:path';
import { e2eInputErrors } from '../lib/agent-checks';

export default function globalSetup() {
  const root = path.resolve(import.meta.dirname, '..');
  const errors = e2eInputErrors({
    extensionManifest: existsSync(path.join(root, '.output/chrome-mv3/manifest.json')),
    siteIndex: existsSync(path.join(root, 'site/out/index.html'))
  });
  if (errors.length > 0) throw new Error(errors.join('\n'));
}
