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
        this.tiers = [...config.tiers];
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

        let missed = false;
        const result = tier.get(key, loadKey => {
            missed = true;

            return this.read(index + 1, loadKey, loader);
        });

        if (index === 0 || missed) {
            return result;
        }

        return mapResult(result, value => {
            // An asynchronous provider may invoke its loader after get returns.
            if (!missed) {
                this.promote(key, value, tier);
            }

            return value;
        });
    }

    /** @internal */
    public promote(key: K, value: V, source: CacheProvider<K, V>): void {
        for (const tier of this.tiers) {
            if (tier === source) {
                break;
            }

            void saveInBackground(tier, key, value, this.errorHandler);
        }
    }

    public set(key: K, value: V): void | Promise<void> {
        const [first, ...others] = this.tiers;

        return mapResult(first?.set(key, value), () => {
            for (const tier of others) {
                void saveInBackground(tier, key, value, this.errorHandler);
            }
        });
    }

    public async delete(key: K): Promise<void> {
        await Promise.all(this.tiers.map(async tier => tier.delete(key)));
    }
}
