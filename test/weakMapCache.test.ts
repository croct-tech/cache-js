import {WeakMapCache} from '../src';

describe('A WeakMap-backed object-identity cache', () => {
    it('should cache values by key object reference and support set and delete', async () => {
        const cache = new WeakMapCache<object, string>();
        const key = {id: 1};
        const loader = jest.fn().mockResolvedValue('computed');

        await expect(cache.get(key, loader)).resolves.toBe('computed');
        await expect(cache.get(key, loader)).resolves.toBe('computed');
        expect(loader).toHaveBeenCalledTimes(1);
        await expect(cache.get({id: 1}, () => Promise.resolve('distinct'))).resolves.toBe('distinct');

        await cache.set(key, 'updated');
        await expect(cache.get(key, loader)).resolves.toBe('updated');

        await cache.delete(key);
        await expect(cache.get(key, () => Promise.resolve('reloaded'))).resolves.toBe('reloaded');
    });
});
