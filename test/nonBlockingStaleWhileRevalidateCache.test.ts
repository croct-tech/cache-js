import type {Clock} from '@croct/time';
import {Instant, TimeZone} from '@croct/time';
import {FixedClock} from '@croct/time/clock/fixedClock';
import {InMemoryCache, LruCache, NonBlockingStaleWhileRevalidateCache, TieredCache} from '../src';
import type {TimestampedCacheEntry} from '../src';

describe('A non-blocking stale-while-revalidate cache', () => {
    it('should serve fresh hits from local cache without invoking loader', async () => {
        const backing = new InMemoryCache<TimestampedCacheEntry<string>>();
        const clock = FixedClock.of(Instant.ofEpochMilli(10_000), TimeZone.UTC);

        const cache = new NonBlockingStaleWhileRevalidateCache({
            cacheProvider: new TieredCache({
                tiers: [LruCache.synchronous<string, TimestampedCacheEntry<string>>(10), backing],
            }),
            freshPeriod: 60,
            clock: clock,
        });

        const loader = jest.fn().mockResolvedValue('v1');

        await expect(cache.get('k', loader)).resolves.toBe('v1');
        expect(cache.get('k', loader)).toBe('v1');

        expect(loader).toHaveBeenCalledTimes(1);
    });

    it('should return stale value immediately and deduplicate background revalidation', async () => {
        let nowMillis = 10_000;
        const clock: Clock = {
            getInstant: (): Instant => Instant.ofEpochMilli(nowMillis),
            getZone: (): TimeZone => TimeZone.UTC,
            equals: (other: unknown): other is Clock => other === clock,
        };

        const backing = new InMemoryCache<TimestampedCacheEntry<string>>();
        const cache = new NonBlockingStaleWhileRevalidateCache({
            cacheProvider: new TieredCache({
                tiers: [LruCache.synchronous<string, TimestampedCacheEntry<string>>(10), backing],
            }),
            freshPeriod: 10,
            clock: clock,
        });

        await cache.set('k', 'v1');

        // Advance past freshPeriod (10s)
        nowMillis = 25_000;

        let resolveReload!: (value: string) => void;
        const loader = jest.fn().mockImplementation(
            () => new Promise<string>(resolve => {
                resolveReload = resolve;
            }),
        );

        // Two concurrent stale requests should both return stale 'v1' immediately
        // and only trigger ONE background loader call.
        expect(cache.get('k', loader)).toBe('v1');
        expect(cache.get('k', loader)).toBe('v1');
        expect(loader).toHaveBeenCalledTimes(1);

        resolveReload('v2');
        await new Promise(resolve => {
            setImmediate(resolve);
        });

        expect(cache.get('k', loader)).toBe('v2');
    });

    it('should adopt fresh entries from remote cache during revalidation', async () => {
        let nowMillis = 10_000;
        const clock: Clock = {
            getInstant: (): Instant => Instant.ofEpochMilli(nowMillis),
            getZone: (): TimeZone => TimeZone.UTC,
            equals: (other: unknown): other is Clock => other === clock,
        };

        const remote = new InMemoryCache<TimestampedCacheEntry<string>>();
        const cache = new NonBlockingStaleWhileRevalidateCache({
            cacheProvider: new TieredCache({
                tiers: [LruCache.synchronous<string, TimestampedCacheEntry<string>>(2), remote],
            }),
            remoteCacheProvider: remote,
            freshPeriod: 10,
            clock: clock,
        });

        await cache.set('k', 'v1');

        // Simulate another instance updating remote at t=22s
        nowMillis = 25_000;
        await remote.set('k', {value: 'v2-from-peer', timestamp: Instant.ofEpochMilli(22_000)});

        const write = jest.spyOn(remote, 'set');
        const loader = jest.fn().mockResolvedValue('v3-origin');

        expect(cache.get('k', loader)).toBe('v1');

        await new Promise(resolve => {
            setImmediate(resolve);
        });

        expect(write).not.toHaveBeenCalled();
        expect(loader).not.toHaveBeenCalled();

        nowMillis = 32_000;
        expect(cache.get('k', loader)).toBe('v2-from-peer');
        expect(loader).not.toHaveBeenCalled();

        nowMillis = 32_001;
        expect(cache.get('k', loader)).toBe('v2-from-peer');
        await new Promise(resolve => {
            setImmediate(resolve);
        });
        expect(loader).toHaveBeenCalledTimes(1);
    });

    it('should evict oldest entries when the first tier is full and support delete', async () => {
        const backing = new InMemoryCache<TimestampedCacheEntry<string>>();
        const cache = new NonBlockingStaleWhileRevalidateCache({
            cacheProvider: new TieredCache({
                tiers: [LruCache.synchronous<string, TimestampedCacheEntry<string>>(2), backing],
            }),
            freshPeriod: 60,
        });

        await cache.set('a', '1');
        await cache.set('b', '2');
        await cache.get('a', jest.fn());
        await cache.set('c', '3');

        const get = jest.spyOn(backing, 'get');

        expect(cache.get('a', jest.fn())).toBe('1');
        expect(get).not.toHaveBeenCalled();
        await expect(cache.get('b', jest.fn())).resolves.toBe('2');
        expect(get).toHaveBeenCalledTimes(1);

        await cache.delete('b');
        await expect(backing.get(
            'b',
            () => Promise.resolve({
                value: 'miss',
                timestamp: Instant.now(),
            }),
        )).resolves.toEqual(expect.objectContaining({value: 'miss'}));
    });

    it('should return before a miss write settles and report its failure', async () => {
        const backing = new InMemoryCache<TimestampedCacheEntry<string>>();
        const errorHandler = jest.fn();
        const cache = new NonBlockingStaleWhileRevalidateCache({
            cacheProvider: backing,
            freshPeriod: 10,
            errorHandler: errorHandler,
        });

        let fail!: (error: Error) => void;

        jest.spyOn(backing, 'set').mockReturnValue(new Promise<void>((_resolve, reject) => {
            fail = reject;
        }));

        await expect(cache.get('k', () => Promise.resolve('loaded'))).resolves.toBe('loaded');

        const error = new Error('write failed');

        fail(error);
        await Promise.resolve();
        expect(errorHandler).toHaveBeenCalledWith(error);
    });

    it('should retry after a failed refresh on a remote miss without a local tier', async () => {
        const backing = new InMemoryCache<TimestampedCacheEntry<string>>();
        const remote = new InMemoryCache<TimestampedCacheEntry<string>>();
        const errorHandler = jest.fn();
        const cache = new NonBlockingStaleWhileRevalidateCache({
            cacheProvider: backing,
            remoteCacheProvider: remote,
            freshPeriod: 10,
            errorHandler: errorHandler,
        });
        const error = new Error('load failed');
        const loader = jest.fn()
            .mockRejectedValueOnce(error)
            .mockResolvedValue('fresh');

        await backing.set('k', {value: 'old', timestamp: Instant.ofEpochMilli(0)});
        await expect(cache.get('k', loader)).resolves.toBe('old');
        await new Promise(resolve => {
            setImmediate(resolve);
        });
        expect(errorHandler).toHaveBeenCalledWith(error);

        await expect(cache.get('k', loader)).resolves.toBe('old');
        await new Promise(resolve => {
            setImmediate(resolve);
        });
        await expect(cache.get('k', loader)).resolves.toBe('fresh');
        expect(loader).toHaveBeenCalledTimes(2);
    });

    it('should propagate initial load failures without saving or reporting a background error', async () => {
        const backing = new InMemoryCache<TimestampedCacheEntry<string>>();
        const errorHandler = jest.fn();
        const cache = new NonBlockingStaleWhileRevalidateCache({
            cacheProvider: backing,
            freshPeriod: 10,
            errorHandler: errorHandler,
        });
        const error = new Error('load failed');

        jest.spyOn(backing, 'set');

        await expect(cache.get('key', () => Promise.reject(error))).rejects.toBe(error);
        expect(backing.set).not.toHaveBeenCalled();
        expect(errorHandler).not.toHaveBeenCalled();
    });

    it('should return a synchronous miss directly and preserve the original freshness boundary', () => {
        const backing = LruCache.synchronous<string, TimestampedCacheEntry<string>>(1);
        const clock = FixedClock.of(Instant.ofEpochMilli(0), TimeZone.UTC);
        const now = jest.spyOn(clock, 'getInstant');
        const cache = new NonBlockingStaleWhileRevalidateCache({
            cacheProvider: backing,
            freshPeriod: 10,
            clock: clock,
        });
        const loader = jest.fn().mockReturnValue('loaded');

        expect(cache.get('key', loader)).toBe('loaded');
        now.mockReturnValue(Instant.ofEpochMilli(10_000));
        expect(cache.get('key', loader)).toBe('loaded');
        expect(loader).toHaveBeenCalledTimes(1);
    });

    it('should skip writes when the same tiered provider already has the refreshed value', async () => {
        const inner = new InMemoryCache<TimestampedCacheEntry<string>>();
        const backing = new TieredCache({tiers: [inner]});
        const now = Instant.ofEpochMilli(20_000);
        const cache = new NonBlockingStaleWhileRevalidateCache({
            cacheProvider: backing,
            remoteCacheProvider: backing,
            freshPeriod: 10,
            clock: FixedClock.of(now, TimeZone.UTC),
        });

        jest.spyOn(inner, 'get')
            .mockResolvedValueOnce({value: 'old', timestamp: Instant.ofEpochMilli(0)})
            .mockResolvedValueOnce({value: 'new', timestamp: now});
        jest.spyOn(inner, 'set');

        await expect(cache.get('key', jest.fn())).resolves.toBe('old');
        await new Promise(resolve => {
            setImmediate(resolve);
        });
        expect(inner.get).toHaveBeenCalledTimes(2);
        expect(inner.set).not.toHaveBeenCalled();
    });
});
