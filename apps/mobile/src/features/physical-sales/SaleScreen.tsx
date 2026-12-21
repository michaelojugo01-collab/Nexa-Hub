import Ionicons from '@expo/vector-icons/Ionicons';
import {
  isApiError,
  type DeclineReason,
  type SellerOrder,
  type TrackingUpdateRequest,
} from '@nexa/api-contract';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Linking, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PriceText,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { dateTime } from '@/features/checkout/order-ui';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { Timeline } from '@/features/disputes/Timeline';
import { ItemHeader } from '@/features/library/ItemHeader';
import { ChoiceRow } from '@/features/physical-checkout/ChoiceRow';
import { STAGE } from '@/features/physical-checkout/stage';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { salesCopy as words } from './copy';
import { usePhysicalSale, useSaleAction, type SaleAction } from './use-physical-sales';

type SheetKind = 'decline' | 'send' | 'update' | 'delivered' | 'pickup' | null;
type Fields = Record<string, string>;

const DECLINE_REASONS: DeclineReason[] = ['out_of_stock', 'cant_deliver', 'price_error', 'other'];
const EVENTS: TrackingUpdateRequest['event'][] = [
  'picked_up',
  'in_transit',
  'out_for_delivery',
  'failed_attempt',
];

/** /seller/orders/[id]: one physical order and the actions the server allows now (`can`). */
export function SaleScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const on = useFeatureFlag('physicalOrders');
  const sale = usePhysicalSale(id);

  if (!on) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="sale">
        <ItemHeader title={words.title} testID="sale-header" />
        <EmptyState
          className="flex-1"
          icon="cube-outline"
          title={words.unavailable}
          testID="sale-unavailable"
        />
      </Screen>
    );
  }
  if (sale.isPending) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="sale">
        <ItemHeader title={words.title} testID="sale-header" />
        <View className="gap-3 px-5" testID="sale-loading">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-24 w-full" />
        </View>
      </Screen>
    );
  }
  if (!sale.data) {
    return (
      <Screen padded={false} edges={['top', 'bottom']} testID="sale">
        <ItemHeader title={words.title} testID="sale-header" />
        <ErrorState
          className="flex-1"
          variant={isOfflineError(sale.error) ? 'offline' : 'error'}
          message={errorMessage(sale.error)}
          onRetry={() => void sale.refetch()}
          testID="sale-error"
        />
      </Screen>
    );
  }
  return <SaleView sale={sale.data} />;
}

