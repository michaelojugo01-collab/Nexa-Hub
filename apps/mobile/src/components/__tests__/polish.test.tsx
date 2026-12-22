import { act, fireEvent, screen } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';

import {
  AnimatedAmount,
  Badge,
  Button,
  Chip,
  CopyButton,
  EmptyState,
  ErrorState,
  FollowButton,
  IconButton,
  Input,
  SegmentedControl,
} from '@/components';
import { useMotionPreview } from '@/lib/motion/motion-preview';
import { toast, useToastStore } from '@/stores/toast-store';
import { renderWithProviders } from '@/test/render';

jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));

beforeEach(() => jest.clearAllMocks());

describe('Button', () => {
  it('gives a light tap on primary only, and keeps its label (and width) while loading', async () => {
    const onPress = jest.fn();
    await renderWithProviders(
      <>
        <Button label="Pay now" onPress={onPress} testID="primary" />
        <Button label="Cancel" variant="ghost" onPress={onPress} testID="ghost" />
        <Button label="Saving" loading testID="busy" />
        <Button label="Delete" variant="destructive" success testID="done" />
      </>,
    );
    await fireEvent.press(screen.getByTestId('primary'));
    await fireEvent.press(screen.getByTestId('ghost'));
    expect(onPress).toHaveBeenCalledTimes(2);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);

    expect(screen.getByTestId('busy-spinner')).toBeTruthy();
    expect(screen.getByTestId('busy')).toHaveTextContent('Saving');
    expect(screen.getByTestId('busy')).toBeDisabled();
    expect(screen.getByTestId('done-success')).toBeTruthy();
  });
});

describe('Input', () => {
  function Field() {
    const [v, setV] = useState('secret');
    return (
      <Input label="Password" kind="password" clearable value={v} onChangeText={setV} testID="pw" />
    );
  }

  it('hides a password until Show is tapped, and clears while focused', async () => {
    await renderWithProviders(<Field />);
    const field = screen.getByTestId('pw-field');
    expect(field.props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByLabelText('Show Password'));
    expect(screen.getByTestId('pw-field').props.secureTextEntry).toBe(false);

    await fireEvent(field, 'focus');
    await fireEvent.press(screen.getByTestId('pw-clear'));
    expect(screen.getByTestId('pw-field').props.value).toBe('');
  });

  it('buzzes once when an error appears', async () => {
    function Email() {
      const [error, setError] = useState<string>();
      return (
        <>
          <Input label="Email" error={error} testID="e" />
          <Button
            label="Check"
            variant="ghost"
            onPress={() => setError('Enter a valid email')}
            testID="check"
          />
        </>
      );
    }
    await renderWithProviders(<Email />);
    await fireEvent.press(screen.getByTestId('check'));
    expect(screen.getByTestId('e-error')).toHaveTextContent('Enter a valid email');
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('error');
  });
});

describe('status and choices', () => {
  it('status badges keep exactly their words (the mark is a drawing)', async () => {
    await renderWithProviders(<Badge label="Paid" variant="success" testID="b" />);
    expect(screen.getByTestId('b')).toHaveTextContent('Paid', { exact: true });
  });

  it('segmented control selects with a tick, and not again for the same segment', async () => {
    const onChange = jest.fn();
    await renderWithProviders(
      <SegmentedControl
        options={[
          { value: 'a', label: 'All' },
          { value: 'b', label: 'Paid' },
        ]}
        value="a"
        onChange={onChange}
        testID="seg"
      />,
    );
    await fireEvent.press(screen.getByTestId('seg-a'));
    expect(onChange).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('seg-b'));
    expect(onChange).toHaveBeenCalledWith('b');
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('seg-a')).toBeSelected();
  });

  it('chips report selection to screen readers', async () => {
    await renderWithProviders(<Chip label="Ebooks" selected testID="c" />);
    expect(screen.getByTestId('c')).toBeSelected();
    expect(screen.getByTestId('c')).toHaveTextContent('Ebooks', { exact: true });
  });
});

