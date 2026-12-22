import Ionicons from '@expo/vector-icons/Ionicons';
import {
  isApiError,
  type DeclineReason,
  type DispatchRequest,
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
  CopyButton,
  EmptyState,
  ErrorState,
  Input,
  PriceText,
  Screen,
  Sheet,
  Skeleton,
  Text,
} from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { dateTime } from '@/features/checkout/order-ui';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { Timeline } from '@/features/disputes/Timeline';
import { campusCopy } from '@/features/campus/copy';
import { ItemHeader } from '@/features/library/ItemHeader';
import { ChoiceRow } from '@/features/physical-checkout/ChoiceRow';
import { ReturnCard } from '@/features/physical-checkout/ReturnCard';
import { STAGE } from '@/features/physical-checkout/stage';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { salesCopy as words } from './copy';
import {
  useCourierQuotes,
  usePhysicalSale,
  useSaleAction,
  type SaleAction,
} from './use-physical-sales';

type SheetKind =
  | 'decline'
  | 'send'
  | 'update'
  | 'delivered'
  | 'pickup'
  | 'return-decline'
  | 'return-received'
  | null;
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
  // A sheet covers the toasts, so a refusal while a sheet is open is shown inside it.
  const [sheetError, setSheetError] = useState<string | null>(null);
  const open = (k: SheetKind) => {
    setSheetError(null);
    setFields({});
    setSheet(k);
  };
  // One key per accept or dispatch attempt (a retry after a network error reuses it).
  const keys = useRef<Record<string, string>>({});
  const keyFor = (k: string) => (keys.current[k] ??= newIdempotencyKey(`sale-${k}`));
  const stage = STAGE[sale.stage];
  const f = sale.fulfilment;
  const can = sale.can;
  const ret = sale.return;
  // Which return action is the server's `handleReturn` about: the return's own status says.
  const returnStep = can.handleReturn ? ret?.status : undefined;

  const act = (a: SaleAction, done: string) =>
    action.mutate(a, {
      onSuccess: () => {
        setSheet(null);
        setFields({});
        setSheetError(null);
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
          if (sheet) setSheetError(errorMessage(e));
          else toast.show(errorMessage(e), 'error');
        }
      },
    });

  const main: ReactNode =
    returnStep === 'requested' ? (
      <Button
        label={words.returnApprove}
        fullWidth
        loading={action.isPending && sheet === null}
        onPress={() => act({ type: 'return', action: 'approve' }, words.returnApproved)}
        testID="sale-return-approve"
      />
    ) : returnStep === 'approved' ? (
      <Button
        label={words.returnReceived}
        fullWidth
        onPress={() => open('return-received')}
        testID="sale-return-received"
      />
    ) : can.accept ? (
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
      <Button label={words.send} fullWidth onPress={() => open('send')} testID="sale-send" />
    ) : can.confirmPickup ? (
      <Button
        label={words.enterCode}
        fullWidth
        onPress={() => open('pickup')}
        testID="sale-enter-code"
      />
    ) : can.markDelivered ? (
      <Button
        label={words.markDelivered}
        fullWidth
        onPress={() => open('delivered')}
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
              onPress={() => open('decline')}
              testID="sale-decline"
            />
          ) : null}
          {can.addTrackingUpdate ? (
            <Button
              label={words.addUpdate}
              variant="secondary"
              onPress={() => open('update')}
              testID="sale-add-update"
            />
          ) : null}
        </Card>

        {ret ? (
          <ReturnCard info={ret} title={words.returnTitle} testID="sale-return">
            {returnStep === 'requested' ? (
              <Button
                label={words.returnDecline}
                variant="ghost"
                onPress={() => open('return-decline')}
                testID="sale-return-decline"
              />
            ) : null}
          </ReturnCard>
        ) : null}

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
          ) : f.campus?.hostelDelivery ? (
            <View className="gap-1" testID="sale-hostel">
              <Text className="font-display text-label uppercase text-text-muted">
                {words.deliverTo}
              </Text>
              <Text className="text-body text-text">
                {campusCopy.checkout.deliverTo(
                  f.campus.hostelDelivery.hostel,
                  f.campus.hostelDelivery.room,
                )}
              </Text>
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

        {f.courier ? (
          <Section title={words.courierTitle} testID="sale-courier">
            <Text className="text-body text-text">{`${f.courier.name} · ${f.courier.service}`}</Text>
            {f.trackingNumber ? (
              <View className="flex-row items-center justify-between gap-3">
                <Text className="flex-1 text-body-sm text-text" testID="sale-tracking">
                  {words.trackingNumber(f.trackingNumber)}
                </Text>
                <CopyButton
                  value={f.trackingNumber}
                  label={words.copyTracking}
                  accessibilityLabel={words.trackingNumber(f.trackingNumber)}
                  testID="sale-tracking-copy"
                />
              </View>
            ) : null}
          </Section>
        ) : null}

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
        error={sheetError}
        visible={sheet === 'decline'}
        busy={action.isPending}
        onClose={() => setSheet(null)}
        onDecline={(reason, note) =>
          act({ type: 'decline', body: { reason, note: note || null } }, words.declined)
        }
      />
      <SendSheet
        saleId={sale.id}
        error={sheetError}
        visible={sheet === 'send'}
        methods={can.dispatch}
        busy={action.isPending}
        fields={fields}
        onClose={() => setSheet(null)}
        onSend={(body) =>
          act(
            { type: 'dispatch', body, key: keyFor('dispatch') },
            body.method === 'pickup'
              ? words.readyForPickup
              : body.method === 'courier'
                ? words.courierBooked
                : words.sent,
          )
        }
      />
      <UpdateSheet
        error={sheetError}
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
          <SheetError message={sheetError} />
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
      <ReturnDeclineSheet
        error={sheetError}
        fieldError={fields.reason}
        visible={sheet === 'return-decline'}
        busy={action.isPending}
        onClose={() => setSheet(null)}
        onDecline={(reason) =>
          act({ type: 'return', action: 'decline', body: { reason } }, words.returnDeclined)
        }
      />
      <Sheet
        visible={sheet === 'return-received'}
        onClose={() => setSheet(null)}
        title={words.returnReceivedTitle}
        testID="sale-return-received-sheet">
        <View className="gap-4">
          <Text className="text-body text-text">{words.returnReceivedBody}</Text>
          <SheetError message={sheetError} />
          <Button
            label={words.returnReceivedYes}
            fullWidth
            loading={action.isPending}
            onPress={() => act({ type: 'return', action: 'received' }, words.returnRefunded)}
            testID="sale-return-received-yes"
          />
          <Button
            label={words.cancel}
            variant="secondary"
            fullWidth
            onPress={() => setSheet(null)}
            testID="sale-return-received-no"
          />
        </View>
      </Sheet>
      <PickupSheet
        error={sheetError}
        visible={sheet === 'pickup'}
        busy={action.isPending}
        onClose={() => setSheet(null)}
        onConfirm={(code) => act({ type: 'pickup', code }, words.pickedUp)}
      />
    </Screen>
  );
}

