import type {CacheLoader, CacheProvider} from './cacheProvider';

/**
 * A cache provider that automatically caches loaded values.
 */
export class AutoSaveCache<K, V> implements CacheProvider<K, V> {
    private readonly cacheProvider: CacheProvider<K, V>;

    public constructor(cacheProvider: CacheProvider<K, V>) {
        this.cacheProvider = cacheProvider;
    }

    public async get(key: K, loader: CacheLoader<K, V>): Promise<V> {
        return this.cacheProvider.get(key, async () => {
            const value = await loader(key);

            await this.cacheProvider.set(key, value);

            return value;
        });
    }

    public async set(key: K, value: V): Promise<void> {
        return this.cacheProvider.set(key, value);
    }

    public async delete(key: K): Promise<void> {
        return this.cacheProvider.delete(key);
    }
}