function SaleView({ sale }: { sale: SellerOrder }) {
  const { colors } = useTheme();
  const action = useSaleAction(sale.id);
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [fields, setFields] = useState<Fields>({});
  // One key per accept or dispatch attempt (a retry after a network error reuses it).
  const keys = useRef<Record<string, string>>({});
  const keyFor = (k: string) => (keys.current[k] ??= newIdempotencyKey(`sale-${k}`));
  const stage = STAGE[sale.stage];
  const f = sale.fulfilment;
  const can = sale.can;

  const act = (a: SaleAction, done: string) =>
    action.mutate(a, {
      onSuccess: () => {
        setSheet(null);
        setFields({});
        delete keys.current[a.type];
        haptics.success();
        toast.show(done, 'success');
      },
      onError: (e) => {
        const fieldErrors = isApiError(e)
          ? ((e.details as { fields?: Fields } | undefined)?.fields ?? {})
          : {};
        setFields(fieldErrors);
        if (!Object.keys(fieldErrors).length) {
          haptics.error();
          toast.show(errorMessage(e), 'error');
        }
      },
    });

  const main: ReactNode = can.accept ? (
    <Button
      label={words.accept}
      fullWidth
      loading={action.isPending && sheet === null}
      onPress={() => act({ type: 'accept', key: keyFor('accept') }, words.accepted)}
      testID="sale-accept"
    />
  ) : can.pack ? (
    <Button
      label={words.pack}
      fullWidth
      loading={action.isPending}
      onPress={() => act({ type: 'pack' }, words.packed)}
      testID="sale-pack"
    />
  ) : can.dispatch.length > 0 ? (
    <Button label={words.send} fullWidth onPress={() => setSheet('send')} testID="sale-send" />
  ) : can.confirmPickup ? (
    <Button
      label={words.enterCode}
      fullWidth
      onPress={() => setSheet('pickup')}
      testID="sale-enter-code"
    />
  ) : can.markDelivered ? (
    <Button
      label={words.markDelivered}
      fullWidth
      onPress={() => setSheet('delivered')}
      testID="sale-delivered"
    />
  ) : undefined;

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll footer={main} testID="sale">
      <ItemHeader title={words.orderTitle(sale.number)} testID="sale-header" />
      <View className="gap-5 px-5 pb-6">
        <Card className="gap-3" testID="sale-status">
          <View className="flex-row">
            <Badge
              label={stage.label}
              variant={stage.variant}
              icon={stage.icon}
              testID="sale-stage"
            />
          </View>
          <Text className="text-body-lg text-text" testID="sale-line">
            {sale.statusLine}
          </Text>
          {can.decline ? (
            <Button
              label={words.decline}
              variant="ghost"
              onPress={() => setSheet('decline')}
              testID="sale-decline"
            />
          ) : null}
          {can.addTrackingUpdate ? (
            <Button
              label={words.addUpdate}
              variant="secondary"
              onPress={() => setSheet('update')}
              testID="sale-add-update"
            />
          ) : null}
        </Card>

        <Section title={words.buyer} testID="sale-buyer">
          <Text className="text-body text-text">{sale.buyerFirstName}</Text>
          {sale.address ? (
            <View className="gap-1" testID="sale-address">
              <Text className="font-display text-label uppercase text-text-muted">
                {words.deliverTo}
              </Text>
              <Text className="text-body-sm text-text">{sale.address.name}</Text>
              <Text className="text-body-sm text-text">{sale.address.summary}</Text>
              {sale.address.landmark ? (
                <Text className="text-body-sm text-text-muted">{sale.address.landmark}</Text>
              ) : null}
              {sale.address.notes ? (
                <Text className="text-body-sm text-text-muted">{sale.address.notes}</Text>
              ) : null}
            </View>
          ) : sale.buyerArea ? (
            <Text className="text-body-sm text-text-muted">{sale.buyerArea}</Text>
          ) : null}
          {sale.buyerPhone ? (
            <Button
              label={words.callBuyer}
              variant="secondary"
              size="sm"
              onPress={() => void Linking.openURL(`tel:${sale.buyerPhone}`)}
              testID="sale-call-buyer"
            />
          ) : can.accept ? (
            <Text className="text-caption text-text-muted" testID="sale-after-accept">
              {words.phoneAfterAccept}
            </Text>
          ) : null}
        </Section>

        <Section title={words.items} testID="sale-items">
          {sale.lines.map((l, i) => (
            <View key={`${l.productId}-${l.variantId ?? ''}`} className="flex-row gap-3">
              <View className="flex-1">
                <Text className="text-body text-text">{`${l.quantity} × ${l.title}`}</Text>
                {l.variantLabel ? (
                  <Text className="text-caption text-text-muted">{l.variantLabel}</Text>
                ) : null}
              </View>
              <PriceText amountKobo={l.lineTotal.amountKobo} testID={`sale-items-line-${i}`} />
            </View>
          ))}
          <Row label={words.delivery} testID="sale-delivery">
            {sale.deliveryFee ? (
              <PriceText amountKobo={sale.deliveryFee.amountKobo} size="sm" />
            ) : (
              <Text className="text-body-sm text-text">{sale.delivery.label}</Text>
            )}
          </Row>
          <Text className="text-caption text-text-muted">{sale.delivery.label}</Text>
          <Row label={words.total} testID="sale-total">
            <PriceText amountKobo={sale.total.amountKobo} />
          </Row>
          <Row label={words.youGet} testID="sale-net">
            <PriceText amountKobo={sale.sellerNet.amountKobo} />
          </Row>
          <View className="flex-row items-start gap-2" testID="sale-release">
            <Ionicons
              name="lock-closed-outline"
              size={16}
              color={colors.textMuted}
              accessible={false}
            />
            <Text className="flex-1 text-body-sm text-text-muted">{sale.release.label}</Text>
          </View>
        </Section>

        {f.rider ? (
          <Section title={words.rider} testID="sale-rider">
            <Text className="text-body text-text">{f.rider.name}</Text>
          </Section>
        ) : null}

        {f.events.length > 0 ? (
          <Section title={words.updates} testID="sale-updates">
            {[...f.events].reverse().map((e) => (
              <View key={e.id}>
                <Text className="text-body-sm text-text">
                  {e.label}
                  {e.note ? ` · ${e.note}` : ''}
                </Text>
                <Text className="text-caption text-text-muted">{dateTime(e.at)}</Text>
              </View>
            ))}
          </Section>
        ) : null}

        <View className="gap-2">
          <Text accessibilityRole="header" className="font-display text-subheading text-text">
            {words.history}
          </Text>
          <Timeline events={sale.timeline} viewer="seller" testID="sale-timeline" />
        </View>
      </View>

      <DeclineSheet
        visible={sheet === 'decline'}
        busy={action.isPending}
        onClose={() => setSheet(null)}
        onDecline={(reason, note) =>
          act({ type: 'decline', body: { reason, note: note || null } }, words.declined)
        }
      />
      <SendSheet
        visible={sheet === 'send'}
        methods={can.dispatch}
        busy={action.isPending}
        fields={fields}
        onClose={() => {
          setSheet(null);
          setFields({});
        }}
        onSend={(body) =>
          act(
            { type: 'dispatch', body, key: keyFor('dispatch') },
            body.method === 'pickup' ? words.readyForPickup : words.sent,
          )
        }
      />
      <UpdateSheet
        visible={sheet === 'update'}
        busy={action.isPending}
        onClose={() => setSheet(null)}
        onAdd={(event, note) =>
          act({ type: 'tracking', body: { event, note: note || null } }, words.updated)
        }
      />
      <Sheet
        visible={sheet === 'delivered'}
        onClose={() => setSheet(null)}
        title={words.deliveredTitle}
        testID="sale-delivered-sheet">
        <View className="gap-4">
          <Text className="text-body text-text">{words.deliveredBody}</Text>
          <Button
            label={words.deliveredYes}
            fullWidth
            loading={action.isPending}
            onPress={() => act({ type: 'delivered' }, words.delivered)}
            testID="sale-delivered-yes"
          />
          <Button
            label={words.cancel}
            variant="secondary"
            fullWidth
            onPress={() => setSheet(null)}
            testID="sale-delivered-no"
          />
        </View>
      </Sheet>
      <PickupSheet
        visible={sheet === 'pickup'}
        busy={action.isPending}
        onClose={() => setSheet(null)}
        onConfirm={(code) => act({ type: 'pickup', code }, words.pickedUp)}
      />
    </Screen>
  );
}

