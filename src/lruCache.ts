import type {CacheLoader, CacheProvider} from './cacheProvider';
import {LruMap} from './lruMap';

/**
 * The value type remains first for compatibility with LruCache<V>.
 */
export class LruCache<V = any, K = string> implements CacheProvider<K, V> {
    private readonly cache: LruMap<K, V>;

    private constructor(capacity: number) {
        this.cache = new LruMap(capacity);
    }

    public static ofCapacity<K = string, V = any>(capacity: number): LruCache<V, K> {
        return new LruCache(capacity);
    }

    public get(key: K, loader: CacheLoader<K, V>): Promise<V> {
        return this.cache.has(key)
            ? Promise.resolve(this.cache.get(key)!)
            : loader(key);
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
