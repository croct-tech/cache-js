import {mapResult} from './result';
import type {CacheLoader, CacheProvider} from './cacheProvider';

/**
 * A cache provider that automatically caches loaded values.
 */
export class AutoSaveCache<K, V> implements CacheProvider<K, V> {
    private readonly cacheProvider: CacheProvider<K, V>;

    public constructor(cacheProvider: CacheProvider<K, V>) {
        this.cacheProvider = cacheProvider;
    }

    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V> {
        return this.cacheProvider.get(
            key,
            () => mapResult(
                loader(key),
                value => mapResult(this.cacheProvider.set(key, value), () => value),
            ),
        );
    }

    public set(key: K, value: V): void | Promise<void> {
        return this.cacheProvider.set(key, value);
    }

    public delete(key: K): void | Promise<void> {
        return this.cacheProvider.delete(key);
    }
}
