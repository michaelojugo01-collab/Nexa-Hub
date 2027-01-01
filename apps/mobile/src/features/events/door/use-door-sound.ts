import { useAudioPlayer } from 'expo-audio';
import { create } from 'zustand';

import { jsonFile } from '@/lib/json-file';

const file = jsonFile<{ doorSound?: boolean }>('display-prefs.json');

/** The door's tones, off or on for this phone. A silenced phone stays silent. */
export const useDoorSoundOn = create<{ on: boolean; setOn: (on: boolean) => void }>((set) => ({
  on: file.read()?.doorSound !== false,
  setOn: (on) => {
    file.write({ ...file.read(), doorSound: on });
    set({ on });
  },
}));

/** One tone for "let them in", another for "stop". */
export function useDoorSound() {
  const on = useDoorSoundOn((s) => s.on);
  const yes = useAudioPlayer(require('../../../../assets/sounds/door-yes.wav'));
  const stop = useAudioPlayer(require('../../../../assets/sounds/door-stop.wav'));
  return (ok: boolean) => {
    if (!on) return;
    const player = ok ? yes : stop;
    // A player stays at the end of its sound: back to the start first.
    void player
      .seekTo(0)
      .then(() => player.play())
      .catch(() => undefined);
  };
}
