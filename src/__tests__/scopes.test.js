import { groupHasCamera } from '../scopes';

describe('groupHasCamera', () => {
  test.each([
    ['in', ['Porch', 'Garage'], 'Porch', true],
    ['in', ['Porch', 'Garage'], 'Porch Side', false],
    ['contains', 'Back', 'Back Yard', true],
    ['contains', 'back', 'Back Yard', false], // capital letters matter
    ['not_contains', 'Back', 'Back Yard', false],
    ['not_contains', 'Back', 'Porch', true],
  ])('%s %p has %s: %s', (operator, value, camera, expected) => {
    expect(groupHasCamera({ operator, value }, camera)).toBe(expected);
  });
});
