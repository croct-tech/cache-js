import {mapResult} from './result';
import {saveInBackground} from './saveInBackground';
import type {CacheLoader, CacheProvider} from './cacheProvider';

type ErrorHandler = (error: unknown) => void;

/**
 * A cache provider that saves loaded values in the background without blocking the caller.
 */
export class BackgroundAutoSaveCache<K, V> implements CacheProvider<K, V> {
    private readonly cacheProvider: CacheProvider<K, V>;

    private readonly errorHandler: ErrorHandler;

    public constructor(cacheProvider: CacheProvider<K, V>, errorHandler: ErrorHandler = () => { /* noop */ }) {
        this.cacheProvider = cacheProvider;
        this.errorHandler = errorHandler;
    }

    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V> {
        return this.cacheProvider.get(
            key,
            loadKey => mapResult(loader(loadKey), value => {
                void saveInBackground(this.cacheProvider, loadKey, value, this.errorHandler);

                return value;
            }),
        );
    }

    public set(key: K, value: V): void | Promise<void> {
        return this.cacheProvider.set(key, value);
    }

    public delete(key: K): void | Promise<void> {
        return this.cacheProvider.delete(key);
    }
}
