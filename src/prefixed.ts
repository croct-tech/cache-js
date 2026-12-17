import type {CacheLoader, CacheProvider} from './cacheProvider';

/**
 * A cache that prefixes keys with a string.
 */
export class PrefixedCache<V> implements CacheProvider<string, V> {
    private readonly inner: CacheProvider<string, V>;

    private readonly prefix: string;

    public constructor(inner: CacheProvider<string, V>, prefix: string) {
        this.inner = inner;
        this.prefix = prefix;
    }

    public async get(key: string, loader: CacheLoader<string, V>): Promise<V> {
        return this.inner.get(`${this.prefix}/${key}`, () => loader(key));
    }

    public async set(key: string, value: V): Promise<void> {
        return this.inner.set(`${this.prefix}/${key}`, value);
    }

    public async delete(key: string): Promise<void> {
        return this.inner.delete(`${this.prefix}/${key}`);
    }
}
