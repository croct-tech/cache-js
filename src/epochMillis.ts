import type {Clock} from '@croct/time';
import {SystemClock} from '@croct/time/clock/systemClock';

/** @internal */
export function epochMillis(clock: Clock): number {
    if (clock === SystemClock.UTC) {
        // eslint-disable-next-line no-restricted-syntax -- Read the system clock without allocating an Instant.
        return Date.now();
    }

    return clock.getInstant().toEpochMillis();
}