function Section({
  title,
  children,
  testID,
}: {
  title: string;
  children: ReactNode;
  testID: string;
}) {
  return (
    <View className="gap-2" testID={testID}>
      <Text accessibilityRole="header" className="font-display text-subheading text-text">
        {title}
      </Text>
      {children}
    </View>
  );
}

function Row({ label, children, testID }: { label: string; children: ReactNode; testID: string }) {
  return (
    <View className="flex-row items-center justify-between" testID={testID}>
      <Text className="text-body-sm text-text-muted">{label}</Text>
      {children}
    </View>
  );
}

function DeclineSheet({
  visible,
  busy,
  onClose,
  onDecline,
}: {
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  onDecline: (reason: DeclineReason, note: string) => void;
}) {
  const [reason, setReason] = useState<DeclineReason | null>(null);
  const [note, setNote] = useState('');
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={words.declineTitle}
      testID="sale-decline-sheet">
      <View className="gap-3">
        <Text className="text-body text-text">{words.declineBody}</Text>
        {DECLINE_REASONS.map((r) => (
          <ChoiceRow
            key={r}
            title={words.declineReasons[r]}
            selected={reason === r}
            onPress={() => setReason(r)}
            testID={`sale-decline-reason-${r}`}
          />
        ))}
        <Input
          label={words.declineNote}
          value={note}
          onChangeText={setNote}
          maxLength={300}
          testID="sale-decline-note"
        />
        <Button
          label={words.declineYes}
          variant="destructive"
          fullWidth
          disabled={!reason}
          loading={busy}
          onPress={() => reason && onDecline(reason, note.trim())}
          testID="sale-decline-yes"
        />
        <Button
          label={words.keep}
          variant="secondary"
          fullWidth
          onPress={onClose}
          testID="sale-decline-keep"
        />
      </View>
    </Sheet>
  );
}

