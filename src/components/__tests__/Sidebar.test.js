import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import Sidebar from '../Sidebar';

describe('Sidebar', () => {
  test('shows the battery state beside every camera that has one', () => {
    render(
      <Sidebar
        user={null}
        cameras={['Porch', 'Garage', 'Wired']}
        filters={{}}
        filterOrder={[]}
        currentScope="latest"
        temperatures={{ Porch: { temperature: 50, unit: 'F' }, Wired: { temperature: 61, unit: 'F' } }}
        batteries={{ Porch: { battery: 'ok' }, Garage: { battery: 'low' } }}
      />
    );
    const porch = screen.getByRole('button', { name: 'Porch: 50°F, battery OK. Show history' });
    const garage = screen.getByRole('button', { name: 'Garage: battery low. Show history' });
    const wired = screen.getByRole('button', { name: 'Wired: 61°F. Show history' });

    expect(porch.querySelector('.battery-ok svg')).not.toBeNull();
    expect(garage.querySelector('.low-badge')).toHaveTextContent('Low');
    expect(wired.querySelector('.battery-slot')).toBeEmptyDOMElement();
    expect(screen.getByRole('heading', { name: /Cameras ·/ })).toHaveTextContent('Cameras · 1 low battery');
  });

  test('has a settings button, and one that steps through the appearances', () => {
    const onOpenAccount = jest.fn();
    const onSelectTheme = jest.fn();
    const sidebar = (theme) => (
      <Sidebar cameras={[]} filters={{}} filterOrder={[]} currentScope="latest" temperatures={{}} batteries={{}}
        theme={theme} onSelectTheme={onSelectTheme} onOpenAccount={onOpenAccount} />
    );
    const { rerender } = render(sidebar('auto'));

    fireEvent.click(screen.getByRole('button', { name: 'Account and settings' }));
    expect(onOpenAccount).toHaveBeenCalled();

    for (const [theme, name, next] of [
      ['auto', 'Appearance: Auto. Switch to Light', 'light'],
      ['light', 'Appearance: Light. Switch to Dark', 'dark'],
      ['dark', 'Appearance: Dark. Switch to Auto', 'auto'],
    ]) {
      rerender(sidebar(theme));
      fireEvent.click(screen.getByRole('button', { name }));
      expect(onSelectTheme).toHaveBeenLastCalledWith(next);
    }
  });
});