function SheetError({ message }: { message: string | null }) {
  return message ? <InlineNotice tone="error" message={message} testID="sale-sheet-error" /> : null;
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
  error,
  visible,
  busy,
  onClose,
  onDecline,
}: {
  error: string | null;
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
        <SheetError message={error} />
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
  saleId,
  error,
  visible,
  methods,
  busy,
  fields,
  onClose,
  onSend,
}: {
  saleId: string;
  error: string | null;
  visible: boolean;
  methods: SellerOrder['can']['dispatch'];
  busy: boolean;
  fields: Fields;
  onClose: () => void;
  onSend: (body: DispatchRequest) => void;
}) {
  const courierOn = useFeatureFlag('courierDelivery');
  // Courier booking shows only once the server lists it and the flag is on.
  const shown = methods.filter((m) => m !== 'courier' || courierOn);
  const [method, setMethod] = useState<(typeof shown)[number] | null>(null);
  const chosen = method ?? (shown.length === 1 ? shown[0]! : null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const quotes = useCourierQuotes(saleId);
  const [quoteId, setQuoteId] = useState<string | null>(null);
  const prices = quotes.data?.data.filter((q) => q.available) ?? [];
  const picked = quoteId ?? prices[0]?.id ?? null;
  const getPrices = () => {
    setQuoteId(null);
    quotes.mutate();
  };
  const problem = quotes.error ? errorMessage(quotes.error) : error;
  return (
    <Sheet visible={visible} onClose={onClose} title={words.sendTitle} testID="sale-send-sheet">
      <View className="gap-3">
        {shown.map((m) => (
          <ChoiceRow
            key={m}
            title={words.methods[m]}
            detail={words.methodDetail[m]}
            selected={chosen === m}
            onPress={() => {
              setMethod(m);
              if (m === 'courier' && !quotes.data && !quotes.isPending) getPrices();
            }}
            testID={`sale-send-method-${m}`}
          />
        ))}
        {shown.includes('courier') && shown.includes('self') ? (
          <Text className="text-caption text-text-muted" testID="sale-courier-fallback">
            {words.courierFailedHint}
          </Text>
        ) : null}
        {chosen === 'courier' ? (
          <View className="gap-2" testID="sale-courier-prices">
            <Text className="font-display text-label uppercase text-text-muted">
              {words.courierPrices}
            </Text>
            {quotes.isPending ? <Skeleton className="h-14 w-full" /> : null}
            {prices.map((q, i) => (
              <ChoiceRow
                key={q.id}
                title={q.label}
                detail={q.etaLabel}
                selected={picked === q.id}
                onPress={() => setQuoteId(q.id)}
                right={q.fee ? <PriceText amountKobo={q.fee.amountKobo} size="sm" /> : null}
                testID={`sale-courier-quote-${i}`}
              />
            ))}
            {!quotes.isPending && !quotes.data ? (
              <Button
                label={words.courierGetPrices}
                variant="secondary"
                size="sm"
                onPress={getPrices}
                testID="sale-courier-get-prices"
              />
            ) : null}
          </View>
        ) : null}
        {chosen === 'self' ? (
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
        <SheetError message={problem} />
        <Button
          label={
            chosen === 'pickup'
              ? words.pickupYes
              : chosen === 'courier'
                ? words.courierBook
                : words.sendYes
          }
          fullWidth
          disabled={chosen === null || (chosen === 'courier' && !picked)}
          loading={busy}
          onPress={() => {
            if (chosen === 'pickup') onSend({ method: 'pickup' });
            else if (chosen === 'self') {
              onSend({ method: 'self', rider: { name: name.trim(), phone: phone.trim() } });
            } else if (chosen === 'courier' && picked) {
              onSend({ method: 'courier', quoteId: picked });
            }
          }}
          testID="sale-send-yes"
        />
      </View>
    </Sheet>
  );
}

function ReturnDeclineSheet({
  error,
  fieldError,
  visible,
  busy,
  onClose,
  onDecline,
}: {
  error: string | null;
  fieldError?: string;
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  onDecline: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={words.returnDeclineTitle}
      testID="sale-return-decline-sheet">
      <View className="gap-3">
        <Text className="text-body text-text">{words.returnDeclineBody}</Text>
        <Input
          label={words.returnDeclineReason}
          value={reason}
          onChangeText={setReason}
          error={fieldError}
          multiline
          maxLength={280}
          testID="sale-return-decline-reason"
        />
        <SheetError message={error} />
        <Button
          label={words.returnDeclineYes}
          variant="destructive"
          fullWidth
          disabled={reason.trim().length === 0}
          loading={busy}
          onPress={() => onDecline(reason.trim())}
          testID="sale-return-decline-yes"
        />
        <Button
          label={words.cancel}
          variant="secondary"
          fullWidth
          onPress={onClose}
          testID="sale-return-decline-keep"
        />
      </View>
    </Sheet>
  );
}

function UpdateSheet({
  error,
  visible,
  busy,
  onClose,
  onAdd,
}: {
  error: string | null;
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
        <SheetError message={error} />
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
  error,
  visible,
  busy,
  onClose,
  onConfirm,
}: {
  error: string | null;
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
          error={error ?? undefined}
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
