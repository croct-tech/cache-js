import {InMemoryCache, SyncInMemoryCache, TieredCache} from '../src';

describe('An ordered tiered cache', () => {
    it('should return local hits without touching the remote cache', async () => {
        const local = new InMemoryCache<string>();
        const remote = new InMemoryCache<string>();

        await local.set('k', 'local-val');
        jest.spyOn(remote, 'get');

        const cache = new TieredCache({tiers: [local, remote]});

        await expect(cache.get('k', () => Promise.resolve('origin'))).resolves.toBe('local-val');
        expect(remote.get).not.toHaveBeenCalled();
    });

    it('should populate local cache on remote hit', async () => {
        const local = new InMemoryCache<string>();
        const remote = new InMemoryCache<string>();

        await remote.set('k', 'remote-val');

        const cache = new TieredCache({tiers: [local, remote]});
        const loader = jest.fn().mockResolvedValue('origin');

        await expect(cache.get('k', loader)).resolves.toBe('remote-val');
        expect(loader).not.toHaveBeenCalled();
        await expect(local.get('k', () => Promise.resolve('miss'))).resolves.toBe('remote-val');
    });

    it('should update local cache immediately and remote cache in background on set', async () => {
        const local = new InMemoryCache<string>();
        const remote = new InMemoryCache<string>();
        const error = new Error('Redis down');

        jest.spyOn(remote, 'set').mockRejectedValueOnce(error);

        const errorHandler = jest.fn();
        const cache = new TieredCache({tiers: [local, remote], errorHandler: errorHandler});

        await cache.set('k', 'val');
        await expect(local.get('k', () => Promise.resolve('miss'))).resolves.toBe('val');

        await new Promise(resolve => {
            setImmediate(resolve);
        });

        expect(errorHandler).toHaveBeenCalledWith(error);
    });

    it('should delete from both tiers', async () => {
        const local = new InMemoryCache<string>();
        const remote = new InMemoryCache<string>();
        const cache = new TieredCache({tiers: [local, remote]});

        await local.set('k', 'v');
        await remote.set('k', 'v');

        await cache.delete('k');

        await expect(local.get('k', () => Promise.resolve('miss'))).resolves.toBe('miss');
        await expect(remote.get('k', () => Promise.resolve('miss'))).resolves.toBe('miss');
    });

    it('should pass through to the loader with no tiers', async () => {
        const cache = new TieredCache<string, string>({tiers: []});

        await cache.set('key', 'unused');
        expect(cache.get('key', key => key)).toBe('key');
        await cache.delete('key');
    });

    it('should promote a hit through every missed tier synchronously', async () => {
        const first = new SyncInMemoryCache<string, string>();
        const second = new SyncInMemoryCache<string, string>();
        const third = new SyncInMemoryCache<string, string>();
        const cache = new TieredCache({tiers: [first, second, third]});

        third.set('key', 'cached');

        expect(cache.get('key', () => 'miss')).toBe('cached');
        expect(first.get('key', () => 'miss')).toBe('cached');
        expect(second.get('key', () => 'miss')).toBe('cached');

        await cache.delete('key');
        expect(cache.get('key', () => 'miss')).toBe('miss');
    });

    it('should keep writing later tiers when a background provider throws synchronously', async () => {
        const first = new SyncInMemoryCache<string, string>();
        const second = new SyncInMemoryCache<string, string>();
        const third = new InMemoryCache<string>();
        const errorHandler = jest.fn();
        const error = new Error('write failed');
        const cache = new TieredCache({tiers: [first, second, third], errorHandler: errorHandler});

        jest.spyOn(second, 'set').mockImplementation(() => {
            throw error;
        });

        await cache.set('key', 'value');
        expect(errorHandler).toHaveBeenCalledWith(error);
        expect(first.get('key', () => 'miss')).toBe('value');
        await expect(third.get('key', () => 'miss')).resolves.toBe('value');
    });

    it('should leave every tier untouched on a full miss', async () => {
        const first = new SyncInMemoryCache<string, string>();
        const last = new InMemoryCache<string>();
        const cache = new TieredCache({tiers: [first, last]});

        jest.spyOn(first, 'set');
        jest.spyOn(last, 'set');

        await expect(cache.get('key', () => 'loaded')).resolves.toBe('loaded');
        expect(first.set).not.toHaveBeenCalled();
        expect(last.set).not.toHaveBeenCalled();
    });

    it('should serve a later hit even when promotion fails', async () => {
        const first = new InMemoryCache<string>();
        const last = new SyncInMemoryCache<string, string>();
        const errorHandler = jest.fn();
        const error = new Error('promotion failed');
        const cache = new TieredCache({tiers: [first, last], errorHandler: errorHandler});

        last.set('key', 'cached');
        jest.spyOn(first, 'set').mockRejectedValue(error);

        await expect(cache.get('key', () => 'miss')).resolves.toBe('cached');
        expect(errorHandler).toHaveBeenCalledWith(error);
    });

    it('should skip promotion when a tier invokes its loader asynchronously', async () => {
        const first = new SyncInMemoryCache<string, string>();
        const last = new InMemoryCache<string>();

        jest.spyOn(first, 'set');
        jest.spyOn(last, 'get').mockImplementation(async (key, loader) => {
            await Promise.resolve();

            return loader(key);
        });

        const cache = new TieredCache({tiers: [first, last]});

        await expect(cache.get('key', () => 'miss')).resolves.toBe('miss');
        expect(first.set).not.toHaveBeenCalled();
    });

    it('should skip later writes when the first tier fails', async () => {
        const first = new InMemoryCache<string>();
        const last = new InMemoryCache<string>();
        const error = new Error('failed');
        const cache = new TieredCache({tiers: [first, last]});

        jest.spyOn(first, 'set').mockRejectedValue(error);
        jest.spyOn(last, 'set');

        await expect(cache.set('key', 'value')).rejects.toBe(error);
        expect(last.set).not.toHaveBeenCalled();
    });
});