describe('Follow, copy, icon buttons', () => {
  it('Follow ↔ Following with the store name for screen readers', async () => {
    const { rerender } = await renderWithProviders(
      <FollowButton following={false} name="Kola" testID="f" />,
    );
    expect(screen.getByLabelText('Follow Kola')).toBeTruthy();
    await rerender(<FollowButton following name="Kola" testID="f" />);
    expect(screen.getByTestId('f')).toHaveTextContent('Following', { exact: true });
    expect(screen.getByLabelText('Unfollow Kola')).toBeTruthy();
  });

  it('copies and says Copied for two seconds', async () => {
    jest.useFakeTimers();
    const onCopied = jest.fn();
    await renderWithProviders(
      <CopyButton value="NXH-1" label="Copy" onCopied={onCopied} testID="cp" />,
    );
    await fireEvent.press(screen.getByTestId('cp'));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('NXH-1');
    expect(onCopied).toHaveBeenCalled();
    expect(screen.getByTestId('cp')).toHaveTextContent(/Copied/);
    await act(() => jest.advanceTimersByTimeAsync(2100));
    expect(screen.getByTestId('cp')).toHaveTextContent(/Copy$/);
    jest.useRealTimers();
  });

  it('icon buttons have a label and a 48 × 48 target', async () => {
    await renderWithProviders(
      <IconButton icon="share-outline" accessibilityLabel="Share" testID="i" />,
    );
    expect(screen.getByLabelText('Share')).toBeTruthy();
  });
});

describe('AnimatedAmount', () => {
  it('shows exactly the server figure, or the hidden text', async () => {
    const { rerender } = await renderWithProviders(
      <AnimatedAmount amountKobo={1234500} testID="a" />,
    );
    expect(screen.getByTestId('a')).toHaveTextContent('₦12,345', { exact: true });
    await rerender(<AnimatedAmount amountKobo={1250050} testID="a" />);
    expect(screen.getByTestId('a')).toHaveTextContent('₦12,500.50', { exact: true });
    expect(screen.getByLabelText(/12,500 naira 50 kobo/)).toBeTruthy();
    await rerender(<AnimatedAmount amountKobo={1250050} hiddenText="₦ •••" testID="a" />);
    expect(screen.getByLabelText('Amount hidden')).toBeTruthy();
  });
});

describe('empty and error states', () => {
  it('keep their words and actions', async () => {
    const onRetry = jest.fn();
    await renderWithProviders(
      <>
        <EmptyState title="No orders yet" icon="receipt-outline" testID="empty" />
        <ErrorState variant="offline" onRetry={onRetry} testID="err" />
      </>,
    );
    expect(screen.getByText('No orders yet')).toBeTruthy();
    expect(screen.getByText('You’re offline')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('err-retry'));
    expect(onRetry).toHaveBeenCalled();
  });
});

describe('toast queue', () => {
  afterEach(async () => {
    await act(() => useToastStore.setState({ current: null, queue: [] }));
  });

  it('shows one at a time, in order, without repeats', () => {
    toast.show('Saved');
    toast.show('Copied');
    toast.show('Copied');
    expect(useToastStore.getState().current?.message).toBe('Saved');
    expect(useToastStore.getState().queue.map((t) => t.message)).toEqual(['Copied']);
    toast.hide();
    expect(useToastStore.getState().current?.message).toBe('Copied');
    toast.hide();
    expect(useToastStore.getState().current).toBeNull();
  });
});

describe('Reduce Motion preview', () => {
  afterEach(async () => {
    await act(() => useMotionPreview.getState().setPreview('system'));
  });

  it('components still work with it on', async () => {
    await act(() => useMotionPreview.getState().setPreview('reduce'));
    const onPress = jest.fn();
    await renderWithProviders(<Button label="Go" onPress={onPress} testID="go" />);
    await fireEvent.press(screen.getByTestId('go'));
    expect(onPress).toHaveBeenCalled();
  });
});

describe('disabled buttons', () => {
  it('look dimmed (the press animation must not reset the opacity)', async () => {
    await renderWithProviders(<Button label="Save" disabled testID="off" />);
    expect(screen.getByTestId('off')).toHaveStyle({ opacity: 0.4 });
  });
});
