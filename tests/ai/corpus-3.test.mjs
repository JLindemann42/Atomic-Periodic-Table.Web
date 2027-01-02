// The acceptance corpus (Atomic-Shared-Data), every third file from number 3. In parts, so that they run side by side.
import { acceptance, FILES } from './corpus.mjs';

acceptance('corpus', FILES.filter((_, i) => i % 3 === 2));
