import {epochMillis} from './epochMillis';
import type {CacheLoader, CacheProvider} from './cacheProvider';
import {LruMap} from './lruMap';

type ExpiringEntry<V> = {
    value: V,
    expiresAt: number,
};

/**
 * An in-memory LRU cache with per-entry TTL expiration.
 */
export class ExpiringLruCache<K, V> implements CacheProvider<K, V> {
    private readonly cache: LruMap<K, ExpiringEntry<V>>;

    private readonly ttlMillis: number;

    public constructor(capacity: number, ttlSeconds: number) {
        this.cache = new LruMap(capacity);
        this.ttlMillis = ttlSeconds * 1000;
    }

    public get(key: K, loader: CacheLoader<K, V>): Promise<V> {
        const entry = this.cache.get(key);

        if (entry !== undefined) {
            if (epochMillis() < entry.expiresAt) {
                return Promise.resolve(entry.value);
            }

            this.cache.delete(key);
        }

        return loader(key);
    }

    public set(key: K, value: V): Promise<void> {
        this.cache.set(key, {
            value: value,
            expiresAt: epochMillis() + this.ttlMillis,
        });

        return Promise.resolve();
    }

    public delete(key: K): Promise<void> {
        this.cache.delete(key);

        return Promise.resolve();
    }
}
