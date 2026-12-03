import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { Toggle } from '@/components';
import { haptics, useHapticsPreference } from '@/lib/haptics';
import { useMotion } from '@/lib/motion/use-motion';
import { useMotionPreview } from '@/lib/motion/motion-preview';

describe('haptics', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(async () => {
    await act(() => useHapticsPreference.getState().setEnabled(true));
  });

  it('vibrates for the moments that matter', () => {
    haptics.tap();
    haptics.selection();
    haptics.success();
    haptics.error();
    expect(Haptics.impactAsync).toHaveBeenCalledWith('light');
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('error');
  });

  it('stays silent when the user turns vibration off', async () => {
    await act(() => useHapticsPreference.getState().setEnabled(false));
    haptics.tap();
    haptics.success();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
  });

  it('gives a selection tick when a toggle changes', async () => {
    const onChange = jest.fn();
    await render(
      <Toggle value={false} onValueChange={onChange} accessibilityLabel="x" testID="t" />,
    );
    await fireEvent(screen.getByTestId('t'), 'valueChange', true);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });
});

describe('useMotion', () => {
  afterEach(async () => {
    await act(() => useMotionPreview.getState().setPreview('system'));
  });

  it('drops scaling, shakes and decoration under Reduce Motion', async () => {
    const { result } = await renderHook(() => useMotion());
    expect(result.current.reduced).toBe(false);
    expect(result.current.pressScale).toBeLessThan(1);

    await act(() => useMotionPreview.getState().setPreview('reduce'));
    expect(result.current.reduced).toBe(true);
    expect(result.current.pressScale).toBe(1);
    expect(result.current.shake).toBe(0);
    expect(result.current.decorative).toBe(false);
  });

  it('staggers only the first six items', async () => {
    const { result } = await renderHook(() => useMotion());
    expect(result.current.stagger(5)).toBeDefined();
    expect(result.current.stagger(6)).toBeUndefined();
  });
});
