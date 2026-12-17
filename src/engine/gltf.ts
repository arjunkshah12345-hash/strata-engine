import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

export function parseGlb(buffer:ArrayBuffer,manager:THREE.LoadingManager){
  return new GLTFLoader(manager).parseAsync(buffer,'')
}
