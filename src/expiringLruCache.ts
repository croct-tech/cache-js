import type {Clock} from '@croct/time';
import {DefaultClockProvider} from '@croct/time/defaultClockProvider';
import {epochMillis} from './epochMillis';
import type {CacheLoader, SyncCacheProvider} from './cacheProvider';
import {LruMap} from './lruMap';

type ExpiringEntry<V> = {
    value: V,
    expiresAt: number,
};

/**
 * An in-memory LRU cache with per-entry TTL expiration.
 */
export class ExpiringLruCache<K, V> implements SyncCacheProvider<K, V> {
    private readonly cache: LruMap<K, ExpiringEntry<V>>;

    private readonly ttlMillis: number;

    private readonly clock: Clock;

    private constructor(cache: LruMap<K, ExpiringEntry<V>>, ttlSeconds: number, clock: Clock) {
        this.clock = clock;
        this.cache = cache;
        this.ttlMillis = ttlSeconds * 1000;
    }

    public static ofCapacity<K, V>(
        capacity: number,
        ttlSeconds: number,
        clock: Clock = DefaultClockProvider.getClock(),
    ): ExpiringLruCache<K, V> {
        if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0) {
            throw new Error('LRU TTL must be a positive finite number.');
        }

        return new ExpiringLruCache(LruMap.ofCapacity<K, ExpiringEntry<V>>(capacity), ttlSeconds, clock);
    }

    public get(key: K, loader: (key: K) => V): V;
    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V>;
    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V> {
        const entry = this.cache.get(key);

        if (entry !== undefined) {
            if (epochMillis(this.clock) < entry.expiresAt) {
                return entry.value;
            }

            this.cache.delete(key);
        }

        return loader(key);
    }

    public set(key: K, value: V): void {
        this.cache.set(key, {
            value: value,
            expiresAt: epochMillis(this.clock) + this.ttlMillis,
        });
    }

    public delete(key: K): void {
        this.cache.delete(key);
    }
}
