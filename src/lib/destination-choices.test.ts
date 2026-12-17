import { describe, it, expect } from 'vitest';
import { mergeDestinationChoice } from './destination-choices';

describe('mergeDestinationChoice', () => {
  it('keeps the lossy approval when a playback device is chosen', () => {
    expect(mergeDestinationChoice({ allowLossy: true }, { playbackDevice: 'hw:1' }, 'device'))
      .toEqual({ allowLossy: true, playbackDevice: 'hw:1' });
  });

  it('keeps the device when an approval is added, and the approval when the device is cleared', () => {
    const both = mergeDestinationChoice({ playbackDevice: 'hw:1' }, { allowLossy: true, allowUnfree: true }, 'app');
    expect(both).toEqual({ allowLossy: true, allowUnfree: true, playbackDevice: 'hw:1' });
    expect(mergeDestinationChoice(both!, null, 'device')).toEqual({ allowLossy: true, allowUnfree: true });
  });

  it('keeps the device when the app choice is reset, and drops it for a skip or an alternative', () => {
    expect(mergeDestinationChoice({ allowLossy: true, playbackDevice: 'hw:1' }, null, 'app')).toEqual({ playbackDevice: 'hw:1' });
    expect(mergeDestinationChoice({ playbackDevice: 'hw:1' }, { skip: true }, 'app')).toEqual({ skip: true });
    expect(mergeDestinationChoice({ playbackDevice: 'hw:1' }, { alternative: 'other' }, 'app')).toEqual({ alternative: 'other' });
  });

  it('returns no choice when nothing is left', () => {
    expect(mergeDestinationChoice({ playbackDevice: 'hw:1' }, null, 'device')).toBeNull();
    expect(mergeDestinationChoice(undefined, null, 'app')).toBeNull();
  });
});
