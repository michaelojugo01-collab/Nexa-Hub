import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import {
  AnimatedAmount,
  Appear,
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  CopyButton,
  EmptyState,
  ErrorState,
  FollowButton,
  IconButton,
  Input,
  ListItem,
  PriceText,
  ProductCard,
  Screen,
  SegmentedControl,
  SelectionMark,
  Sheet,
  Skeleton,
  SkeletonListItem,
  SkeletonProductCard,
  SkeletonText,
  StoreHeader,
  Text,
  Toast,
  Toggle,
} from '@/components';
import { Illustration, type IllustrationKind } from '@/components/internal/Illustration';
import { OtpInput } from '@/features/auth/OtpInput';
import { DesignTab } from '@/features/dev/design/DesignTab';
import { config } from '@/lib/config';
import { haptics, useHapticsPreference } from '@/lib/haptics';
import { useMotionPreview, type MotionPreview } from '@/lib/motion/motion-preview';
import { useReducedMotionSetting } from '@/lib/motion/use-motion';
import { toast } from '@/stores/toast-store';
import { ThemeProvider, useResolvedThemeName, useTheme } from '@/theme/ThemeProvider';

const SAMPLE_IMAGE = 'https://picsum.photos/seed/nexa-ankara/600/600';

/** Fixed sample figures, as a server might send them (no maths here: we only pick the next). */
const SAMPLE_BALANCES = [1234500, 1250050, 1987500, 210000000, 0];

