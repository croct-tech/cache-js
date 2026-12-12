import {saveInBackground} from './saveInBackground';
import type {CacheLoader, CacheProvider} from './cacheProvider';

export type TieredCacheConfiguration<K, V> = {
    local: CacheProvider<K, V>,
    remote: CacheProvider<K, V>,
    errorHandler?: (error: unknown) => void,
};

/**
 * A two-tier cache that serves hot entries from a fast local (in-process) cache
 * and falls back to a shared remote cache (e.g., Redis) on local misses.
 * Remote writes are performed asynchronously in the background.
 */
export class TieredCache<K, V> implements CacheProvider<K, V> {
    private readonly local: CacheProvider<K, V>;

    private readonly remote: CacheProvider<K, V>;

    private readonly errorHandler: (error: unknown) => void;

    public constructor(config: TieredCacheConfiguration<K, V>) {
        this.local = config.local;
        this.remote = config.remote;
        this.errorHandler = config.errorHandler ?? (() => { /* noop */ });
    }

    public get(key: K, loader: CacheLoader<K, V>): Promise<V> {
        return this.local.get(key, async loadKey => {
            const value = await this.remote.get(loadKey, loader);

            await this.local.set(loadKey, value);

            return value;
        });
    }

    public async set(key: K, value: V): Promise<void> {
        await this.local.set(key, value);

        void saveInBackground(this.remote, key, value, this.errorHandler);
    }

    public async delete(key: K): Promise<void> {
        await this.local.delete(key);
        await this.remote.delete(key);
    }
}
