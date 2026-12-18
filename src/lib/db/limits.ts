/**
 * Validation limits shared by the store and the db layer (internal: not
 * exported from the package). The store checks the lengths; the db layer
 * enforces the counts and name uniqueness atomically.
 */

/** Views per grid. */
export const VIEW_LIMIT = 50;

/** Groups per grid. */
export const GROUP_LIMIT = 20;

/** Characters in a view or group name. */
export const NAME_MAX = 100;

/** Characters in a view description. */
export const DESCRIPTION_MAX = 500;
