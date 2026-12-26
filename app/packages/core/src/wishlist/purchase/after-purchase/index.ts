// Public interface of the feature `after-purchase` (US-WUN-05, US-WUN-03): link a bought wish to its specimen, discard a
// wish and open a bought or discarded wish again.
export { wishDiscard } from "./discard";
export type { DiscardDependencies, WishDiscardResult } from "./discard";
export { wishDiscarded } from "./discarded";
export type { DiscardedDependencies, DiscardedList, DiscardedWish } from "./discarded";
export { wishLinkSpecimen } from "./link";
export type { LinkDependencies, WishLinkResult } from "./link";
export { wishReopen } from "./reopen";
export type { WishReopenDependencies, WishReopenResult } from "./reopen";
