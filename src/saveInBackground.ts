import type {CacheProvider} from './cacheProvider';

// Providers can throw synchronously before returning a promise.
/** @internal */
export async function saveInBackground<K, V>(
    cache: CacheProvider<K, V>,
    key: K,
    value: V,
    errorHandler: (error: unknown) => void,
): Promise<void> {
    try {
        await cache.set(key, value);
    } catch (error) {
        errorHandler(error);
    }
}
