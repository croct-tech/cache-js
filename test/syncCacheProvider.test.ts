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
    });

    it('should compose with wrappers that await the underlying provider', async () => {
        const inner = new SyncInMemoryCache<string, string>();
        const entries = new SyncInMemoryCache<string, TimestampedCacheEntry<string>>();
        const caches: Array<CacheProvider<string, string>> = [
            new AutoSaveCache(inner),
            new BackgroundAutoSaveCache(inner),
            new PrefixedCache(inner, 'prefix'),
            new ErrorResilientCache(inner, new InMemoryLogger()),
            AdaptedCache.transformKeys(inner, (key: string) => key.toUpperCase()),
            new HoldWhileRevalidateCache({cacheProvider: entries, maxAge: 60}),
            new StaleWhileRevalidateCache({cacheProvider: entries, freshPeriod: 60}),
        ];

        for (const cache of caches) {
            await cache.set('key', 'cached');

            const hit = await cache.get('key', () => 'miss');

            expect(hit).toBe('cached');
            await cache.delete('key');

            const miss = await cache.get('key', () => 'loaded');

            expect(miss).toBe('loaded');
        }
    });

    it('should not share completed reads within the same turn', async () => {
        const inner = new SyncInMemoryCache<string, number>();
        const cache = new SharedInFlightCache(inner);
        const first = cache.get('key', () => 1);

        inner.set('key', 2);

        const second = cache.get('key', () => 3);

        await expect(first).resolves.toBe(1);
        await expect(second).resolves.toBe(2);
    });

    it('should distinguish synchronous provider errors from loader errors', async () => {
        const inner = new SyncInMemoryCache<string, string>();
        const cache = new ErrorResilientCache(inner, new InMemoryLogger());
        const error = new Error('failed');
        const fail = jest.fn(() => {
            throw error;
        });

        await expect(cache.get('key', fail)).rejects.toBe(error);
        expect(fail).toHaveBeenCalledTimes(1);

        jest.spyOn(inner, 'get').mockImplementation(fail);
        jest.spyOn(inner, 'set').mockImplementation(fail);
        jest.spyOn(inner, 'delete').mockImplementation(fail);

        await expect(cache.get('key', () => 'fallback')).resolves.toBe('fallback');
        await expect(cache.set('key', 'value')).resolves.toBeUndefined();
        await expect(cache.delete('key')).resolves.toBeUndefined();
    });

    it('should report a synchronous loader error after returning the default', async () => {
        const errorHandler = jest.fn();
        const error = new Error('failed');
        const cache = new DefaultWhileMissCache({
            provider: new SyncInMemoryCache<string, string>(),
            defaultValue: 'default',
            errorHandler: errorHandler,
        });

        await expect(cache.get('key', () => {
            throw error;
        })).resolves.toBe('default');

        await new Promise(resolve => {
            setImmediate(resolve);
        });
        expect(errorHandler).toHaveBeenCalledWith('key', error);
    });
});
