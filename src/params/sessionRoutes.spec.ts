import { describe, expect, it } from 'vitest';
import { match as isId } from './id';
import { match as isDate } from './isoDate';

describe('/sessions/[id] and /sessions/[date]', () => {
	it.each([
		['a session id', '42', { id: true, date: false }],
		['a date', '2026-01-12', { id: false, date: true }],
		['a date that does not exist', '2026-02-30', { id: false, date: false }],
		['zero', '0', { id: false, date: false }],
		['text', 'abc', { id: false, date: false }]
	])('given %s, when matched, then at most one route takes it', (_, param, expected) => {
		// Act
		const matched = { id: isId(param), date: isDate(param) };

		// Assert
		expect(matched).toEqual(expected);
	});
});
