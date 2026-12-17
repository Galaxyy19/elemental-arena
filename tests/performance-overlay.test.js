import test from 'node:test';
import assert from 'node:assert/strict';
import { softwareRenderer } from '../src/performance-overlay.js';

test('software WebGL advice requires an explicit software renderer name', () => {
  const gl = name => ({
    getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 77 }),
    getParameter: key => key === 77 ? name : undefined
  });
  for (const name of ['ANGLE (Google, Vulkan SwiftShader Device (Subzero))', 'llvmpipe (LLVM 15)', 'Microsoft Basic Render Driver']) {
    assert.equal(softwareRenderer(gl(name)), true);
  }
  for (const name of ['ANGLE (NVIDIA GeForce RTX 5070 Ti)', 'Apple GPU', 'WebKit WebGL', null]) {
    assert.equal(softwareRenderer(gl(name)), false);
  }
  assert.equal(softwareRenderer({ getExtension: () => null }), false);
  assert.equal(softwareRenderer({ getExtension() { throw Error('restricted'); } }), false);
});

test('an art initialization error releases the WebGL renderer before falling back', async () => {
  const { createThreeRenderer } = await import('../src/three/renderer.js');
  const calls = [];
  class WebGLRenderer {
    dispose() { calls.push('dispose'); }
    forceContextLoss() { calls.push('lose'); }
  }
  class BoxGeometry {
    constructor() { throw Error('art setup failed'); }
  }
  assert.throws(() => createThreeRenderer({ WebGLRenderer, BoxGeometry }, { getContext: () => ({}) }), /art setup failed/);
  assert.deepEqual(calls, ['dispose', 'lose']);
});
