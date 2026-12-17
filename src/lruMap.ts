/** @internal */
export class LruMap<K, V> extends Map<K, V> {
    private readonly capacity: number;

    private constructor(capacity: number) {
        super();

        this.capacity = capacity;
    }

    public static ofCapacity<K, V>(capacity: number): LruMap<K, V> {
        if (!Number.isSafeInteger(capacity) || capacity < 1) {
            throw new Error('LRU capacity must be a positive safe integer.');
        }

        return new LruMap(capacity);
    }

    public get(key: K): V | undefined {
        const value = super.get(key);

        if (super.delete(key)) {
            super.set(key, value!);
        }

        return value;
    }

    public set(key: K, value: V): this {
        super.delete(key);
        super.set(key, value);

        if (this.size > this.capacity) {
            this.delete(this.keys().next().value);
        }

        return this;
    }
}
