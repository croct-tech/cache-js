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

    it('should expire entries past TTL and support delete', () => {
        const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000);
        const cache = ExpiringLruCache.ofCapacity<string, string>(5, 10);

        cache.set('k', 'v');
        expect(cache.get('k', () => 'miss')).toBe('v');

        nowSpy.mockReturnValue(12_000);
        expect(cache.get('k', () => 'miss')).toBe('miss');

        nowSpy.mockRestore();

        cache.set('x', 'y');
        cache.delete('x');
        expect(cache.get('x', () => 'miss')).toBe('miss');
    });
});
