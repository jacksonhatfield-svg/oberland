// The two textures of art.js, for shaders of our own. The art module keeps them to itself, but its material hands them over when it is compiled.
import { artMaterial } from '../art.js';

const shader = { vertexShader: '', fragmentShader: '', uniforms: {} }; artMaterial().onBeforeCompile(shader);
export const artTextures = { uArt0: shader.uniforms.uArt0, uArt1: shader.uniforms.uArt1 };
