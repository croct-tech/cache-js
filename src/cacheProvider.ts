export type CacheLoader<K, V> = (key: K) => V | Promise<V>;

export interface CacheProvider<K, V> {
    /** Returns the cached value or calls the loader on a miss. */
    get(key: K, loader: CacheLoader<K, V>): V | Promise<V>;

    delete(key: K): void | Promise<void>;

    set(key: K, value: V): void | Promise<void>;
}

/** Operations are synchronous unless a miss invokes an asynchronous loader. */
export interface SyncCacheProvider<K, V> extends CacheProvider<K, V> {
    get(key: K, loader: (key: K) => V): V;
    get(key: K, loader: CacheLoader<K, V>): V | Promise<V>;
    delete(key: K): void;
    set(key: K, value: V): void;
}
