import { describe, expect, it } from 'vitest';

import { passwordProblem } from './password.ts';

describe('passwordProblem', () => {
  it('accepts a password with every kind of character', () => {
    expect(passwordProblem('Tidal-lantern7')).toBeNull();
  });

  it.each([
    ['Ab1!xyz', 'Use at least 8 characters.'],
    ['tidal-lantern7', 'Add an uppercase letter.'],
    ['TIDAL-LANTERN7', 'Add a lowercase letter.'],
    ['Tidal-lantern', 'Add a number.'],
    ['Tidal lantern7', 'Add a symbol, such as ! or #.'],
  ])('asks %s for what it lacks first', (password, problem) => {
    expect(passwordProblem(password)).toBe(problem);
  });

  // NFKC folds a decomposed character into one, so length counts what the user sees.
  it('counts characters, not bytes, after normalising', () => {
    expect(passwordProblem('Éé1!éé'.normalize('NFD'))).toBe('Use at least 8 characters.');
    expect(passwordProblem('Éé1!ééé'.normalize('NFD') + 'x')).toBeNull();
  });

  it('refuses anything longer than 128 characters', () => {
    expect(passwordProblem('Aa1!'.repeat(33))).toBe('Use at most 128 characters.');
  });
});
