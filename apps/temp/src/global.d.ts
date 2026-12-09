import type { GameProjectDefinition } from '@ekd5/game-core';

declare global {
  interface Window {
    __EKD5_GAME_PROJECT__?: GameProjectDefinition;
  }
}

export {};
