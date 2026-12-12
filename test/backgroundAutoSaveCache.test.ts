import {InMemoryCache, BackgroundAutoSaveCache} from '../src';

describe('A cache wrapper that saves loaded values in the background', () => {
    it('should return the cached value on hit without invoking the loader', async () => {
        const inner = new InMemoryCache<string>();

        await inner.set('key', 'cached');

        const cache = new BackgroundAutoSaveCache(inner);
        const loader = jest.fn().mockResolvedValue('fresh');

        await expect(cache.get('key', loader)).resolves.toBe('cached');
        expect(loader).not.toHaveBeenCalled();
    });

    it('should return immediately on miss and persist in the background', async () => {
        let resolveSet!: () => void;
        const inner = new InMemoryCache<string>();
        const setSpy = jest.spyOn(inner, 'set').mockImplementation(
            () => new Promise<void>(resolve => {
                resolveSet = resolve;
            }),
        );

        const cache = new BackgroundAutoSaveCache(inner);
        const loader = jest.fn().mockResolvedValue('loaded');

        // Resolves even though inner.set has not completed yet.
        await expect(cache.get('key', loader)).resolves.toBe('loaded');
        expect(setSpy).toHaveBeenCalledWith('key', 'loaded');

        resolveSet();
    });

    it('should report background save errors to the error handler', async () => {
        const inner = new InMemoryCache<string>();
        const writeError = new Error('Write failed');

        jest.spyOn(inner, 'set').mockRejectedValueOnce(writeError);

        const errorHandler = jest.fn();
        const cache = new BackgroundAutoSaveCache(inner, errorHandler);

        await expect(cache.get('key', () => Promise.resolve('value'))).resolves.toBe('value');

        await new Promise(resolve => {
            setImmediate(resolve);
        });

        expect(errorHandler).toHaveBeenCalledWith(writeError);
    });

    it('should delegate set and delete to the inner cache', async () => {
        const inner = new InMemoryCache<string>();
        const cache = new BackgroundAutoSaveCache(inner);

        await cache.set('key', 'value');
        await expect(inner.get('key', () => Promise.resolve('miss'))).resolves.toBe('value');

        await cache.delete('key');
        await expect(inner.get('key', () => Promise.resolve('miss'))).resolves.toBe('miss');
    });
});
