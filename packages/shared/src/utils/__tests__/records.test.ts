import { describe, expect, it } from 'vitest';
import { envRecord, isRecord } from '../records.js';

describe('isRecord', () => {
  it('takes an object with string keys, and refuses null, arrays and primitives', () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord({ a: 1 })).toBe(true);
    expect(isRecord(Object.create(null))).toBe(true);
    for (const value of [null, undefined, [], [1], 'x', 1, true]) {
      expect(isRecord(value)).toBe(false);
    }
  });
});

describe('envRecord', () => {
  it('reads an env by a name chosen at run time, and an absent name as undefined', () => {
    const env: { DB_A: string; FLAG?: string } = { DB_A: 'a' };
    const names = ['DB_A', 'FLAG'];
    expect(names.map((name) => envRecord<string>(env)[name])).toEqual(['a', undefined]);
  });
});
