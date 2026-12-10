/** True on phone-sized screens: the same breakpoint as the responsive rules in styles.css. */
import { useSyncExternalStore } from 'react';

const QUERY = '(max-width: 760px)';

export const isNarrow = () => typeof matchMedia !== 'undefined' && matchMedia(QUERY).matches;

export function useNarrow(): boolean {
  return useSyncExternalStore(
    cb => {
      const m = matchMedia(QUERY);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    isNarrow,
  );
}