function SendSheet({
  visible,
  methods,
  busy,
  fields,
  onClose,
  onSend,
}: {
  visible: boolean;
  methods: SellerOrder['can']['dispatch'];
  busy: boolean;
  fields: Fields;
  onClose: () => void;
  onSend: (
    body: { method: 'self'; rider: { name: string; phone: string } } | { method: 'pickup' },
  ) => void;
}) {
  const courierOn = useFeatureFlag('courierDelivery');
  // Courier booking is Part B: it shows only once the server lists it and the flag is on.
  const shown = methods.filter((m) => m !== 'courier' || courierOn);
  const [method, setMethod] = useState<(typeof shown)[number] | null>(
    shown.length === 1 ? shown[0]! : null,
  );
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  return (
    <Sheet visible={visible} onClose={onClose} title={words.sendTitle} testID="sale-send-sheet">
      <View className="gap-3">
        {shown.map((m) => (
          <ChoiceRow
            key={m}
            title={words.methods[m]}
            detail={words.methodDetail[m]}
            selected={method === m}
            disabled={m === 'courier'}
            onPress={() => setMethod(m)}
            testID={`sale-send-method-${m}`}
          />
        ))}
        {method === 'self' ? (
          <>
            <Input
              label={words.riderName}
              kind="name"
              value={name}
              onChangeText={setName}
              error={fields.riderName}
              maxLength={60}
              testID="sale-rider-name"
            />
            <Input
              label={words.riderPhone}
              kind="phone"
              value={phone}
              onChangeText={setPhone}
              error={fields.riderPhone}
              maxLength={20}
              testID="sale-rider-phone"
            />
          </>
        ) : null}
        <Button
          label={method === 'pickup' ? words.pickupYes : words.sendYes}
          fullWidth
          disabled={method === null || method === 'courier'}
          loading={busy}
          onPress={() =>
            method === 'pickup'
              ? onSend({ method: 'pickup' })
              : method === 'self'
                ? onSend({ method: 'self', rider: { name: name.trim(), phone: phone.trim() } })
                : undefined
          }
          testID="sale-send-yes"
        />
      </View>
    </Sheet>
  );
}

function UpdateSheet({
  visible,
  busy,
  onClose,
  onAdd,
}: {
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  onAdd: (event: TrackingUpdateRequest['event'], note: string) => void;
}) {
  const [event, setEvent] = useState<TrackingUpdateRequest['event'] | null>(null);
  const [note, setNote] = useState('');
  return (
    <Sheet visible={visible} onClose={onClose} title={words.updateTitle} testID="sale-update-sheet">
      <View className="gap-3">
        {EVENTS.map((e) => (
          <ChoiceRow
            key={e}
            title={words.events[e]}
            selected={event === e}
            onPress={() => setEvent(e)}
            testID={`sale-update-${e}`}
          />
        ))}
        <Input
          label={words.updateNote}
          value={note}
          onChangeText={setNote}
          maxLength={200}
          testID="sale-update-note"
        />
        <Button
          label={words.updateYes}
          fullWidth
          disabled={!event}
          loading={busy}
          onPress={() => event && onAdd(event, note.trim())}
          testID="sale-update-yes"
        />
      </View>
    </Sheet>
  );
}

function PickupSheet({
  visible,
  busy,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  onConfirm: (code: string) => void;
}) {
  const [code, setCode] = useState('');
  return (
    <Sheet visible={visible} onClose={onClose} title={words.codeTitle} testID="sale-pickup-sheet">
      <View className="gap-3">
        <Text className="text-body text-text">{words.codeBody}</Text>
        <Input
          label={words.code}
          kind="number"
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, ''))}
          maxLength={6}
          testID="sale-pickup-code"
        />
        <Button
          label={words.codeYes}
          fullWidth
          disabled={code.length !== 6}
          loading={busy}
          onPress={() => onConfirm(code)}
          testID="sale-pickup-yes"
        />
      </View>
    </Sheet>
  );
}
