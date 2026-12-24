import {InMemoryLogger} from '@croct/logging';
import type {CacheProvider, SyncCacheProvider, TimestampedCacheEntry} from '../src';
import {
    AdaptedCache,
    AutoSaveCache,
    BackgroundAutoSaveCache,
    DefaultWhileMissCache,
    ErrorResilientCache,
    HoldWhileRevalidateCache,
    LruCache,
    PrefixedCache,
    SharedInFlightCache,
    StaleWhileRevalidateCache,
    SyncInMemoryCache,
} from '../src';

describe('Synchronous cache providers', () => {
    it('should return values directly for synchronous loaders and hits', () => {
        const cache: SyncCacheProvider<string, number> = LruCache.synchronous(1);
        const loaded: number = cache.get('key', () => 1);

        cache.set('key', loaded);
        expect(cache.get('key', () => 2)).toBe(1);
        cache.delete('key');
        expect(cache.get('key', () => 2)).toBe(2);
    });

    it('should transform synchronous hits before yielding to the caller', async () => {
        const inner = new SyncInMemoryCache<string, string>();
        const output = jest.fn((value: string) => value.toUpperCase());
        const cache = AdaptedCache.transformValues(inner, (value: string) => value, output);

        inner.set('key', 'cached');

        const result = cache.get('key', () => 'miss');

        expect(output).toHaveBeenCalledWith('cached');
        await expect(result).resolves.toBe('CACHED');
        await cache.delete('key');
        await expect(cache.get('key', () => 'miss')).resolves.toBe('MISS');
    });

    it('should preserve synchronous results through wrappers', () => {
        const inner = new SyncInMemoryCache<string, string>();
        const caches: Array<CacheProvider<string, string>> = [
            new AutoSaveCache(inner),
            new BackgroundAutoSaveCache(inner),
            new PrefixedCache(inner, 'prefix'),
            new ErrorResilientCache(inner, new InMemoryLogger()),
            new SharedInFlightCache(inner),
        ];

        for (const cache of caches) {
            expect(cache.set('key', 'cached')).toBeUndefined();
            expect(cache.get('key', () => 'miss')).toBe('cached');
            expect(cache.delete('key')).toBeUndefined();
            expect(cache.get('key', () => 'loaded')).toBe('loaded');
        }
    });

    it('should preserve synchronous writes through time-based caches', async () => {
        const entries = new SyncInMemoryCache<string, TimestampedCacheEntry<string>>();
        const timedCaches = [
            new HoldWhileRevalidateCache({cacheProvider: entries, maxAge: 60}),
            new StaleWhileRevalidateCache({cacheProvider: entries, freshPeriod: 60}),
        ];

        for (const cache of timedCaches) {
            expect(cache.set('key', 'cached')).toBeUndefined();
            await expect(cache.get('key', () => 'miss')).resolves.toBe('cached');
            expect(cache.delete('key')).toBeUndefined();
            await expect(cache.get('key', () => 'loaded')).resolves.toBe('loaded');
        }
    });

    it('should not share completed reads within the same turn', () => {
        const inner = new SyncInMemoryCache<string, number>();
        const cache = new SharedInFlightCache(inner);
        const first = cache.get('key', () => 1);

        inner.set('key', 2);

        const second = cache.get('key', () => 3);

        expect(first).toBe(1);
        expect(second).toBe(2);
    });

    it('should distinguish synchronous provider errors from loader errors', () => {
        const inner = new SyncInMemoryCache<string, string>();
        const cache = new ErrorResilientCache(inner, new InMemoryLogger());
        const error = new Error('failed');
        const fail = jest.fn(() => {
            throw error;
        });

        expect(() => cache.get('key', fail)).toThrow(error);
        expect(fail).toHaveBeenCalledTimes(1);

        jest.spyOn(inner, 'get').mockImplementation(fail);
        jest.spyOn(inner, 'set').mockImplementation(fail);
        jest.spyOn(inner, 'delete').mockImplementation(fail);

        expect(cache.get('key', () => 'fallback')).toBe('fallback');
        expect(cache.set('key', 'value')).toBeUndefined();
        expect(cache.delete('key')).toBeUndefined();
    });

    it('should report a synchronous loader error after returning the default', async () => {
        const errorHandler = jest.fn();
        const error = new Error('failed');
        const cache = new DefaultWhileMissCache({
            provider: new SyncInMemoryCache<string, string>(),
            defaultValue: 'default',
            errorHandler: errorHandler,
        });

        expect(cache.get('key', () => {
            throw error;
        })).toBe('default');

        await new Promise(resolve => {
            setImmediate(resolve);
        });
        expect(errorHandler).toHaveBeenCalledWith('key', error);
    });

    it('should accept async loaders through the synchronous interface', async () => {
        const cache: SyncCacheProvider<string, number> = new SyncInMemoryCache();
        const loader = (): Promise<number> => Promise.resolve(1);

        await expect(cache.get('key', loader)).resolves.toBe(1);
        cache.set('key', 2);
        expect(cache.get('key', loader)).toBe(2);
    });
});