const TABS = [
  { value: 'design', label: 'Design' },
  { value: 'components', label: 'Components' },
] as const;
const THEMES = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
] as const;
const MOTION = [
  { value: 'system', label: 'Phone' },
  { value: 'reduce', label: 'Reduced' },
  { value: 'full', label: 'Full' },
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View className="gap-3 border-b border-border py-8">
      <Text accessibilityRole="header" className="font-display text-heading uppercase text-text">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Label({ children }: { children: string }) {
  return <Text className="font-display text-overline uppercase text-text-subtle">{children}</Text>;
}

/**
 * Dev-only gallery: the design tokens (Design) and every component in every state
 * (Components), previewed in dark or light and with Reduce Motion on or off.
 * Not reachable in production builds.
 */
export function ComponentsGallery() {
  const [tab, setTab] = useState<'design' | 'components'>('design');
  const [preview, setPreview] = useState<'dark' | 'light'>(useResolvedThemeName());
  const motion = useMotionPreview((s) => s.preview);
  const setMotion = useMotionPreview((s) => s.setPreview);

  // Leaving the gallery puts motion back to the phone's setting.
  useEffect(() => () => setMotion('system'), [setMotion]);

  if (!config.devTools) return <Redirect href="/" />;

  return (
    <ThemeProvider name={preview}>
      <Screen scroll edges={[]} testID="components-gallery">
        <View className="gap-3 pt-4">
          <SegmentedControl options={TABS} value={tab} onChange={setTab} testID="gallery-tab" />
          <SegmentedControl
            options={THEMES}
            value={preview}
            onChange={setPreview}
            testID="gallery-theme"
          />
          <View className="gap-1">
            <Label>Motion</Label>
            <SegmentedControl
              options={MOTION}
              value={motion}
              onChange={(v: MotionPreview) => setMotion(v)}
              accessibilityLabel="Preview with Reduce Motion"
              testID="gallery-motion"
            />
          </View>
        </View>
        {tab === 'design' ? <DesignTab /> : <ComponentsTab />}
      </Screen>
    </ThemeProvider>
  );
}

function ComponentsTab() {
  return (
    <View testID="components-tab">
      <ButtonsSection />
      <InputsSection />
      <OtpSection />
      <ChoicesSection />
      <CardsSection />
      <StatusSection />
      <MoneySection />
      <SkeletonSection />
      <ListsSection />
      <StatesSection />
      <ToastSection />
      <SheetSection />
      <HapticsSection />
    </View>
  );
}

function ButtonsSection() {
  const { colors } = useTheme();
  const [phase, setPhase] = useState<'idle' | 'loading' | 'done'>('idle');
  const [following, setFollowing] = useState(false);

  useEffect(() => {
    if (phase === 'idle') return;
    const t = setTimeout(() => setPhase(phase === 'loading' ? 'done' : 'idle'), 1200);
    return () => clearTimeout(t);
  }, [phase]);

  return (
    <Section title="Buttons">
      <Label>Variants (press: scale + sheen on primary)</Label>
      <Button label="Primary" testID="btn-primary" />
      <Button label="Secondary" variant="secondary" testID="btn-secondary" />
      <Button label="Ghost" variant="ghost" testID="btn-ghost" />
      <Button label="Delete product" variant="destructive" testID="btn-destructive" />
      <Label>Sizes</Label>
      <View className="flex-row flex-wrap items-center gap-2">
        <Button label="Small" size="sm" />
        <Button label="Medium" />
        <Button label="Large" size="lg" />
      </View>
      <Label>Loading keeps the width · success check</Label>
      <Button
        label="Save changes"
        loading={phase === 'loading'}
        success={phase === 'done'}
        onPress={() => setPhase('loading')}
        testID="btn-save-demo"
      />
      <View className="flex-row gap-2">
        <Button label="Secondary" variant="secondary" loading className="flex-1" />
        <Button label="Ghost" variant="ghost" loading className="flex-1" />
      </View>
      <Label>Disabled</Label>
      <View className="flex-row flex-wrap gap-2">
        <Button label="Primary" disabled />
        <Button label="Secondary" variant="secondary" disabled />
        <Button label="Destructive" variant="destructive" disabled />
      </View>
      <Label>With icon</Label>
      <Button
        label="Share store"
        icon={<Ionicons name="share-outline" size={18} color={colors.textInverse} />}
      />
      <Label>Follow</Label>
      <View className="flex-row">
        <FollowButton
          following={following}
          name="Adaeze Prints"
          onPress={() => setFollowing((f) => !f)}
          testID="gallery-follow"
        />
      </View>
      <Label>Copy</Label>
      <CopyButton value="nexahub.app/adaezeprints" label="Copy link" />
      <CopyButton value="NXH-7Q2K-91" variant="inline" />
      <Label>Icon buttons (48 × 48 touch area)</Label>
      <View className="flex-row gap-2">
        <IconButton icon="share-outline" accessibilityLabel="Share" />
        <IconButton icon="heart-outline" accessibilityLabel="Save" variant="filled" />
        <IconButton icon="ellipsis-horizontal" accessibilityLabel="More" disabled />
      </View>
    </Section>
  );
}

function InputsSection() {
  const [error, setError] = useState<string>();
  const [search, setSearch] = useState('ankara');
  return (
    <Section title="Inputs">
      <Input label="Store name" placeholder="e.g. Adaeze Prints" testID="input-default" />
      <Input
        label="Username"
        defaultValue="adaeze"
        helper="This is your store link: nexahub.app/adaeze"
        testID="input-helper"
      />
      <Input
        label="Phone number"
        kind="phone"
        prefix="+234"
        defaultValue="0803 123"
        error="Enter an 11-digit Nigerian number"
        testID="input-error"
      />
      <Input label="Email" kind="email" error={error} helper="We send receipts here" />
      <Button
        label={error ? 'Clear the error' : 'Show an error (shake + buzz)'}
        variant="ghost"
        size="sm"
        onPress={() => setError(error ? undefined : 'Enter a valid email, like ada@mail.com')}
      />
      <Input label="Password" kind="password" defaultValue="hunter22" />
      <Input label="Search" clearable value={search} onChangeText={setSearch} />
      <Input label="Locked" defaultValue="locked@nexahub.ng" disabled testID="input-disabled" />
    </Section>
  );
}

function OtpSection() {
  const [code, setCode] = useState('');
  const [state, setState] = useState<'typing' | 'error' | 'success'>('typing');
  return (
    <Section title="Code boxes">
      <Text className="text-body-sm text-text-muted">
        Type: each box pops. 111111 shows the error shake; 123456 flashes chrome.
      </Text>
      <OtpInput
        value={code}
        autoFocus={false}
        error={state === 'error'}
        success={state === 'success'}
        onChange={(c) => {
          setCode(c);
          setState(c.length < 6 ? 'typing' : c === '123456' ? 'success' : 'error');
        }}
        testID="gallery-otp"
      />
      <Button label="Clear" variant="ghost" size="sm" onPress={() => setCode('')} />
    </Section>
  );
}

function ChoicesSection() {
  const [on, setOn] = useState(true);
  const [segment, setSegment] = useState<'all' | 'paid' | 'refunded'>('all');
  const [chips, setChips] = useState<string[]>(['Ebooks']);
  const [radio, setRadio] = useState('wrong-file');
  const [boxes, setBoxes] = useState<string[]>(['sales']);
  const toggle = (list: string[], v: string) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  return (
    <Section title="Choices">
      <Label>Segmented control</Label>
      <SegmentedControl
        options={[
          { value: 'all', label: 'All' },
          { value: 'paid', label: 'Paid' },
          { value: 'refunded', label: 'Refunded' },
        ]}
        value={segment}
        onChange={setSegment}
        testID="gallery-segment"
      />
      <Label>Toggle</Label>
      <View className="flex-row items-center justify-between">
        <Text className="text-body text-text">Sales notifications</Text>
        <Toggle value={on} onValueChange={setOn} accessibilityLabel="Sales notifications" />
      </View>
      <View className="flex-row items-center justify-between">
        <Text className="text-body text-text-muted">Disabled</Text>
        <Toggle value={false} disabled accessibilityLabel="Disabled" />
      </View>
      <Label>Chips</Label>
      <View className="flex-row flex-wrap gap-2">
        {['Ebooks', 'Courses', 'Templates', 'Music'].map((c) => (
          <Chip
            key={c}
            label={c}
            selected={chips.includes(c)}
            onPress={() => setChips((l) => toggle(l, c))}
          />
        ))}
        <Chip label="Under ₦5,000" onRemove={() => toast.show('Filter removed')} />
        <Chip label="Disabled" disabled />
      </View>
      <Label>Radio</Label>
      <Card flush className="px-4">
        {[
          { v: 'wrong-file', t: 'I got the wrong file' },
          { v: 'not-working', t: 'It doesn’t open or play' },
          { v: 'not-described', t: 'Not as described' },
        ].map((o, i) => (
          <Pressable
            key={o.v}
            onPress={() => {
              haptics.selection();
              setRadio(o.v);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: radio === o.v }}
            className={`min-h-14 flex-row items-center gap-3 ${i < 2 ? 'border-b border-border' : ''}`}>
            <SelectionMark kind="radio" selected={radio === o.v} />
            <Text className="flex-1 text-body text-text">{o.t}</Text>
          </Pressable>
        ))}
      </Card>
      <Label>Checkbox</Label>
      <Card flush className="px-4">
        {[
          { v: 'sales', t: 'Sales' },
          { v: 'payouts', t: 'Payouts' },
        ].map((o, i) => (
          <Pressable
            key={o.v}
            onPress={() => {
              haptics.selection();
              setBoxes((l) => toggle(l, o.v));
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: boxes.includes(o.v) }}
            className={`min-h-14 flex-row items-center gap-3 ${i < 1 ? 'border-b border-border' : ''}`}>
            <SelectionMark kind="checkbox" selected={boxes.includes(o.v)} />
            <Text className="flex-1 text-body text-text">{o.t}</Text>
          </Pressable>
        ))}
      </Card>
    </Section>
  );
}

function CardsSection() {
  return (
    <Section title="Cards">
      <Card>
        <Text className="font-display text-subheading text-text">Static card</Text>
        <Text className="text-body-sm text-text-muted">Content grouped on a surface.</Text>
      </Card>
      <Card onPress={() => toast.show('Card pressed')} accessibilityLabel="Pressable card">
        <Text className="font-display text-subheading text-text">Pressable card</Text>
        <Text className="text-body-sm text-text-muted">Press and hold: it scales to 0.97.</Text>
      </Card>
      <Label>Product cards</Label>
      <View className="flex-row gap-3">
        <ProductCard
          className="flex-1"
          title="Ankara Print Pattern Pack (40 designs)"
          storeName="Adaeze Prints"
          priceKobo={450000}
          imageUrl={SAMPLE_IMAGE}
          typeLabel="Digital"
          featured
          onPress={() => toast.show('Product pressed')}
        />
        <ProductCard
          className="flex-1"
          title="JAMB Physics Past Questions 2015–2025"
          storeName="StudySmart Abuja"
          priceKobo={150000}
          compareAtKobo={250000}
          typeLabel="Ebook"
          onPress={() => {}}
        />
      </View>
      <ProductCard
        layout="row"
        title="Adire wrap dress"
        storeName="Adaeze Prints"
        priceKobo={1800000}
        priceFrom
        availability={{ state: 'low_stock', label: 'Only 2 left' }}
        typeLabel="Clothing"
        onPress={() => {}}
        testID="gallery-product-physical"
      />
      <ProductCard
        layout="row"
        title="Logo design — 3 concepts"
        storeName="Kola Creates"
        priceKobo={2500000}
        typeLabel="Service"
        onPress={() => {}}
      />
    </Section>
  );
}

function StatusSection() {
  return (
    <Section title="Badges and avatars">
      <Label>Status: always a mark and words, never colour alone</Label>
      <View className="flex-row flex-wrap gap-2">
        <Badge label="Paid" variant="success" />
        <Badge label="Waiting for the seller" variant="warning" />
        <Badge label="Failed" variant="error" />
        <Badge label="In review" variant="info" />
      </View>
      <Label>Other</Label>
      <View className="flex-row flex-wrap gap-2">
        <Badge label="Neutral" />
        <Badge label="Featured" variant="chrome" />
        <Badge label="Seller" variant="inverse" />
      </View>
      <View className="flex-row items-end gap-3">
        <Avatar name="Tunde Bakare" size="sm" />
        <Avatar name="Tunde Bakare" size="md" />
        <Avatar name="Tunde Bakare" size="lg" uri="https://picsum.photos/seed/nexa-tunde/200" />
        <Avatar name="Chiamaka Obi" size="xl" ring />
      </View>
    </Section>
  );
}

function MoneySection() {
  const [i, setI] = useState(0);
  const [hidden, setHidden] = useState(false);
  const amount = SAMPLE_BALANCES[i % SAMPLE_BALANCES.length] ?? 0;
  return (
    <Section title="Money">
      <PriceText amountKobo={450000} testID="price-whole" />
      <PriceText amountKobo={1250050} size="lg" />
      <PriceText amountKobo={2500000} compareAtKobo={3500000} size="xl" />
      <PriceText amountKobo={0} alwaysShowKobo />
      <PriceText amountKobo={-25000} />
      <Label>Animated amount (characters roll; no maths)</Label>
      <AnimatedAmount
        amountKobo={amount}
        hiddenText={hidden ? '₦ •••••' : undefined}
        textClassName="font-display text-display text-text"
        testID="gallery-amount"
      />
      <View className="flex-row gap-2">
        <Button
          label="Next figure"
          size="sm"
          variant="secondary"
          onPress={() => setI((n) => n + 1)}
        />
        <Button
          label={hidden ? 'Show amounts' : 'Hide amounts'}
          size="sm"
          variant="ghost"
          onPress={() => setHidden((h) => !h)}
        />
      </View>
    </Section>
  );
}

function SkeletonSection() {
  const [loaded, setLoaded] = useState(false);
  return (
    <Section title="Loading">
      <Label>Blocks (chrome shimmer; still with Reduce Motion)</Label>
      <View className="flex-row gap-3">
        <Skeleton className="h-16 w-16 rounded-full" />
        <SkeletonText lines={3} className="flex-1" />
      </View>
      <Label>Shaped like the real thing</Label>
      <View className="flex-row gap-3">
        <View className="flex-1">
          <SkeletonProductCard />
        </View>
        <View className="flex-1">
          <SkeletonProductCard />
        </View>
      </View>
      <SkeletonProductCard layout="row" />
      <SkeletonListItem avatar />
      <Label>Swap to content with a crossfade</Label>
      {loaded ? (
        <Appear>
          <ProductCard
            layout="row"
            title="Logo design — 3 concepts"
            storeName="Kola Creates"
            priceKobo={2500000}
            typeLabel="Service"
          />
        </Appear>
      ) : (
        <SkeletonProductCard layout="row" />
      )}
      <Button
        label={loaded ? 'Back to loading' : 'Finish loading'}
        size="sm"
        variant="secondary"
        onPress={() => setLoaded((l) => !l)}
      />
    </Section>
  );
}

function ListsSection() {
  const [following, setFollowing] = useState(false);
  return (
    <Section title="Rows and headers">
      <Card flush className="px-4">
        <ListItem title="Plain row" />
        <ListItem title="With subtitle" subtitle="Secondary text" icon="document-text-outline" />
        <ListItem title="Pressable" icon="cash-outline" onPress={() => toast.show('Row pressed')} />
        <ListItem
          title="Custom left and right"
          left={<Avatar name="Ngozi Eze" size="md" />}
          right={<Badge label="New" variant="chrome" />}
        />
        <ListItem title="Disabled" icon="lock-closed-outline" onPress={() => {}} disabled last />
      </Card>
      <View className="-mx-4">
        <StoreHeader
          name="Adaeze Prints"
          slug="adaezeprints"
          location="Yaba, Lagos"
          bio="Hand-drawn Ankara patterns and print-ready textile designs."
          followerCount={12480}
          productCount={36}
          verified
          following={following}
          onFollowPress={() => setFollowing((f) => !f)}
        />
      </View>
      <Text className="text-body-sm text-text-muted">
        Pull to refresh: try it on Home, Discover, Orders or Earnings (chrome spinner).
      </Text>
    </Section>
  );
}

const ILLUSTRATIONS: IllustrationKind[] = [
  'empty',
  'search',
  'messages',
  'inbox',
  'library',
  'orders',
  'offline',
  'error',
];

function StatesSection() {
  return (
    <Section title="Empty and error">
      <Label>Illustrations</Label>
      <View className="flex-row flex-wrap justify-between gap-y-3">
        {ILLUSTRATIONS.map((k) => (
          <View key={k} className="items-center gap-1">
            <Illustration kind={k} size={96} />
            <Text className="text-caption text-text-subtle">{k}</Text>
          </View>
        ))}
        <View className="items-center gap-1">
          <Illustration icon="storefront-outline" size={96} />
          <Text className="text-caption text-text-subtle">any icon</Text>
        </View>
      </View>
      <Card>
        <EmptyState
          title="No products yet"
          description="Add your first product to start selling."
          icon="pricetag-outline"
          actionLabel="Add product"
          onAction={() => toast.show('Action pressed')}
        />
      </Card>
      <Card>
        <EmptyState
          title="No results for “ankra”"
          description="Check the spelling or try fewer words."
          icon="search-outline"
        />
      </Card>
      <Card>
        <ErrorState onRetry={() => toast.show('Retrying…')} />
      </Card>
      <Card>
        <ErrorState variant="offline" />
      </Card>
      <Card>
        <ErrorState onRetry={() => {}} retrying message="Retrying now…" />
      </Card>
    </Section>
  );
}

function ToastSection() {
  return (
    <Section title="Toast">
      <Toast message="Link copied" />
      <Toast message="Product published" variant="success" />
      <Toast message="Payment failed. Try again." variant="error" />
      <Text className="text-body-sm text-text-muted">
        Live toasts drop in from the top, hide after 3.5 s, and can be swiped up or sideways.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <Button
          label="Info"
          size="sm"
          variant="secondary"
          onPress={() => toast.show('Link copied')}
        />
        <Button
          label="Success"
          size="sm"
          variant="secondary"
          onPress={() => toast.show('Saved', 'success')}
        />
        <Button
          label="Error"
          size="sm"
          variant="secondary"
          onPress={() => toast.show('Something went wrong', 'error')}
        />
        <Button
          label="Queue three"
          size="sm"
          variant="ghost"
          onPress={() => {
            toast.show('First: saved', 'success');
            toast.show('Second: link copied');
            toast.show('Third: couldn’t refresh', 'error');
          }}
        />
      </View>
    </Section>
  );
}

function SheetSection() {
  const [open, setOpen] = useState<'none' | 'content' | 'snap' | 'form'>('none');
  const close = () => setOpen('none');
  return (
    <Section title="Sheet">
      <Text className="text-body-sm text-text-muted">
        Drag the top bar down to close, or between heights; tap outside or Back to close.
      </Text>
      <Button label="Open sheet" onPress={() => setOpen('content')} testID="open-sheet" />
      <Button label="Two heights" variant="secondary" onPress={() => setOpen('snap')} />
      <Button label="With a field (keyboard)" variant="secondary" onPress={() => setOpen('form')} />
      <Sheet
        visible={open === 'content'}
        onClose={close}
        title="Share your store"
        testID="demo-sheet">
        <ListItem icon="link-outline" title="Copy link" onPress={close} />
        <ListItem icon="logo-whatsapp" title="WhatsApp" onPress={close} last />
      </Sheet>
      <Sheet visible={open === 'snap'} onClose={close} title="Filters" snapPoints={[0.5, 0.9]}>
        <Text className="text-body text-text-muted">
          Opens at half height; drag up for more room.
        </Text>
      </Sheet>
      <Sheet visible={open === 'form'} onClose={close} title="Rename">
        <View className="gap-4">
          <Input label="Store name" defaultValue="Adaeze Prints" autoFocus />
          <Button label="Save" onPress={close} />
        </View>
      </Sheet>
    </Section>
  );
}

function HapticsSection() {
  const enabled = useHapticsPreference((s) => s.enabled);
  const reduced = useReducedMotionSetting();
  return (
    <Section title="Vibration and motion">
      <Text className="text-body-sm text-text-muted">
        Vibration is {enabled ? 'on' : 'off'} (Profile → Vibration). Reduce Motion is{' '}
        {reduced ? 'on' : 'off'} for this preview.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <Button label="Tap" size="sm" variant="secondary" onPress={haptics.tap} />
        <Button label="Selection" size="sm" variant="secondary" onPress={haptics.selection} />
        <Button label="Success" size="sm" variant="secondary" onPress={haptics.success} />
        <Button label="Error" size="sm" variant="secondary" onPress={haptics.error} />
      </View>
    </Section>
  );
}
