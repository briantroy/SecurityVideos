import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import GroupEditor from '../GroupEditor';

const cameras = ['Front Door', 'Back Yard', 'Back Gate'];

const show = (props = {}) => {
  const onSave = jest.fn();
  render(<GroupEditor name={null} filters={{}} cameras={cameras} frames={{}} onSave={onSave} onCancel={() => {}} {...props} />);
  return onSave;
};
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name) => fireEvent.click(screen.getByRole('button', { name }));

describe('GroupEditor', () => {
  test('says what is missing only after trying to save', () => {
    const onSave = show();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    press('Create group');

    expect(screen.getByRole('alert')).toHaveTextContent('Give the group a name.');
    expect(screen.getByRole('alert')).toHaveTextContent('Pick at least one camera.');
    expect(onSave).not.toHaveBeenCalled();
  });

  test('saves the picked cameras in their listed order', () => {
    const onSave = show();
    type('Name', ' Outside ');
    press('Back Yard');
    press('Front Door');
    press('Create group');

    expect(onSave).toHaveBeenCalledWith({ name: 'Outside', operator: 'in', value: ['Front Door', 'Back Yard'] });
  });

  test('saves a name rule', () => {
    const onSave = show();
    type('Name', 'Not the back');
    press('Or match cameras by name instead ›');
    press('Does not contain');
    type('Text', 'Back');
    expect(screen.getByRole('status')).toHaveTextContent('Matches 1: Front Door');
    press('Create group');

    expect(onSave).toHaveBeenCalledWith({ name: 'Not the back', operator: 'not_contains', value: 'Back' });
  });

  test('refuses the name of another group', () => {
    const onSave = show({ filters: { Outside: { operator: 'in', value: ['Back Yard'] } } });
    type('Name', 'Outside');
    press('Front Door');
    press('Create group');

    expect(screen.getByRole('alert')).toHaveTextContent('There is already a group called “Outside”.');
    expect(onSave).not.toHaveBeenCalled();
  });

  test('opens a name rule as a rule, and can turn it into picked cameras', () => {
    const onSave = show({ name: 'Backs', filters: { Backs: { operator: 'contains', value: 'Back' } } });
    expect(screen.getByLabelText('Text')).toHaveValue('Back');

    press('Or pick cameras instead ›');
    press('Save group');

    expect(onSave).toHaveBeenCalledWith({ name: 'Backs', operator: 'in', value: ['Back Yard', 'Back Gate'] });
  });

  test('keeps a chosen camera that is no longer listed until it is unpicked', () => {
    const onSave = show({ name: 'Old', filters: { Old: { operator: 'in', value: ['Removed Cam', 'Front Door'] } } });
    expect(screen.getByRole('button', { name: 'Removed Cam' })).toHaveAttribute('aria-pressed', 'true');

    press('Removed Cam');
    press('Save group');

    expect(onSave).toHaveBeenCalledWith({ name: 'Old', operator: 'in', value: ['Front Door'] });
  });
});
