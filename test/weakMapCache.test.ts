import {WeakMapCache} from '../src';

describe('A WeakMap-backed object-identity cache', () => {
    it('should cache values by key object reference and support set and delete', async () => {
        const cache = new WeakMapCache<object, string>();
        const key = {id: 1};
        const loader = jest.fn().mockResolvedValue('computed');

        await expect(cache.get(key, loader)).resolves.toBe('computed');
        expect(cache.get(key, loader)).toBe('computed');
        expect(loader).toHaveBeenCalledTimes(1);

        const other = {id: 1};

        expect(cache.get(other, () => 'distinct')).toBe('distinct');
        expect(cache.get(other, () => 'miss')).toBe('distinct');

        cache.set(key, 'updated');
        expect(cache.get(key, loader)).toBe('updated');

        cache.delete(key);
        await expect(cache.get(key, () => Promise.resolve('reloaded'))).resolves.toBe('reloaded');
    });
});
