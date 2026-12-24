import {InMemoryCache, SyncInMemoryCache} from './inMemory';
import {LruMap} from './lruMap';

/** The value type remains first for compatibility with LruCache<V>. */
export class LruCache<V = any, K = string> extends InMemoryCache<V, K> {
    private constructor(cache: SyncInMemoryCache<K, V>) {
        super(cache);
    }

    public static ofCapacity<K = string, V = any>(capacity: number): LruCache<V, K> {
        return new LruCache(LruCache.synchronous<K, V>(capacity));
    }

    public static synchronous<K = string, V = any>(capacity: number): SyncInMemoryCache<K, V> {
        return new SyncInMemoryCache(LruMap.ofCapacity<K, V>(capacity));
    }
}
