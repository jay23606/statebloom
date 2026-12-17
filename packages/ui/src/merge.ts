// `@statebloom/ui/merge`: the one module that imports `tailwind-merge`. Importing it once at host
// boot registers the merger with `cn`, so a consumer `class` wins a Tailwind conflict (the override
// contract). Without it `cn` is a plain `cx` join and no `tailwind-merge` bytes ship.
// `package.json` lists `dist/merge.js` in `sideEffects` so bundlers keep this registration.
import { extendTailwindMerge } from 'tailwind-merge';
import { setClassMerger } from './cn.js';

// tailwind-merge only knows Tailwind's default scale. This package's own `@theme` tokens (tokens.json:
// `shadow-raised`/`shadow-overlay`/`shadow-toast`, `z-raised`/`z-overlay`/`z-toast`, `text-2xs`,
// `duration-fast`, `ease-standard`, `rounded-control`/`rounded-surface`) must be registered or a
// consumer `shadow-none`/`text-xs`/`duration-200`/`rounded-none` or z-index class would sit beside
// the default instead of replacing it. Keep this list in step with tokens.json.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      shadow: ['raised', 'overlay', 'toast'],
      text: ['2xs'],
      radius: ['control', 'surface'],
    },
    classGroups: {
      z: [{ z: ['raised', 'overlay', 'toast'] }],
      duration: [{ duration: ['fast'] }],
      ease: [{ ease: ['standard'] }],
    },
  },
});

setClassMerger(twMerge);
