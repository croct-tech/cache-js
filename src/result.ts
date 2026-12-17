/** @internal */
export function isPromiseLike<T>(value: T | PromiseLike<T>): value is PromiseLike<T> {
    return typeof (value as PromiseLike<T> | null)?.then === 'function';
}

/** @internal */
export function mapResult<T, R>(result: T | Promise<T>, map: (value: T) => R | Promise<R>): R | Promise<R> {
    return isPromiseLike(result) ? Promise.resolve(result).then(map) : map(result);
}
