import {ExpiringLruCache} from '../src';

describe('An expiring in-memory LRU cache', () => {
    it('should reject invalid capacities', () => {
        expect(() => new ExpiringLruCache(0, 10)).toThrow('LRU capacity must be a positive safe integer.');
        expect(() => new ExpiringLruCache(-1, 10)).toThrow('LRU capacity must be a positive safe integer.');
    });

    it('should return cached entries before TTL and evict least recently used entries', async () => {
        const cache = new ExpiringLruCache<string, string>(2, 60);

        await cache.set('a', '1');
        await cache.set('b', '2');

        // Access 'a' to make 'b' the least recently used entry
        await expect(cache.get('a', () => Promise.resolve('miss'))).resolves.toBe('1');

        await cache.set('c', '3');

        await expect(cache.get('b', () => Promise.resolve('miss'))).resolves.toBe('miss');
        await expect(cache.get('a', () => Promise.resolve('miss'))).resolves.toBe('1');
        await expect(cache.get('c', () => Promise.resolve('miss'))).resolves.toBe('3');
    });

    it('should expire entries past TTL and support delete', async () => {
        const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(1_000);
        const cache = new ExpiringLruCache<string, string>(5, 10);

        await cache.set('k', 'v');
        await expect(cache.get('k', () => Promise.resolve('miss'))).resolves.toBe('v');

        nowSpy.mockReturnValue(12_000);
        await expect(cache.get('k', () => Promise.resolve('miss'))).resolves.toBe('miss');

        nowSpy.mockRestore();

        await cache.set('x', 'y');
        await cache.delete('x');
        await expect(cache.get('x', () => Promise.resolve('miss'))).resolves.toBe('miss');
    });
});
