/**
 * The class password admits a student browser to the simulator. It is one
 * password for the whole course and is separate from the password of a single
 * patient.
 */
export const CLASS_COOKIE_NAME = 'pflege_class';

/** A student types the class password once per school day. */
export const CLASS_ACCESS_TTL_MS = 12 * 60 * 60 * 1000;
