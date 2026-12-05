import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/**
 * Phase 6: Unified Production GLTF/GLB Asset Loader
 * Automatically decodes:
 * - Draco compressed geometry (local WASM decoder in /decoders/draco/)
 * - Meshopt compressed geometry & animations (zero external CDN)
 * - KTX2 / Basis Universal GPU-compressed textures (local transcoder in /decoders/basis/)
 * Shared singleton decoders avoid spinning up duplicate WebWorkers across GLB loads.
 */

let sharedDraco = null;
let sharedKtx2 = null;

export function createOptimizedGLTFLoader(renderer) {
  const loader = new GLTFLoader();

  if (!sharedDraco) {
    sharedDraco = new DRACOLoader();
    sharedDraco.setDecoderPath('./decoders/draco/');
    sharedDraco.setDecoderConfig({ type: 'wasm' });
  }
  loader.setDRACOLoader(sharedDraco);
  loader.setMeshoptDecoder(MeshoptDecoder);

  if (renderer) {
    if (!sharedKtx2) {
      sharedKtx2 = new KTX2Loader();
      sharedKtx2.setTranscoderPath('./decoders/basis/');
      sharedKtx2.detectSupport(renderer);
    }
    loader.setKTX2Loader(sharedKtx2);
  }

  return loader;
}

export function disposeAssetLoaders() {
  if (sharedDraco) {
    sharedDraco.dispose();
    sharedDraco = null;
  }
  if (sharedKtx2) {
    sharedKtx2.dispose();
    sharedKtx2 = null;
  }
}
