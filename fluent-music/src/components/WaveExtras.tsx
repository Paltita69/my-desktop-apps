import { tr } from '../lib/i18n';
import { IconButton } from './ui';
import { useStore } from '../lib/store';
import type { RepeatMode } from '../lib/types';

/** shuffle and repeat buttons (the two small ones that are not part of the main transport row) */
export function TransportExtras({ shuffle, repeat }: { shuffle: boolean; repeat: RepeatMode }) {
  const st = useStore.getState();
  return (
    <div className="flex items-center gap-1">
      <IconButton icon="shuffle" title={`${tr('shuffle')} (S)`} active={shuffle} onClick={st.toggleShuffle} />
      <IconButton icon={repeat === 'one' ? 'repeat_one' : 'repeat'} title={`${tr('repeat')} (R)`} active={repeat !== 'off'} onClick={st.cycleRepeat} />
    </div>
  );
}
