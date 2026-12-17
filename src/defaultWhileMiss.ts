import type {CacheLoader, CacheProvider} from './cacheProvider';

export type Configuration<K, V> = {
    provider: CacheProvider<K, V>,
    defaultValue: V,
    /**
     * Handler for background revalidation errors
     */
    errorHandler?: (key: K, error: Error) => void,
};

export class DefaultWhileMissCache<K, V> implements CacheProvider<K, V> {
    private readonly provider: Configuration<K, V>['provider'];

    private readonly defaultValue: V;

    private readonly errorHandler: (key: K, error: Error) => void;

    public constructor(config: Configuration<K, V>) {
        this.provider = config.provider;
        this.defaultValue = config.defaultValue;
        this.errorHandler = config.errorHandler ?? ((): void => { /* noop */ });
    }

    public async get(key: K, loader: CacheLoader<K, V>): Promise<V> {
        return this.provider.get(key, innerKey => {
            // Schedule loading in the next tick avoiding resolving
            // before the surrounding cache retrieval resolves
            setImmediate(() => {
                Promise.resolve()
                    .then(() => loader(innerKey))
                    .catch(error => this.errorHandler(key, error));
            });

            return Promise.resolve(this.defaultValue);
        });
    }

    public async set(key: K, value: V): Promise<void> {
        return this.provider.set(key, value);
    }

    public async delete(key: K): Promise<void> {
        return this.provider.delete(key);
    }
}
