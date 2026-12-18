import { equal } from 'node:assert/strict';
import { it } from 'node:test';
import { a } from './index.js';

void it('resolves Claude 4.6 model names through the backend schema builder', () => {
  equal(
    a.ai.model('Claude Sonnet 4.6').resourcePath,
    'global.anthropic.claude-sonnet-4-6',
  );
  equal(
    a.ai.model('Claude Opus 4.6').resourcePath,
    'global.anthropic.claude-opus-4-6-v1',
  );
});
