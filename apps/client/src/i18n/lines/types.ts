import type { LineMoment, PersonalityId } from '@autowala/shared';

/**
 * One language's version of every passenger line. Each pool has the same number of lines, in the
 * same order, as `PERSONALITIES[id].lines[moment]` in the shared package: the server picks a line
 * from that list and the client shows the line at the same position in the player's language.
 */
export type PassengerLines = Record<PersonalityId, Record<LineMoment, readonly string[]>>;
