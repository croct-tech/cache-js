import type {Clock} from '@croct/time';
import {Instant} from '@croct/time';
import {DefaultClockProvider} from '@croct/time/defaultClockProvider';
import {TieredCache} from './tieredCache';
import {saveInBackground} from './saveInBackground';
import {epochMillis} from './epochMillis';
import type {CacheLoader, CacheProvider} from './cacheProvider';
import {mapResult} from './result';
import type {TimestampedCacheEntry} from './timestampedCacheEntry';

export type NonBlockingStaleWhileRevalidateConfiguration<K, V> = {
    cacheProvider: CacheProvider<K, TimestampedCacheEntry<V>>,
    /**
     * Optional remote tier checked during background revalidation before invoking the loader,
     * allowing this node to pick up fresh entries populated by other instances.
     */
    remoteCacheProvider?: CacheProvider<K, TimestampedCacheEntry<V>>,
    freshPeriod: number,
    clock?: Clock,
    errorHandler?: (error: unknown) => void,
};

/** Serves stale entries while a single background refresh per key is in flight. */
export class NonBlockingStaleWhileRevalidateCache<K, V> implements CacheProvider<K, V> {
    private readonly cacheProvider: CacheProvider<K, TimestampedCacheEntry<V>>;

    private readonly remoteCacheProvider?: CacheProvider<K, TimestampedCacheEntry<V>>;

    private readonly freshPeriodMillis: number;

    private readonly clock: Clock;

    private readonly errorHandler: (error: unknown) => void;

    private readonly revalidating = new Set<K>();

    public constructor(config: NonBlockingStaleWhileRevalidateConfiguration<K, V>) {
        this.cacheProvider = config.cacheProvider;
        this.remoteCacheProvider = config.remoteCacheProvider;

        this.freshPeriodMillis = config.freshPeriod * 1000;
        this.clock = config.clock ?? DefaultClockProvider.getClock();
        this.errorHandler = config.errorHandler ?? (() => { /* noop */ });
    }

    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V> {
        const nowMillis = epochMillis(this.clock);

        const result = this.cacheProvider.get(
            key,
            () => mapResult(loader(key), value => {
                const entry = {value: value, timestamp: Instant.ofEpochMilli(nowMillis)};

                void saveInBackground(this.cacheProvider, key, entry, this.errorHandler);

                return entry;
            }),
        );

        return mapResult(result, entry => {
            if (nowMillis - entry.timestamp.toEpochMillis() > this.freshPeriodMillis) {
                this.scheduleRevalidation(key, nowMillis, loader);
            }

            return entry.value;
        });
    }

    public set(key: K, value: V): void | Promise<void> {
        return this.cacheProvider.set(key, {value: value, timestamp: Instant.ofEpochMilli(epochMillis(this.clock))});
    }

    public delete(key: K): void | Promise<void> {
        return this.cacheProvider.delete(key);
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

        if (!loaded && this.cacheProvider === this.remoteCacheProvider) {
            return;
        }

        if (!loaded && this.remoteCacheProvider !== undefined && this.cacheProvider instanceof TieredCache) {
            this.cacheProvider.promote(key, entry, this.remoteCacheProvider);
        } else {
            await this.cacheProvider.set(key, entry);
        }
    }
}
