import {saveInBackground} from './saveInBackground';
import type {CacheLoader, CacheProvider} from './cacheProvider';
import {mapResult} from './result';

export type TieredCacheConfiguration<K, V> = {
    tiers: ReadonlyArray<CacheProvider<K, V>>,
    errorHandler?: (error: unknown) => void,
};

/** Reads in order, populating missed tiers on the way back. */
export class TieredCache<K, V> implements CacheProvider<K, V> {
    private readonly tiers: ReadonlyArray<CacheProvider<K, V>>;

    private readonly errorHandler: (error: unknown) => void;

    public constructor(config: TieredCacheConfiguration<K, V>) {
        this.tiers = config.tiers;
        this.errorHandler = config.errorHandler ?? (() => { /* noop */ });
    }

    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V> {
        return this.read(0, key, loader);
    }

    private read(index: number, key: K, loader: CacheLoader<K, V>): V | Promise<V> {
        const tier = this.tiers[index];

        if (tier === undefined) {
            return loader(key);
        }

        if (index === this.tiers.length - 1) {
            return tier.get(key, loader);
        }

        return tier.get(key, loadKey => {
            const result = this.read(index + 1, loadKey, loader);

            return mapResult(result, value => mapResult(tier.set(loadKey, value), () => value));
        });
    }

    public async set(key: K, value: V): Promise<void> {
        const [first, ...others] = this.tiers;

        if (first !== undefined) {
            await first.set(key, value);
        }

        for (const tier of others) {
            void saveInBackground(tier, key, value, this.errorHandler);
        }
    }

    public async delete(key: K): Promise<void> {
        await Promise.all(this.tiers.map(async tier => tier.delete(key)));
    }
}
