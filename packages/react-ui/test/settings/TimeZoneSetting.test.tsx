import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TimeZoneSetting, listTimeZones, timeZoneToAdopt } from '../../src/settings';
import { installMatchMedia } from '../../src/test-setup';

// The popover branch: one tree, no sheet animation.
const installDesktop = () => installMatchMedia(true);

describe('TimeZoneSetting', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is a named picker showing the zone with spaces', () => {
    render(<TimeZoneSetting value="America/New_York" onValueChange={() => {}} />);
    expect(screen.getByRole('combobox', { name: 'Time zone' })).toHaveTextContent(
      'America/New York'
    );
  });

  it('takes its own label', () => {
    render(<TimeZoneSetting value="UTC" onValueChange={() => {}} label="Home zone" />);
    expect(screen.getByRole('combobox', { name: 'Home zone' })).toBeInTheDocument();
  });

  it('finds a zone by a search typed with spaces, and reports the IANA name', async () => {
    installDesktop();
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    render(<TimeZoneSetting value="UTC" onValueChange={onValueChange} />);
    await user.click(screen.getByRole('combobox', { name: 'Time zone' }));
    await user.type(await screen.findByRole('combobox', { name: 'Search Time zone' }), 'new yo');
    const listbox = await screen.findByRole('listbox', { name: 'Time zone' });
    await waitFor(() => expect(within(listbox).getAllByRole('option')).toHaveLength(1));
    await user.click(within(listbox).getByRole('option', { name: /America\/New York/ }));
    expect(onValueChange).toHaveBeenCalledWith('America/New_York');
  });

  it('marks the detected zone in the list', async () => {
    installDesktop();
    const user = userEvent.setup();
    render(<TimeZoneSetting value="UTC" onValueChange={() => {}} detected="Europe/Berlin" />);
    await user.click(screen.getByRole('combobox', { name: 'Time zone' }));
    await user.type(await screen.findByRole('combobox', { name: 'Search Time zone' }), 'berlin');
    const option = await screen.findByRole('option', { name: /Europe\/Berlin/ });
    expect(option).toHaveTextContent('This device');
  });

  it('offers a stored zone the browser does not list', async () => {
    installDesktop();
    const user = userEvent.setup();
    render(<TimeZoneSetting value="Mars/Olympus_Mons" onValueChange={() => {}} />);
    const trigger = screen.getByRole('combobox', { name: 'Time zone' });
    expect(trigger).toHaveTextContent('Mars/Olympus Mons');
    await user.click(trigger);
    await user.type(await screen.findByRole('combobox', { name: 'Search Time zone' }), 'olympus');
    expect(await screen.findByRole('option', { name: /Mars\/Olympus Mons/ })).toBeInTheDocument();
  });

  it('disables the trigger', () => {
    render(<TimeZoneSetting value="UTC" onValueChange={() => {}} disabled className="max-w-44" />);
    const trigger = screen.getByRole('combobox', { name: 'Time zone' });
    expect(trigger).toBeDisabled();
    expect(trigger).toHaveClass('max-w-44');
  });

  it('caps the trigger width so a long zone name cannot drive the row width', () => {
    render(<TimeZoneSetting value="America/Argentina/ComodRivadavia" onValueChange={() => {}} />);
    const trigger = screen.getByRole('combobox', { name: 'Time zone' });
    expect(trigger.className).toMatch(/max-w-|\bw-(56|64|72|\[)/);
    expect(trigger.className).toContain('w-full');
  });

  it('truncates the long zone value in the trigger', () => {
    render(<TimeZoneSetting value="America/Argentina/ComodRivadavia" onValueChange={() => {}} />);
    const trigger = screen.getByRole('combobox', { name: 'Time zone' });
    const valueSpan = trigger.querySelector('span.truncate');
    expect(valueSpan).not.toBeNull();
    expect(valueSpan?.textContent).toBe('America/Argentina/ComodRivadavia');
  });

  it('keeps a caller className on the trigger, applied after the width default', () => {
    render(<TimeZoneSetting value="UTC" onValueChange={() => {}} className="w-52" />);
    const trigger = screen.getByRole('combobox', { name: 'Time zone' });
    expect(trigger.className).toContain('w-52');
    expect(trigger.className).toMatch(/max-w-|\bw-(56|64|72|\[)/);
  });
});

describe('listTimeZones', () => {
  afterEach(() => vi.restoreAllMocks());

  it('lists what the browser supports', () => {
    expect(listTimeZones()).toContain('Europe/Berlin');
  });

  it('falls back to a short list where the browser cannot say', () => {
    vi.spyOn(Intl, 'supportedValuesOf').mockImplementation(() => {
      throw new RangeError('unsupported');
    });
    const zones = listTimeZones();
    expect(zones).toContain('UTC');
    expect(zones.length).toBeLessThan(20);
  });
});

describe('timeZoneToAdopt', () => {
  it('adopts the detected zone while the setting is auto and differs', () => {
    expect(timeZoneToAdopt({ timeZone: 'UTC', timeZoneSource: 'auto' }, 'Europe/Berlin')).toBe(
      'Europe/Berlin'
    );
  });

  it('writes nothing when the zone already matches', () => {
    expect(
      timeZoneToAdopt({ timeZone: 'Europe/Berlin', timeZoneSource: 'auto' }, 'Europe/Berlin')
    ).toBeNull();
  });

  it('never overrides a manual pick', () => {
    expect(
      timeZoneToAdopt({ timeZone: 'UTC', timeZoneSource: 'manual' }, 'Europe/Berlin')
    ).toBeNull();
  });
});
