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

    private constructor(cache: LruMap<K, ExpiringEntry<V>>, ttlSeconds: number) {
        this.cache = cache;
        this.ttlMillis = ttlSeconds * 1000;
    }

    public static ofCapacity<K, V>(capacity: number, ttlSeconds: number): ExpiringLruCache<K, V> {
        return new ExpiringLruCache(LruMap.ofCapacity<K, ExpiringEntry<V>>(capacity), ttlSeconds);
    }

    public get(key: K, loader: (key: K) => V): V;
    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V>;
    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V> {
        const entry = this.cache.get(key);

        if (entry !== undefined) {
            if (epochMillis() < entry.expiresAt) {
                return entry.value;
            }

            this.cache.delete(key);
        }

        return loader(key);
    }

    public set(key: K, value: V): void {
        this.cache.set(key, {
            value: value,
            expiresAt: epochMillis() + this.ttlMillis,
        });
    }

    public delete(key: K): void {
        this.cache.delete(key);
    }
}
