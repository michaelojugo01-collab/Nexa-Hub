import { View } from 'react-native';

import { Chip, Input, Text } from '@/components';

import { campusCopy } from './copy';

const copy = campusCopy.checkout;
const ROOM_MAX = 20;

/** Hostel delivery at checkout (R7): one of the seller's hostels, and the room. */
export function HostelFields({
  hostels,
  hostel,
  room,
  onHostel,
  onRoom,
  showErrors,
  testID,
}: {
  hostels: string[];
  hostel: string | null;
  room: string;
  onHostel: (hostel: string) => void;
  onRoom: (room: string) => void;
  showErrors: boolean;
  testID: string;
}) {
  return (
    <View className="gap-3" testID={testID}>
      <Text accessibilityRole="header" className="font-display text-subheading text-text">
        {copy.hostel}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {hostels.map((name, i) => (
          <Chip
            key={name}
            label={name}
            selected={hostel === name}
            onPress={() => onHostel(name)}
            testID={`${testID}-${i}`}
          />
        ))}
      </View>
      {showErrors && !hostel ? (
        <Text
          className="text-body-sm text-error"
          accessibilityLiveRegion="polite"
          testID={`${testID}-error`}>
          {copy.missingHostel}
        </Text>
      ) : null}
      <Input
        label={copy.room}
        placeholder={copy.roomPlaceholder}
        value={room}
        onChangeText={onRoom}
        maxLength={ROOM_MAX}
        autoCapitalize="characters"
        autoCorrect={false}
        error={showErrors && !room.trim() ? copy.missingRoom : undefined}
        helper={copy.privacy}
        testID={`${testID}-room`}
      />
    </View>
  );
}
