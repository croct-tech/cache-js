import type {Log, Logger} from '@croct/logging';
import {extractErrorMessage, LogLevel} from '@croct/logging';
import {isPromiseLike} from './result';
import type {CacheLoader, CacheProvider} from './cacheProvider';

function recover<T>(operation: () => T | Promise<T>, handle: (error: unknown) => T | Promise<T>): T | Promise<T> {
    try {
        const result = operation();

        return isPromiseLike(result) ? Promise.resolve(result).catch(handle) : result;
    } catch (error) {
        return handle(error);
    }
}

type CacheErrorLog = Log<{
    errorMessage: string,
    errorStack?: string,
}>;

/**
 * A wrapper that indicates the wrapped error originated on the fresh data loader.
 *
 * This allows the error handling logic to differentiate an error that originated on the
 * wrapped cache provider from an error that originated from the caller-provider data loader.
 */
class LoaderError extends Error {
    public readonly internal: unknown;

    public constructor(internal: unknown) {
        super('Loader error.');
        this.internal = internal;
    }
}

/**
 * A cache wrapper that prevents any error from the wrapped cache from propagating to the caller.
 *
 * Errors retrieving values from the cache behave as a cache miss.
 * Errors retrieving a fresh value from the loader are propagated unchanged.
 */
export class ErrorResilientCache<K, V> implements CacheProvider<K, V> {
    private readonly cache: CacheProvider<K, V>;

    private readonly logger: Logger<CacheErrorLog>;

    public constructor(cache: CacheProvider<K, V>, logger: Logger<CacheErrorLog>) {
        this.cache = cache;
        this.logger = logger;
    }

    public get(key: K, loader: CacheLoader<K, V>): V | Promise<V> {
        const load = (loaderKey: K): V | Promise<V> => recover(() => loader(loaderKey), error => {
            throw new LoaderError(error);
        });

        return recover(() => this.cache.get(key, load), error => {
            if (error instanceof LoaderError) {
                this.logLoaderError(error.internal);

                throw error.internal;
            }

            this.logProviderError(error);

            return loader(key);
        });
    }

    public set(key: K, value: V): void | Promise<void> {
        return recover(() => this.cache.set(key, value), error => this.logProviderError(error));
    }

    public delete(key: K): void | Promise<void> {
        return recover(() => this.cache.delete(key), error => this.logProviderError(error));
    }

    private logLoaderError(error: unknown): void {
        this.logger.log({
            level: LogLevel.ERROR,
            message: 'Error detected on cache loader.',
            details: {
                errorMessage: extractErrorMessage(error),
                errorStack: error instanceof Error ? error.stack : undefined,
            },
        });
    }

    private logProviderError(error: unknown): void {
        this.logger.log({
            level: LogLevel.ERROR,
            message: 'Suppressed error on cache operation',
            details: {
                errorMessage: extractErrorMessage(error),
                errorStack: error instanceof Error ? error.stack : undefined,
            },
        });
    }
}
