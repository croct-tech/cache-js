import type {Clock} from '@croct/time';
import {Instant} from '@croct/time';
import {saveInBackground} from './saveInBackground';
import {epochMillis} from './epochMillis';
import type {CacheLoader, CacheProvider} from './cacheProvider';
import {LruMap} from './lruMap';
import type {TimestampedCacheEntry} from './timestampedCacheEntry';

export type NonBlockingStaleWhileRevalidateConfiguration<K, V> = {
    cacheProvider: CacheProvider<K, TimestampedCacheEntry<V>>,
    /**
     * Optional remote tier checked during background revalidation before invoking the loader,
     * allowing this node to pick up fresh entries populated by other instances.
     */
    remoteCacheProvider?: CacheProvider<K, TimestampedCacheEntry<V>>,
    /**
     * Optional in-memory capacity for a synchronous fast-path L1 map checked before
     * invoking `cacheProvider.get(...)`, avoiding async wrapper overhead on hot hits.
     */
    localCapacity?: number,
    freshPeriod: number,
    clock?: Clock,
    errorHandler?: (error: unknown) => void,
};

/**
 * A stale-while-revalidate cache that:
 * 1. Serves hot hits directly from an optional synchronous in-memory LRU map.
 * 2. Writes newly loaded values to the backing cache in the background without blocking the caller.
 * 3. Deduplicates concurrent background revalidations for the same key to prevent thundering herds.
 * 4. Preserves original entry timestamps across local/remote tiers so freshness windows never double.
 */
export class NonBlockingStaleWhileRevalidateCache<K, V> implements CacheProvider<K, V> {
    private readonly cacheProvider: CacheProvider<K, TimestampedCacheEntry<V>>;

    private readonly remoteCacheProvider?: CacheProvider<K, TimestampedCacheEntry<V>>;

    private readonly localCache?: LruMap<K, TimestampedCacheEntry<V>>;

    private readonly freshPeriodMillis: number;

    private readonly clock?: Clock;

    private readonly errorHandler: (error: unknown) => void;

    private readonly revalidating = new Set<K>();

    public constructor(config: NonBlockingStaleWhileRevalidateConfiguration<K, V>) {
        this.cacheProvider = config.cacheProvider;
        this.remoteCacheProvider = config.remoteCacheProvider;

        if (config.localCapacity !== undefined && config.localCapacity !== 0) {
            this.localCache = new LruMap(config.localCapacity);
        }

        this.freshPeriodMillis = config.freshPeriod * 1000;
        this.clock = config.clock;
        this.errorHandler = config.errorHandler ?? (() => { /* noop */ });
    }

    public get(key: K, loader: CacheLoader<K, V>): Promise<V> {
        const nowMillis = epochMillis(this.clock);

        if (this.localCache !== undefined) {
            const localEntry = this.localCache.get(key);

            if (localEntry !== undefined) {
                if (nowMillis - localEntry.timestamp.toEpochMillis() > this.freshPeriodMillis) {
                    this.scheduleRevalidation(key, nowMillis, loader);
                }

                return Promise.resolve(localEntry.value);
            }
        }

        return this.getFromBackingCache(key, nowMillis, loader);
    }

    public set(key: K, value: V): Promise<void> {
        const now = Instant.ofEpochMilli(epochMillis(this.clock));

        const entry = {value: value, timestamp: now};

        this.localCache?.set(key, entry);

        return this.cacheProvider.set(key, entry);
    }

    public delete(key: K): Promise<void> {
        this.localCache?.delete(key);

        return this.cacheProvider.delete(key);
    }

    private async getFromBackingCache(key: K, nowMillis: number, loader: CacheLoader<K, V>): Promise<V> {
        const loadAndSaveInBackground = async (): Promise<TimestampedCacheEntry<V>> => {
            const entry: TimestampedCacheEntry<V> = {
                value: await loader(key),
                timestamp: Instant.ofEpochMilli(nowMillis),
            };

            void saveInBackground(this.cacheProvider, key, entry, this.errorHandler);

            return entry;
        };

        const possiblyStaleEntry = await this.cacheProvider.get(key, loadAndSaveInBackground);
        const entryTimestampMillis = possiblyStaleEntry.timestamp.toEpochMillis();

        this.localCache?.set(key, possiblyStaleEntry);

        if (nowMillis - entryTimestampMillis > this.freshPeriodMillis) {
            this.scheduleRevalidation(key, nowMillis, loader);
        }

        return possiblyStaleEntry.value;
    }

    private scheduleRevalidation(key: K, nowMillis: number, loader: CacheLoader<K, V>): void {
        if (this.revalidating.has(key)) {
            return;
        }

        this.revalidating.add(key);

        this.revalidate(key, nowMillis, loader)
            .catch(this.errorHandler)
            .finally(() => {
                this.revalidating.delete(key);
            });
    }

    private async revalidate(key: K, nowMillis: number, loader: CacheLoader<K, V>): Promise<void> {
        let loaded = false;

        const load = async (): Promise<TimestampedCacheEntry<V>> => {
            loaded = true;

            return {value: await loader(key), timestamp: Instant.ofEpochMilli(nowMillis)};
        };

        let entry = this.remoteCacheProvider === undefined
            ? await load()
            : await this.remoteCacheProvider.get(key, load);

        if (!loaded && nowMillis - entry.timestamp.toEpochMillis() > this.freshPeriodMillis) {
            entry = await load();
        }

        this.localCache?.set(key, entry);

        // A peer hit already exists remotely. Preserve its timestamp when populating a separate backing tier.
        if (loaded || (this.localCache === undefined && this.cacheProvider !== this.remoteCacheProvider)) {
            await this.cacheProvider.set(key, entry);
        }
    }
}
