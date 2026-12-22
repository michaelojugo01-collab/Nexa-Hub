import Ionicons from '@expo/vector-icons/Ionicons';
import type { Order, PhysicalStage } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Badge, Button, Card, CopyButton, Input, Screen, Sheet, Text } from '@/components';
import { ReviewPromptCard } from '@/features/reviews/ReviewPromptCard';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { SafetyTips } from '@/features/campus/SafetyTips';
import { copy as chatCopy } from '@/features/chat/copy';
import { StartChatButton } from '@/features/chat/StartChatButton';
import { dateTime } from '@/features/checkout/order-ui';
import { Timeline } from '@/features/disputes/Timeline';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { checkoutCopy as words } from './copy';
import { PhysicalSummary } from './PhysicalSummary';
import { STAGE } from './stage';
import { ChoiceRow } from './ChoiceRow';
import { ReturnCard } from './ReturnCard';
import { PROBLEM_KIND, whatsappLink } from './returns-ui';
import { useConfirmReceived } from './use-physical-checkout';
import { useEscalateReturn, useReportPhysicalProblem } from './use-physical-returns';

/** Nothing left to hand over: meeting tips no longer help. */
const SETTLED: PhysicalStage[] = ['delivered', 'done', 'returns', 'cancelled'];

/**
 * A physical order for the buyer (R5): the server's stage and sentence, the rider (their
 * phone, R5-10) or the pickup code, delivery updates, the money summary with Buyer
 * Protection, the timeline, and "I've received it" when the server allows it. Part B: the
 * courier and tracking number, the return and "Ask Nexa", "Report a problem" (the kinds the
 * server allows), and "Chat on WhatsApp" when the seller has a verified number.
 */
