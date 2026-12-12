import type {Clock} from '@croct/time';
import {SystemClock} from '@croct/time/clock/systemClock';
import {DefaultClockProvider} from '@croct/time/defaultClockProvider';

export function epochMillis(clock: Clock = DefaultClockProvider.getClock()): number {
    if (clock === SystemClock.UTC) {
        // eslint-disable-next-line no-restricted-syntax -- Read the system clock without allocating an Instant.
        return Date.now();
    }

    return clock.getInstant().toEpochMillis();
}
