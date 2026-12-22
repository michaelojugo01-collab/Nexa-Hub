import type { ServiceDetails, ServicePackage, StoreSummary } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import {
  Avatar,
  Badge,
  BottomBar,
  Button,
  Card,
  PriceText,
  SegmentedControl,
  Sheet,
  Text,
} from '@/components';
import { StudentBadge } from '@/features/campus/StudentBadge';
import { InfoButton } from '@/features/guidance/InfoButton';
import { useExplainer } from '@/features/guidance/use-explainers';
import { PhotoGallery } from '@/features/physical/PhotoGallery';
import { useTheme } from '@/theme/ThemeProvider';

import { copy, FORMATS } from './copy';
import { KIND_ICON } from './QuestionsEditor';

const words = copy.buyer;

/**
 * A service for buyers (R9): the seller's work, the packages (one at a time, and side by side
 * in "Compare packages"), what the seller will ask, and the Buyer Protection line. Prices,
 * delivery times and revision words are the server's. Also the seller's own preview.
 */
export function ServiceBuyerView({
  title,
  typeName,
  description,
  images,
  service,
  store,
  onOrder,
  action,
  secondary,
  preview = false,
  testID = 'service-view',
}: {
  title: string;
  typeName: string;
  description: string | null;
  images: string[];
  service: ServiceDetails;
  store: Pick<StoreSummary, 'slug' | 'name' | 'avatarUrl' | 'verified' | 'studentBadge'>;
  onOrder?: (pkg: ServicePackage) => void;
  /** Replaces the Order button (e.g. "This is your service"). */
  action?: ReactNode;
  secondary?: ReactNode;
  /** The seller's preview: the store row and Order do nothing. */
  preview?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  // Monthly packages are here only when the server offers them (R9-D12).
  const { packages } = service;
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);
  const chosen = packages.find((p) => p.id === chosenId) ?? packages[0];
  const escrow = useExplainer('service_escrow').explainer;

  return (
    <View className="flex-1" testID={testID}>
      <ScrollView className="flex-1" contentContainerClassName="gap-5 pb-10">
        <PhotoGallery
          photos={images.map((url) => ({ small: url, medium: url, large: url }))}
          title={title}
          testID={`${testID}-gallery`}
        />
        <View className="gap-6 px-5">
          <View className="gap-2">
            <Text className="font-display text-overline uppercase text-text-muted">{typeName}</Text>
            <Text accessibilityRole="header" className="font-display text-title text-text">
              {title}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <Badge
                label={service.formatLabel}
                variant="neutral"
                icon={FORMATS[service.format].icon}
                testID={`${testID}-format`}
              />
            </View>
          </View>
          {service.booking.message ? (
            <View
              className="flex-row items-center gap-3 rounded-lg bg-surface-muted p-4"
              testID={`${testID}-booking`}>
              <Ionicons name="time-outline" size={20} color={colors.text} accessible={false} />
              <Text className="flex-1 text-body-sm text-text">{service.booking.message}</Text>
            </View>
          ) : null}
          {secondary ? <View className="flex-row">{secondary}</View> : null}

          {chosen ? (
            <View className="gap-3" testID={`${testID}-packages`}>
              <Text
                accessibilityRole="header"
                className="font-display text-subheading uppercase text-text">
                {words.choose}
              </Text>
              {packages.length > 1 ? (
                <SegmentedControl
                  options={packages.map((p) => ({ value: p.id, label: p.name }))}
                  value={chosen.id}
                  onChange={setChosenId}
                  accessibilityLabel={words.choose}
                  testID={`${testID}-package`}
                />
              ) : null}
              <PackageCard pkg={chosen} testID={`${testID}-chosen`} />
              {packages.length > 1 ? (
                <Button
                  label={words.compare}
                  variant="ghost"
                  size="sm"
                  icon={<Ionicons name="git-compare-outline" size={16} color={colors.text} />}
                  onPress={() => setComparing(true)}
                  className="self-start"
                  testID={`${testID}-compare`}
                />
              ) : null}
            </View>
          ) : (
            <Text className="text-body text-text-muted">{words.noPackages}</Text>
          )}

          {escrow ? (
            <View
              className="flex-row items-center gap-3 rounded-lg bg-surface-muted py-2 pl-4 pr-1"
              testID={`${testID}-protection`}>
              <Ionicons
                name="shield-checkmark-outline"
                size={22}
                color={colors.text}
                accessible={false}
              />
              <View className="flex-1 gap-0.5">
                <Text className="font-display text-label uppercase text-text">
                  {words.protection}
                </Text>
                <Text className="text-body-sm text-text">{escrow.paragraphs[0]}</Text>
              </View>
              <InfoButton explainer="service_escrow" testID={`${testID}-protection-info`} />
            </View>
          ) : null}

          {description ? <Text className="text-body-lg text-text">{description}</Text> : null}

          {service.area ? (
            <Fact label={words.where} value={service.area} testID={`${testID}-area`} />
          ) : null}
          {service.safetyTips.length > 0 ? (
            <View className="gap-3 rounded-lg bg-surface-muted p-4" testID={`${testID}-safety`}>
              <Text
                accessibilityRole="header"
                className="font-display text-label uppercase text-text">
                {words.safety}
              </Text>
              {service.safetyTips.map((tip) => (
                <View key={tip} className="flex-row gap-3">
                  <Ionicons
                    name="shield-outline"
                    size={18}
                    color={colors.text}
                    accessible={false}
                  />
                  <Text className="flex-1 text-body-sm text-text">{tip}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {service.meetingNote ? (
            <Fact label={words.session} value={service.meetingNote} testID={`${testID}-session`} />
          ) : null}

          {service.requirements.length > 0 ? (
            <View className="gap-3" testID={`${testID}-questions`}>
              <View className="gap-1">
                <Text
                  accessibilityRole="header"
                  className="font-display text-label uppercase text-text-muted">
                  {words.asks}
                </Text>
                <Text className="text-body-sm text-text-muted">{words.asksHint}</Text>
              </View>
              {service.requirements.map((q) => (
                <View key={q.id} className="flex-row gap-3">
                  <Ionicons
                    name={KIND_ICON[q.kind]}
                    size={18}
                    color={colors.textMuted}
                    accessible={false}
                  />
                  <Text className="flex-1 text-body text-text">{q.prompt}</Text>
                </View>
              ))}
            </View>
          ) : null}

          <Pressable
            onPress={() => router.push({ pathname: '/store/[slug]', params: { slug: store.slug } })}
            disabled={preview}
            accessibilityRole="button"
            accessibilityLabel={`${words.sold(store.name)}${store.studentBadge ? `, verified ${store.studentBadge.label}` : ''}`}
            className="flex-row items-center gap-3 rounded-lg bg-surface p-4 active:bg-surface-muted"
            testID={`${testID}-store`}>
            <Avatar name={store.name} uri={store.avatarUrl} ring={store.verified} />
            <View className="flex-1 gap-1">
              <Text className="font-display text-subheading text-text">{store.name}</Text>
              {store.studentBadge ? (
                <StudentBadge badge={store.studentBadge} testID={`${testID}-student`} />
              ) : null}
            </View>
          </Pressable>
        </View>
      </ScrollView>

      <BottomBar safeBottom className="flex-row items-center gap-4" testID={`${testID}-bar`}>
        {chosen ? (
          <View className="max-w-1/2 gap-0.5">
            <Text className="text-caption text-text-muted" numberOfLines={1}>
              {chosen.name}
            </Text>
            <PriceText
              amountKobo={chosen.price.amountKobo}
              size="lg"
              testID={`${testID}-bar-price`}
            />
            {chosen.retainer ? (
              <Text className="text-caption text-text-muted">{words.perMonth}</Text>
            ) : null}
          </View>
        ) : null}
        <View className="flex-1">
          {action ?? (
            <Button
              label={
                !service.booking.open
                  ? words.bookSoon
                  : chosen?.retainer
                    ? words.startMonthly
                    : service.campus
                      ? words.book
                      : words.order
              }
              onPress={() => chosen && onOrder?.(chosen)}
              disabled={!chosen || preview || !service.booking.open}
              fullWidth
              testID={`${testID}-order`}
            />
          )}
        </View>
      </BottomBar>

      <ComparePackages
        packages={packages}
        chosenId={chosen?.id ?? null}
        visible={comparing}
        onClose={() => setComparing(false)}
        onChoose={(id) => {
          setChosenId(id);
          setComparing(false);
        }}
        testID={`${testID}-compare-sheet`}
      />
    </View>
  );
}

function Fact({ label, value, testID }: { label: string; value: string; testID: string }) {
  return (
    <View className="gap-1" testID={testID}>
      <Text className="font-display text-label uppercase text-text-muted">{label}</Text>
      <Text className="text-body text-text">{value}</Text>
    </View>
  );
}

/** One package in full: price, delivery time, changes and what's included. */
export function PackageCard({ pkg, testID }: { pkg: ServicePackage; testID: string }) {
  const { colors } = useTheme();
  return (
    <Card className="gap-3" testID={testID}>
      <View className="flex-row items-center justify-between gap-3">
        <Text className="flex-1 font-display text-subheading text-text" testID={`${testID}-name`}>
          {pkg.name}
        </Text>
        <View className="items-end">
          <PriceText amountKobo={pkg.price.amountKobo} size="lg" testID={`${testID}-price`} />
          {pkg.retainer ? (
            <Text className="text-caption text-text-muted">{words.perMonth}</Text>
          ) : null}
        </View>
      </View>
      <Line icon="time-outline" text={pkg.deliveryLabel} testID={`${testID}-delivery`} />
      <Line icon="refresh-outline" text={pkg.revisionsLabel} testID={`${testID}-revisions`} />
      {pkg.includes.length > 0 ? (
        <View className="gap-2 border-t border-border pt-3">
          {pkg.includes.map((line) => (
            <View key={line} className="flex-row gap-3">
              <Ionicons name="checkmark" size={18} color={colors.text} accessible={false} />
              <Text className="flex-1 text-body text-text">{line}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function Line({
  icon,
  text,
  testID,
}: {
  icon: 'time-outline' | 'refresh-outline';
  text: string;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center gap-3">
      <Ionicons name={icon} size={18} color={colors.textMuted} accessible={false} />
      <Text className="flex-1 text-body text-text" testID={testID}>
        {text}
      </Text>
    </View>
  );
}

/** Every package side by side, a column each, and Choose under each one. */
function ComparePackages({
  packages,
  chosenId,
  visible,
  onClose,
  onChoose,
  testID,
}: {
  packages: ServicePackage[];
  chosenId: string | null;
  visible: boolean;
  onClose: () => void;
  onChoose: (id: string) => void;
  testID: string;
}) {
  const row = (label: string, cell: (p: ServicePackage) => ReactNode) => (
    <View className="gap-2 border-t border-border py-3">
      <Text className="font-display text-overline uppercase text-text-muted">{label}</Text>
      <View className="flex-row gap-3">
        {packages.map((p) => (
          <View key={p.id} className="flex-1 gap-1">
            {cell(p)}
          </View>
        ))}
      </View>
    </View>
  );
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={words.compare}
      snapPoints={[0.95]}
      testID={testID}>
      <ScrollView className="flex-1" contentContainerClassName="pb-6">
        <View className="flex-row gap-3 pb-3">
          {packages.map((p) => (
            <View key={p.id} className="flex-1">
              <Text className="font-display text-label text-text">{p.name}</Text>
            </View>
          ))}
        </View>
        {row(words.price, (p) => (
          <>
            <PriceText amountKobo={p.price.amountKobo} size="base" />
            {p.retainer ? (
              <Text className="text-caption text-text-muted">{words.perMonth}</Text>
            ) : null}
          </>
        ))}
        {row(words.delivery, (p) => (
          <Text className="text-body-sm text-text">{p.deliveryLabel}</Text>
        ))}
        {row(words.revisions, (p) => (
          <Text className="text-body-sm text-text">{p.revisionsLabel}</Text>
        ))}
        {row(words.included, (p) =>
          p.includes.map((line) => (
            <Text key={line} className="text-body-sm text-text">
              {line}
            </Text>
          )),
        )}
        <View className="gap-2 border-t border-border pt-4">
          {packages.map((p) => (
            <Button
              key={p.id}
              label={words.pick(p.name)}
              variant={p.id === chosenId ? 'primary' : 'secondary'}
              onPress={() => onChoose(p.id)}
              fullWidth
              testID={`${testID}-choose-${p.id}`}
            />
          ))}
        </View>
      </ScrollView>
    </Sheet>
  );
}
