import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeSettings, rememberSite } from '../lib/settings';

test('空的站点偏好会被删掉，不能留下 {} 挡住父域名', () => {
  const normalized = normalizeSettings({ sitePrefs: { 'example.com': {}, 'kept.com': { volume: 0.4 }, 'blank.com': { channel: 'stereo' } } });
  assert.deepEqual(normalized.sitePrefs, { 'kept.com': { volume: 0.4 } });
  const kept = { 'kept.com': { volume: 0.4 } };
  assert.equal(rememberSite(kept, 'example.com', {}), kept);
});
