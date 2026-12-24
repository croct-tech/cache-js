import {mapResult} from './result';
import type {CacheLoader, SyncCacheProvider} from './cacheProvider';

/**
 * An in-memory cache keyed by object identity via a WeakMap.
 *
 * Entries are automatically garbage-collected when the key object is no longer referenced
 * (for example, when evicted from an upstream LRU cache).
 */
export class WeakMapCache<K extends object, V> implements SyncCacheProvider<K, V> {
    private readonly cache = new WeakMap<K, V>();

    public get(key: K, loader: (key: K) => V): V;
    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V>;
    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V> {
        if (this.cache.has(key)) {
            return this.cache.get(key)!;
        }

        const result = loader(key);

        return mapResult(result, value => {
            this.cache.set(key, value);

            return value;
        });
    }

    public set(key: K, value: V): void {
        this.cache.set(key, value);
    }

    public delete(key: K): void {
        this.cache.delete(key);
    }
}
