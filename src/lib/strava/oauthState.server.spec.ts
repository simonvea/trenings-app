import { describe, expect, it } from 'vitest';
import { newState, statesMatch } from './oauthState.server';

describe('statesMatch', () => {
	it('when the state came back as it was sent, then it matches', () => {
		// Arrange
		const sent = newState();

		// Act
		const matches = statesMatch(sent, sent);

		// Assert
		expect(matches).toBe(true);
	});

	it.each([
		['abc', 'abd'],
		['abc', 'abcd'],
		['abc', ''],
		['', '']
	])('when the cookie holds %j and the callback %j, then it does not match', (cookie, callback) => {
		// Arrange
		const given = [cookie, callback];

		// Act
		const matches = statesMatch(given[0], given[1]);

		// Assert
		expect(matches).toBe(false);
	});

	it('when a state is missing, then it does not match', () => {
		// Arrange
		const cookie = newState();

		// Act
		const matches = [statesMatch(undefined, cookie), statesMatch(cookie, null)];

		// Assert
		expect(matches).toEqual([false, false]);
	});

	it('when two states are made, then they differ', () => {
		// Arrange
		const first = newState();

		// Act
		const second = newState();

		// Assert
		expect(first).not.toBe(second);
	});
});
