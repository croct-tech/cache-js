import {isPromiseLike} from './result';
import type {CacheLoader, CacheProvider} from './cacheProvider';

/**
 * A cache that shares in-flight requests between callers.
 *
 * The scenario target by this cache is as follows:
 * - Caller 1 requests the entry key A.
 * - While the underlying cache is processing that request, possibly waiting
 *   for IO, a caller 2 requests the entry for the same key A.
 * - This cache will return a reference to the same Promise returned to caller 1.
 *
 * Wrapping a cache with a `SharedInFlightCache` ensures that the same entry
 * is not created twice. In the example above, if the entry was not present in
 * the cache the loader would be called twice and, if the cache auto-saves,
 * the cache entry would also be written twice.
 * With this wrapper, the loaders would only be called once, and the entry
 * would also be saved once, if the cache auto-saves.
 */
export class SharedInFlightCache<T, K = string> implements CacheProvider<K, T> {
    private readonly inner: CacheProvider<K, T>;

    private readonly pending = new Map<K, Promise<T>>();

    public constructor(inner: CacheProvider<K, T>) {
        this.inner = inner;
    }

    public get(key: K, loader: CacheLoader<K, T>): T | Promise<T> {
        const pending = this.pending.get(key);

        if (pending !== undefined) {
            return pending;
        }

        const result = this.inner.get(key, loader);

        if (!isPromiseLike(result)) {
            return result;
        }

        const promise = Promise.resolve(result).finally(() => this.pending.delete(key));

        this.pending.set(key, promise);

        return promise;
    }

    public set(key: K, value: T): void | Promise<void> {
        return this.inner.set(key, value);
    }

    public delete(key: K): void | Promise<void> {
        return this.inner.delete(key);
    }
}
