import type {CacheLoader, CacheProvider, SyncCacheProvider} from './cacheProvider';

export class SyncInMemoryCache<K, V> implements SyncCacheProvider<K, V> {
    private readonly cache: Map<K, V>;

    public constructor(cache: Map<K, V> = new Map()) {
        this.cache = cache;
    }

    public get(key: K, loader: (key: K) => V): V;
    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V>;
    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V> {
        return this.cache.has(key) ? this.cache.get(key)! : loader(key);
    }

    public set(key: K, value: V): void {
        this.cache.set(key, value);
    }

    public delete(key: K): void {
        this.cache.delete(key);
    }
}

/** Promise-based API retained for existing callers. */
export class InMemoryCache<V = any, K = string> implements CacheProvider<K, V> {
    private readonly cache: SyncInMemoryCache<K, V>;

    public constructor(cache: SyncInMemoryCache<K, V> = new SyncInMemoryCache()) {
        this.cache = cache;
    }

    public get(key: K, loader: CacheLoader<K, V>): Promise<V> {
        return Promise.resolve(this.cache.get(key, loader));
    }

    public set(key: K, value: V): Promise<void> {
        return Promise.resolve(this.cache.set(key, value));
    }

    public delete(key: K): Promise<void> {
        return Promise.resolve(this.cache.delete(key));
    }
}
