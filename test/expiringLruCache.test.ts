import {Instant, TimeZone} from '@croct/time';
import {FixedClock} from '@croct/time/clock/fixedClock';
import {ExpiringLruCache} from '../src';

describe('An expiring in-memory LRU cache', () => {
    it('should reject invalid capacities', () => {
        expect(() => ExpiringLruCache.ofCapacity(0, 10)).toThrow('LRU capacity must be a positive safe integer.');
        expect(() => ExpiringLruCache.ofCapacity(-1, 10)).toThrow('LRU capacity must be a positive safe integer.');
    });

    it('should return cached entries before TTL and evict least recently used entries', () => {
        const cache = ExpiringLruCache.ofCapacity<string, string>(2, 60);

        cache.set('a', '1');
        cache.set('b', '2');

        // Access 'a' to make 'b' the least recently used entry
        expect(cache.get('a', () => 'miss')).toBe('1');

        cache.set('c', '3');

        expect(cache.get('b', () => 'miss')).toBe('miss');
        expect(cache.get('a', () => 'miss')).toBe('1');
        expect(cache.get('c', () => 'miss')).toBe('3');
    });

    it.each([0, -1, Infinity, NaN])('should reject a TTL of %p', ttl => {
        expect(() => ExpiringLruCache.ofCapacity(1, ttl)).toThrow('LRU TTL must be a positive finite number.');
    });

    it('should reset expiration on writes and leave it unchanged on reads', () => {
        const clock = FixedClock.of(Instant.ofEpochMilli(0), TimeZone.UTC);
        const now = jest.spyOn(clock, 'getInstant');
        const cache = ExpiringLruCache.ofCapacity<string, string>(2, 10, clock);

        cache.set('read', 'first');
        cache.set('written', 'first');

        now.mockReturnValue(Instant.ofEpochMilli(9_999));
        expect(cache.get('read', () => 'miss')).toBe('first');
        cache.set('written', 'second');

        now.mockReturnValue(Instant.ofEpochMilli(10_000));
        expect(cache.get('read', () => 'miss')).toBe('miss');
        expect(cache.get('written', () => 'miss')).toBe('second');

        now.mockReturnValue(Instant.ofEpochMilli(19_999));
        expect(cache.get('written', () => 'miss')).toBe('miss');

        cache.set('x', 'y');
        cache.delete('x');
        expect(cache.get('x', () => 'miss')).toBe('miss');
    });
});
