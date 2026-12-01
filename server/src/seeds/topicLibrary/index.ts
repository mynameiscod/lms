import { LibTrack } from './types';
import { javaFullStack } from './javaFullStack';

/** Every Topic Library track the seed knows, by the key the scripts take. */
export const TRACKS: Record<string, LibTrack> = {
  'java-full-stack': javaFullStack,
};