export function PhysicalOrderView({ order }: { order: Order }) {
  const info = order.physical!;
  const { colors } = useTheme();
  const stage = STAGE[info.stage];
  const confirm = useConfirmReceived(order.id);
  const [asking, setAsking] = useState(false);
  // The sheet covers toasts, so a refusal is shown inside it.
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const f = info.fulfilment;
  const storeSlug = order.item?.store.slug ?? '';
  const escalate = useEscalateReturn(order.id);
  const report = useReportPhysicalProblem(order.id);
  const [sheet, setSheet] = useState<'escalate' | 'problem' | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [kind, setKind] = useState<(typeof info.problemKinds)[number] | null>(null);
  const openSheet = (which: 'escalate' | 'problem') => {
    setSheetError(null);
    setNote('');
    setKind(info.problemKinds[0] ?? null);
    setSheet(which);
  };

  const main = info.can.confirmReceived ? (
    <Button
      label={words.received}
      fullWidth
      onPress={() => {
        setConfirmError(null);
        setAsking(true);
      }}
      testID="physical-order-received"
    />
  ) : info.can.pay ? (
    <Button
      label={words.pay}
      fullWidth
      onPress={() => router.push({ pathname: '/checkout/physical/[id]', params: { id: order.id } })}
      testID="physical-order-pay"
    />
  ) : undefined;

  return (
    <Screen padded={false} edges={['top', 'bottom']} scroll footer={main} testID="physical-order">
      <ItemHeader title={words.trackerTitle} testID="physical-order-header" />
      <View className="gap-5 px-5 pb-6">
        <ReviewPromptCard orderId={order.id} testID="physical-order-review" />
        <Card className="gap-3" testID="physical-order-status">
          <View className="flex-row">
            <Badge
              label={stage.label}
              variant={stage.variant}
              icon={stage.icon}
              testID="physical-order-stage"
            />
          </View>
          <Text className="text-body-lg text-text" testID="physical-order-line">
            {info.statusLine}
          </Text>
          <Text className="text-caption text-text-muted">{order.item?.store.name}</Text>
          {f.autoConfirmAt && info.can.confirmReceived ? (
            <Text className="text-caption text-text-muted" testID="physical-order-auto">
              {words.autoConfirm(dateTime(f.autoConfirmAt))}
            </Text>
          ) : null}
        </Card>

        {f.pickupCode ? (
          <Card className="items-center gap-2" testID="physical-order-code">
            <Text className="font-display text-label uppercase text-text-muted">
              {words.pickupCode}
            </Text>
            <Text
              className="font-display text-title tracking-widest text-text"
              accessibilityLabel={`${words.pickupCode}: ${f.pickupCode.split('').join(' ')}`}
              testID="physical-order-code-value">
              {f.pickupCode}
            </Text>
            <Text className="text-center text-body-sm text-text-muted">{words.pickupCodeHelp}</Text>
          </Card>
        ) : null}

        {f.campus && !SETTLED.includes(info.stage) ? (
          <SafetyTips tips={f.campus.safetyTips} testID="physical-order-safety" />
        ) : null}

        {f.rider ? (
          <Card className="flex-row items-center gap-3" testID="physical-order-rider">
            <Ionicons name="bicycle-outline" size={22} color={colors.text} accessible={false} />
            <View className="flex-1">
              <Text className="font-display text-label uppercase text-text-muted">
                {words.rider}
              </Text>
              <Text className="text-body text-text">{f.rider.name}</Text>
            </View>
            <Button
              label={words.callRider(f.rider.name)}
              variant="secondary"
              size="sm"
              onPress={() => void Linking.openURL(`tel:${f.rider!.phone}`)}
              testID="physical-order-call"
            />
          </Card>
        ) : null}

        {f.courier ? (
          <Card className="gap-2" testID="physical-order-courier">
            <View className="flex-row items-center gap-3">
              <Ionicons name="cube-outline" size={22} color={colors.text} accessible={false} />
              <View className="flex-1">
                <Text className="font-display text-label uppercase text-text-muted">
                  {words.courier}
                </Text>
                <Text className="text-body text-text">{`${f.courier.name} · ${f.courier.service}`}</Text>
              </View>
            </View>
            {f.trackingNumber ? (
              <View className="flex-row items-center justify-between gap-3">
                <Text className="flex-1 text-body-sm text-text" testID="physical-order-tracking">
                  {words.trackingNumber(f.trackingNumber)}
                </Text>
                <CopyButton
                  value={f.trackingNumber}
                  label={words.copyTracking}
                  accessibilityLabel={words.trackingNumber(f.trackingNumber)}
                  testID="physical-order-tracking-copy"
                />
              </View>
            ) : null}
          </Card>
        ) : null}

        {f.events.length > 0 ? (
          <View className="gap-2" testID="physical-order-updates">
            <Text accessibilityRole="header" className="font-display text-subheading text-text">
              {words.updates}
            </Text>
            {[...f.events].reverse().map((e) => (
              <View key={e.id} className="flex-row gap-3">
                <Ionicons name="ellipse" size={8} color={colors.textMuted} accessible={false} />
                <View className="flex-1">
                  <Text className="text-body-sm text-text">
                    {e.label}
                    {e.note ? ` · ${e.note}` : ''}
                  </Text>
                  <Text className="text-caption text-text-muted">{dateTime(e.at)}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {info.problem ? (
          <Card className="gap-2" testID="physical-order-problem">
            <View className="flex-row items-center justify-between gap-3">
              <Text accessibilityRole="header" className="font-display text-subheading text-text">
                {words.problemReported}
              </Text>
              <Badge
                label={info.problem.status === 'open' ? words.problemOpen : words.problemResolved}
                variant={info.problem.status === 'open' ? 'warning' : 'neutral'}
                icon={info.problem.status === 'open' ? 'people-outline' : 'checkmark-done-outline'}
                testID="physical-order-problem-status"
              />
            </View>
            <Text className="text-body text-text">{PROBLEM_KIND[info.problem.kind].label}</Text>
            {info.problem.note ? (
              <Text className="text-body-sm text-text-muted">{info.problem.note}</Text>
            ) : null}
          </Card>
        ) : null}

        {info.return ? (
          <ReturnCard info={info.return} testID="physical-order-return">
            {info.can.escalateReturn ? (
              <Button
                label={words.askNexa}
                variant="secondary"
                fullWidth
                onPress={() => openSheet('escalate')}
                testID="physical-order-ask-nexa"
              />
            ) : null}
          </ReturnCard>
        ) : null}

        {info.can.requestReturn || info.can.reportProblem ? (
          <View className="gap-2" testID="physical-order-help">
            {info.can.requestReturn && info.returnWindowEndsAt ? (
              <Text className="text-body-sm text-text-muted" testID="physical-order-return-window">
                {words.returnsOpenUntil(dateTime(info.returnWindowEndsAt))}
              </Text>
            ) : null}
            {info.can.requestReturn ? (
              <Button
                label={words.returnIt}
                variant="secondary"
                fullWidth
                onPress={() =>
                  router.push({ pathname: '/orders/[id]/return', params: { id: order.id } })
                }
                testID="physical-order-return-it"
              />
            ) : null}
            {info.can.reportProblem && info.problemKinds.length > 0 ? (
              <Button
                label={words.reportProblem}
                variant="ghost"
                fullWidth
                onPress={() => openSheet('problem')}
                testID="physical-order-report"
              />
            ) : null}
          </View>
        ) : null}

        <PhysicalSummary info={info} testID="physical-order-summary" />

        {order.status !== 'pending' ? (
          <StartChatButton
            to={{ storeSlug }}
            context={{ orderId: order.id }}
            label={chatCopy.start.messageSeller}
            variant="secondary"
            testID="physical-order-message"
          />
        ) : null}
        {info.sellerWhatsapp ? (
          <Button
            label={words.chatWhatsapp}
            variant="secondary"
            fullWidth
            onPress={() => void Linking.openURL(whatsappLink(info.sellerWhatsapp!))}
            testID="physical-order-whatsapp"
          />
        ) : null}

        <View className="gap-2">
          <Text accessibilityRole="header" className="font-display text-subheading text-text">
            What happened
          </Text>
          <Timeline events={order.timeline} viewer="buyer" testID="physical-order-timeline" />
        </View>
      </View>

      <Sheet
        visible={asking}
        onClose={() => setAsking(false)}
        title={words.receivedConfirmTitle}
        testID="physical-order-confirm">
        <View className="gap-4">
          <Text className="text-body text-text">{words.receivedConfirmBody}</Text>
          {confirmError ? (
            <InlineNotice
              tone="error"
              message={confirmError}
              testID="physical-order-confirm-error"
            />
          ) : null}
          <Button
            label={words.receivedConfirmYes}
            fullWidth
            loading={confirm.isPending}
            onPress={() =>
              confirm.mutate(undefined, {
                onSuccess: () => {
                  setAsking(false);
                  haptics.success();
                  toast.show(words.receivedDone, 'success');
                },
                onError: (e) => {
                  haptics.error();
                  setConfirmError(errorMessage(e));
                },
              })
            }
            testID="physical-order-confirm-yes"
          />
          <Button
            label={words.receivedConfirmNo}
            variant="secondary"
            fullWidth
            onPress={() => setAsking(false)}
            testID="physical-order-confirm-no"
          />
        </View>
      </Sheet>

      <Sheet
        visible={sheet === 'escalate'}
        onClose={() => setSheet(null)}
        title={words.askNexaTitle}
        testID="physical-order-escalate">
        <View className="gap-4">
          <Text className="text-body text-text">{words.askNexaBody}</Text>
          <Input
            label={words.askNexaNote}
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={500}
            testID="physical-order-escalate-note"
          />
          {sheetError ? (
            <InlineNotice tone="error" message={sheetError} testID="physical-order-sheet-error" />
          ) : null}
          <Button
            label={words.askNexaYes}
            fullWidth
            loading={escalate.isPending}
            onPress={() =>
              escalate.mutate(note.trim() || null, {
                onSuccess: () => {
                  setSheet(null);
                  haptics.success();
                  toast.show(words.askNexaDone, 'success');
                },
                onError: (e) => {
                  haptics.error();
                  setSheetError(errorMessage(e));
                },
              })
            }
            testID="physical-order-escalate-yes"
          />
        </View>
      </Sheet>

      <Sheet
        visible={sheet === 'problem'}
        onClose={() => setSheet(null)}
        title={words.problemTitle}
        testID="physical-order-problem-sheet">
        <View className="gap-4">
          <View className="gap-2" accessibilityRole="radiogroup">
            {info.problemKinds.map((k) => (
              <ChoiceRow
                key={k}
                title={PROBLEM_KIND[k].label}
                detail={PROBLEM_KIND[k].detail}
                selected={kind === k}
                onPress={() => setKind(k)}
                testID={`physical-order-problem-${k}`}
              />
            ))}
          </View>
          <Input
            label={words.problemNote}
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={500}
            testID="physical-order-problem-note"
          />
          {sheetError ? (
            <InlineNotice tone="error" message={sheetError} testID="physical-order-sheet-error" />
          ) : null}
          <Button
            label={words.problemSend}
            fullWidth
            disabled={!kind}
            loading={report.isPending}
            onPress={() =>
              kind &&
              report.mutate(
                { kind, note: note.trim() || null },
                {
                  onSuccess: () => {
                    setSheet(null);
                    haptics.success();
                    toast.show(words.problemDone, 'success');
                  },
                  onError: (e) => {
                    haptics.error();
                    setSheetError(errorMessage(e));
                  },
                },
              )
            }
            testID="physical-order-problem-send"
          />
        </View>
      </Sheet>
    </Screen>
  );
}
