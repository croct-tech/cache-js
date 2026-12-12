import type {CacheLoader, CacheProvider} from './cacheProvider';

/**
 * An in-memory cache keyed by object identity via a WeakMap.
 *
 * Entries are automatically garbage-collected when the key object is no longer referenced
 * (for example, when evicted from an upstream LRU cache).
 */
export class WeakMapCache<K extends object, V> implements CacheProvider<K, V> {
    private readonly cache = new WeakMap<K, V>();

    public get(key: K, loader: CacheLoader<K, V>): Promise<V> {
        if (this.cache.has(key)) {
            return Promise.resolve(this.cache.get(key)!);
        }

        return loader(key).then(value => {
            this.cache.set(key, value);

            return value;
        });
    }

    public set(key: K, value: V): Promise<void> {
        this.cache.set(key, value);

        return Promise.resolve();
    }

    public delete(key: K): Promise<void> {
        this.cache.delete(key);

        return Promise.resolve();
    }
}
