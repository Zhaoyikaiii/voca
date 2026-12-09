import {
  Animated,
  cleanup,
  createAnimatedValue,
  createMotion,
  effect,
  keymap,
  reduceMotion,
  Scroll,
  signal,
  Text,
  View,
  type InputRef,
} from "nsh";
import { Button, Input } from "nsh/base";
import { VocabUtils, type WordCard } from "voca-native";
import { getLocalizedModeMeta, resolveWordMeaning } from "../i18n";
import { formatRatingLabel, type VocaStore } from "../store";
import { getPalette } from "../theme";
import { FeedbackCanvas } from "./FeedbackCanvas";
import { compactKey, HintBadge } from "./HintBadge";

interface PracticeStageProps {
  store: VocaStore;
}

interface CharSlotProps {
  char: string;
  index: number;
  slotWidth: number;
  store: VocaStore;
  showGhost: () => boolean;
}

function CharacterSlot(props: CharSlotProps) {
  const scale = createAnimatedValue(1);
  let lastPopSeq = 0;

  effect(() => {
    const pulse = props.store.popPulse();
    if (pulse.seq === 0 || pulse.seq === lastPopSeq || pulse.index !== props.index) {
      return;
    }
    lastPopSeq = pulse.seq;
    if (reduceMotion() || props.store.settings().effectIntensity === "minimal") {
      return;
    }
    scale.set(1.16);
    Animated.spring(scale, { toValue: 1, stiffness: 460, damping: 22, mass: 0.7 }).start();
  });

  const status = () => {
    const typedText = props.store.typed();
    const mistakes = props.store.mistakeSlots();
    const flashIdx = props.store.errorFlashIndex();
    const revealed = props.store.hintRevealedCount();
    if (flashIdx === props.index) {
      return "flash";
    }
    if (props.index < typedText.length) {
      if (mistakes[props.index] !== undefined) {
        return "wrong";
      }
      return "typed";
    }
    if (props.index === typedText.length) {
      return "active";
    }
    if (props.index < revealed || props.showGhost()) {
      return "ghost";
    }
    return "idle";
  };

  const displayChar = () => {
    const typedText = props.store.typed();
    const mistakes = props.store.mistakeSlots();
    const currentStatus = status();
    if (currentStatus === "wrong") {
      return mistakes[props.index] ?? props.char;
    }
    if (currentStatus === "typed") {
      return typedText[props.index] ?? props.char;
    }
    if (currentStatus === "ghost" || props.index < props.store.hintRevealedCount()) {
      return props.char;
    }
    if (currentStatus === "active" && props.showGhost()) {
      return props.char;
    }
    if (props.char === " ") {
      return "·";
    }
    if (props.char === "-" || props.char === "'") {
      return props.char;
    }
    return " ";
  };

  return (
    <View
      style={{
        width: props.slotWidth,
        height: 46,
        alignItems: "center",
        justifyContent: "center",
        borderBottomWidth: 2,
        borderBottomColor:
          status() === "flash" || status() === "wrong"
            ? getPalette().danger
            : status() === "typed"
            ? getPalette().emerald
            : status() === "active"
            ? getPalette().accent
            : getPalette().slotUnderline,
        backgroundColor:
          status() === "flash" || status() === "wrong"
            ? getPalette().dangerSoft
            : status() === "active"
            ? getPalette().surface
            : "transparent",
        borderRadius: 6,
        transform: [{ scale }],
      }}
    >
      <Text
        style={{
          fontSize: props.slotWidth >= 28 ? 28 : 22,
          fontWeight: status() === "typed" ? "700" : "500",
          color:
            status() === "flash" || status() === "wrong"
              ? getPalette().danger
              : status() === "typed"
              ? getPalette().slotTyped
              : status() === "ghost" || (status() === "active" && props.showGhost())
              ? getPalette().slotGhost
              : getPalette().slotIdle,
        }}
      >
        {displayChar()}
      </Text>
    </View>
  );
}

function WordEditorModal(props: { card: WordCard; store: VocaStore }) {
  const spelling = signal(props.card.spelling);
  const meaningEn = signal(props.card.meaningEn);
  const meaningZh = signal(props.card.meaningZh);
  const phoneticUs = signal(props.card.phoneticUs);
  const pos = signal(props.card.pos);
  const exampleEn = signal(props.card.exampleEn);
  const exampleZh = signal(props.card.exampleZh);

  const palette = () => getPalette();
  const msg = () => props.store.messages().practice;

  const submitEdit = () =>
    props.store.saveWordEdit({
      wordId: props.card.id,
      spelling: spelling(),
      meaningEn: meaningEn(),
      meaningZh: meaningZh(),
      phoneticUs: phoneticUs(),
      pos: pos(),
      exampleEn: exampleEn(),
      exampleZh: exampleZh(),
    });

  let unbindSave = () => {};
  try {
    unbindSave = keymap.bind("mod+enter", submitEdit, { when: "always" });
  } catch {
    // Ignore unsupported keybinding environments.
  }
  cleanup(() => unbindSave());

  return (
    <View
      testID="word-editor-panel"
      style={{
        flex: 1,
        padding: 14,
        gap: 8,
        backgroundColor: palette().surfaceElevated,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: palette().borderStrong,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 15, fontWeight: "600", color: palette().textPrimary }}>
          {msg().editorTitle}
        </Text>
        <Button
          onPress={() => props.store.editingWord.set(false)}
          style={{
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 6,
            backgroundColor: palette().surfaceMuted,
          }}
        >
          <Text style={{ fontSize: 12, color: palette().textSecondary }}>{msg().editorCancel}</Text>
        </Button>
      </View>

      <Scroll style={{ flex: 1 }} contentStyle={{ gap: 8 }}>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 2, gap: 3 }}>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>{msg().editorSpelling}</Text>
            <Input
              testID="edit-spelling-input"
              value={spelling()}
              onChange={(e) => spelling.set(e.value)}
              style={{
                height: 30,
                paddingHorizontal: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: palette().border,
                backgroundColor: palette().surface,
                color: palette().textPrimary,
                fontSize: 12,
              }}
            />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>{msg().editorPos}</Text>
            <Input
              value={pos()}
              onChange={(e) => pos.set(e.value)}
              style={{
                height: 30,
                paddingHorizontal: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: palette().border,
                backgroundColor: palette().surface,
                color: palette().textPrimary,
                fontSize: 12,
              }}
            />
          </View>
          <View style={{ flex: 1.5, gap: 3 }}>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>{msg().editorPhoneticUs}</Text>
            <Input
              value={phoneticUs()}
              onChange={(e) => phoneticUs.set(e.value)}
              style={{
                height: 30,
                paddingHorizontal: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: palette().border,
                backgroundColor: palette().surface,
                color: palette().textPrimary,
                fontSize: 12,
              }}
            />
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>{msg().editorMeaningEn}</Text>
            <Input
              testID="edit-meaning-en-input"
              value={meaningEn()}
              onChange={(e) => meaningEn.set(e.value)}
              style={{
                height: 30,
                paddingHorizontal: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: palette().border,
                backgroundColor: palette().surface,
                color: palette().textPrimary,
                fontSize: 12,
              }}
            />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontSize: 11, color: palette().textMuted }}>{msg().editorMeaningZh}</Text>
            <Input
              testID="edit-meaning-input"
              value={meaningZh()}
              onChange={(e) => meaningZh.set(e.value)}
              style={{
                height: 30,
                paddingHorizontal: 10,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: palette().border,
                backgroundColor: palette().surface,
                color: palette().textPrimary,
                fontSize: 12,
              }}
            />
          </View>
        </View>

        <View style={{ gap: 3 }}>
          <Text style={{ fontSize: 11, color: palette().textMuted }}>{msg().editorExampleEn}</Text>
          <Input
            value={exampleEn()}
            onChange={(e) => exampleEn.set(e.value)}
            style={{
              height: 30,
              paddingHorizontal: 10,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: palette().border,
              backgroundColor: palette().surface,
              color: palette().textPrimary,
              fontSize: 12,
            }}
          />
        </View>

        <View style={{ gap: 3 }}>
          <Text style={{ fontSize: 11, color: palette().textMuted }}>{msg().editorExampleZh}</Text>
          <Input
            value={exampleZh()}
            onChange={(e) => exampleZh.set(e.value)}
            style={{
              height: 30,
              paddingHorizontal: 10,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: palette().border,
              backgroundColor: palette().surface,
              color: palette().textPrimary,
              fontSize: 12,
            }}
          />
        </View>
      </Scroll>

      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
        <Button
          testID="save-word-edit-btn"
          onPress={submitEdit}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 14,
            paddingVertical: 6,
            borderRadius: 8,
            backgroundColor: palette().accent,
          }}
        >
          <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>{msg().editorSave}</Text>
          <HintBadge label={compactKey("mod+enter")} onAccent />
        </Button>
      </View>
    </View>
  );
}

export function PracticeStage(props: PracticeStageProps) {
  let inputRef: InputRef | null = null;
  const cardMotion = createMotion();
  const cursorX = createAnimatedValue(0);
  const badgeVisible = signal(false);
  let badgeTimer: ReturnType<typeof setTimeout> | null = null;
  let lastErrorSeq = 0;
  let lastTransitionSeq = 0;
  let lastCompleteSeq = 0;

  const focusTypingInput = () => {
    if (inputRef && !props.store.paletteOpen() && !props.store.editingWord()) {
      inputRef.focus();
    }
  };

  props.store.registerTypingFocus(focusTypingInput);
  cleanup(() => {
    props.store.registerTypingFocus(null);
    if (badgeTimer) clearTimeout(badgeTimer);
  });

  const slotMetrics = () => {
    const card = props.store.currentCard();
    const len = card ? card.spelling.length : 8;
    const slotWidth = len <= 10 ? 34 : len <= 14 ? 27 : 21;
    const gap = len <= 10 ? 7 : 5;
    return { slotWidth, gap, step: slotWidth + gap, len };
  };

  effect(() => {
    const idx = props.store.typed().length;
    const { slotWidth, step, len } = slotMetrics();
    const clamped = Math.min(idx, Math.max(0, len - 1));
    const targetX = clamped * step + (slotWidth - 20) / 2;
    if (reduceMotion()) {
      cursorX.set(targetX);
    } else {
      Animated.spring(cursorX, {
        toValue: targetX,
        stiffness: 420,
        damping: 30,
        mass: 0.75,
      }).start();
    }
  });

  effect(() => {
    const seq = props.store.errorPulse();
    if (seq === 0 || seq === lastErrorSeq) {
      return;
    }
    lastErrorSeq = seq;
    if (!reduceMotion() && props.store.settings().effectIntensity !== "minimal") {
      void cardMotion.play("shake", { duration: 240 });
    }
  });

  effect(() => {
    const seq = props.store.cardTransitionSeq();
    if (seq === 0 || seq === lastTransitionSeq) {
      return;
    }
    lastTransitionSeq = seq;
    if (!reduceMotion() && props.store.settings().effectIntensity !== "minimal") {
      void cardMotion.play("fadeInRight", { duration: 190 });
    }
  });

  effect(() => {
    const pulse = props.store.completionPulse();
    if (pulse.seq === 0 || pulse.seq === lastCompleteSeq) {
      return;
    }
    lastCompleteSeq = pulse.seq;
    badgeVisible.set(true);
    if (badgeTimer) clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => {
      badgeVisible.set(false);
    }, 1800);
  });

  const showGhostSpelling = () => {
    const mode = props.store.activeMode();
    const step = props.store.effectiveStep();
    return mode === "copy" || step === "copy";
  };

  const isWordCompleted = () => {
    const card = props.store.currentCard();
    if (!card) {
      return false;
    }
    return (
      props.store.typed().toLowerCase() === card.spelling.toLowerCase() &&
      Object.keys(props.store.mistakeSlots()).length === 0
    );
  };

  const lang = () => props.store.language();
  const msg = () => props.store.messages().practice;

  const displayedExampleEn = () => {
    const card = props.store.currentCard();
    if (!card || !card.exampleEn) {
      return "";
    }
    if (showGhostSpelling() || isWordCompleted()) {
      return card.exampleEn;
    }
    return VocabUtils.maskCloze(card.exampleEn, card.spelling);
  };

  const stepBadgeText = () => {
    const step = props.store.effectiveStep();
    if (step === "copy") return msg().stepCopy;
    if (step === "dictation") return msg().stepDictation;
    if (step === "recheck") return msg().stepRecheck;
    return null;
  };

  const fsrsLabel = (state: string) => {
    if (state === "review") return msg().fsrsReview;
    if (state === "learning") return msg().fsrsLearning;
    if (state === "relearning") return msg().fsrsRelearning;
    return msg().fsrsNew;
  };

  const palette = () => getPalette();

  return (
      <View
        style={{
          flex: 1,
        }}
      >
        {props.store.editingWord() && props.store.currentCard() ? (
          <View style={{ flex: 1, paddingHorizontal: 18, paddingVertical: 12 }}>
            <WordEditorModal card={props.store.currentCard()!} store={props.store} />
          </View>
        ) : (
          <View
            testID="practice-card"
            onPress={() => focusTypingInput()}
            style={{
              flex: 1,
              paddingHorizontal: 22,
              paddingVertical: 14,
              justifyContent: "space-between",
              overflow: "hidden",
            }}
          >
          <FeedbackCanvas
            pulse={() => props.store.completionPulse()}
            intensity={() => props.store.settings().effectIntensity}
          />

          {/* Top card meta bar */}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Button
                testID="mode-cycle-btn"
                accessibilityLabel={msg().cycleModeA11y}
                onPress={() => props.store.cyclePracticeMode()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor: palette().surfaceMuted,
                  borderWidth: 1,
                  borderColor: palette().border,
                }}
              >
                <Text testID="active-mode-badge" style={{ fontSize: 11, fontWeight: "600", color: palette().textPrimary }}>
                  {getLocalizedModeMeta(props.store.activeMode(), lang()).label}
                </Text>
                <HintBadge label={compactKey("alt+m")} />
              </Button>
              {props.store.currentCard() ? (
                <View
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 6,
                    backgroundColor: palette().surface,
                    borderWidth: 1,
                    borderColor: palette().border,
                  }}
                >
                  <Text style={{ fontSize: 11, color: palette().textMuted }}>
                    {fsrsLabel(props.store.currentCard()!.fsrsState)}
                  </Text>
                </View>
              ) : null}
              {stepBadgeText() ? (
                <View
                  testID="micro-cycle-badge"
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 3,
                    borderRadius: 6,
                    backgroundColor: palette().amberSoft,
                    borderWidth: 1,
                    borderColor: palette().amber,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: "600", color: palette().amber }}>
                    {stepBadgeText()}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              {badgeVisible() && props.store.completionPulse().label ? (
                <View
                  testID="completion-badge"
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 999,
                    backgroundColor: props.store.completionPulse().isMilestone
                      ? palette().amberSoft
                      : palette().emeraldSoft,
                    borderWidth: 1,
                    borderColor: props.store.completionPulse().isMilestone
                      ? palette().amber
                      : palette().emerald,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "700",
                      color: props.store.completionPulse().isMilestone
                        ? palette().amber
                        : palette().emerald,
                    }}
                  >
                    {props.store.completionPulse().label}
                  </Text>
                </View>
              ) : null}

              <Button
                testID="speak-btn"
                accessibilityLabel={msg().speakA11y}
                onPress={() => void props.store.speakCurrentWord()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor: palette().surface,
                  borderWidth: 1,
                  borderColor: palette().border,
                }}
              >
                <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                  {props.store.settings().accent === "uk" ? msg().accentUk : msg().accentUs}
                </Text>
                <HintBadge label="Tab" />
              </Button>

              <Button
                testID="favorite-btn"
                accessibilityLabel={msg().favoriteA11y}
                onPress={() => props.store.toggleFavoriteCurrent()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor: props.store.currentCard()?.isFavorite
                    ? palette().amberSoft
                    : palette().surface,
                  borderWidth: 1,
                  borderColor: props.store.currentCard()?.isFavorite
                    ? palette().amber
                    : palette().border,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: props.store.currentCard()?.isFavorite
                      ? palette().amber
                      : palette().textSecondary,
                  }}
                >
                  {props.store.currentCard()?.isFavorite ? msg().favorited : msg().favorite}
                </Text>
                <HintBadge label={compactKey("mod+d")} />
              </Button>

              <Button
                testID="edit-word-btn"
                accessibilityLabel={msg().editWordA11y}
                onPress={() => props.store.editingWord.set(true)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                  borderRadius: 6,
                  backgroundColor: palette().surface,
                  borderWidth: 1,
                  borderColor: palette().border,
                }}
              >
                <Text style={{ fontSize: 11, color: palette().textSecondary }}>{msg().edit}</Text>
                <HintBadge label={compactKey("mod+e")} />
              </Button>
            </View>
          </View>

          {/* Main word prompt + letter slots */}
          {props.store.currentCard() ? (
            <View style={{ alignItems: "center", gap: 14, ...cardMotion.style }}>
              {/* Prompt zone */}
              {props.store.activeMode() === "listening" ? (
                <View style={{ alignItems: "center", gap: 6 }}>
                  <Text
                    testID="listening-prompt"
                    style={{ fontSize: 16, fontWeight: "600", color: palette().accent }}
                  >
                    {msg().listeningPrompt}
                  </Text>
                  <Text style={{ fontSize: 12, color: palette().textMuted }}>
                    {props.store.hintUsed()
                      ? `${props.store.currentCard()!.pos} ${resolveWordMeaning(props.store.currentCard()!, lang())}`
                      : msg().listeningSub(
                          props.store.currentCard()!.spelling.length,
                          compactKey("alt+h"),
                        )}
                  </Text>
                </View>
              ) : props.store.activeMode() === "cloze" ? (
                <View style={{ alignItems: "center", gap: 6, paddingHorizontal: 10 }}>
                  <Text
                    testID="cloze-sentence"
                    style={{
                      fontSize: 15,
                      fontWeight: "600",
                      color: palette().textPrimary,
                      textAlign: "center",
                    }}
                  >
                    {isWordCompleted()
                      ? props.store.currentCard()!.exampleEn
                      : VocabUtils.maskCloze(
                          props.store.currentCard()!.exampleEn,
                          props.store.currentCard()!.spelling,
                        )}
                  </Text>
                  {lang() === "zh" && props.store.currentCard()!.exampleZh ? (
                    <Text
                      testID="cloze-translation"
                      style={{ fontSize: 12, color: palette().textSecondary, textAlign: "center" }}
                    >
                      {props.store.currentCard()!.exampleZh}
                    </Text>
                  ) : null}
                  <Text style={{ fontSize: 11, color: palette().textMuted }}>
                    {props.store.currentCard()!.pos} · {resolveWordMeaning(props.store.currentCard()!, lang())}
                  </Text>
                </View>
              ) : (
                <View style={{ alignItems: "center", gap: 6, maxWidth: 600, paddingHorizontal: 8 }}>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 8,
                      maxWidth: 590,
                    }}
                  >
                    {props.store.currentCard()!.pos ? (
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "600",
                          color: palette().accent,
                        }}
                      >
                        {props.store.currentCard()!.pos}
                      </Text>
                    ) : null}
                    <Text
                      testID="word-meaning"
                      style={{
                        fontSize:
                          resolveWordMeaning(props.store.currentCard()!, lang()).length > 34
                            ? 17
                            : 20,
                        fontWeight: "700",
                        color: palette().textPrimary,
                        textAlign: "center",
                        flexShrink: 1,
                      }}
                    >
                      {resolveWordMeaning(props.store.currentCard()!, lang())}
                    </Text>
                  </View>
                  {props.store.settings().showPhonetic ? (
                    <Text testID="word-phonetic" style={{ fontSize: 13, color: palette().textMuted }}>
                      {props.store.settings().accent === "uk"
                        ? props.store.currentCard()!.phoneticUk || props.store.currentCard()!.phoneticUs
                        : props.store.currentCard()!.phoneticUs || props.store.currentCard()!.phoneticUk}
                    </Text>
                  ) : null}
                </View>
              )}

              {/* Character slots + Spring cursor */}
              <View style={{ alignItems: "center", gap: 4 }}>
                <View
                  testID="word-slots"
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: slotMetrics().gap,
                  }}
                >
                  {props.store
                    .currentCard()!
                    .spelling.split("")
                    .map((char, index) => (
                      <CharacterSlot
                        char={char}
                        index={index}
                        slotWidth={slotMetrics().slotWidth}
                        store={props.store}
                        showGhost={showGhostSpelling}
                      />
                    ))}
                </View>

                {/* Spring cursor indicator rail */}
                <View
                  style={{
                    width:
                      slotMetrics().len * slotMetrics().slotWidth +
                      Math.max(0, slotMetrics().len - 1) * slotMetrics().gap,
                    height: 4,
                    position: "relative",
                  }}
                >
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: 20,
                      height: 3,
                      borderRadius: 2,
                      backgroundColor: palette().accent,
                      transform: [{ translateX: cursorX }],
                    }}
                  />
                </View>
              </View>

              {/* Persistent native Input capture rail (subtle frosted whisper pill) */}
              <View
                style={{
                  width: 280,
                  height: 28,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: props.store.imeWarning()
                    ? palette().amber
                    : palette().border,
                  backgroundColor: palette().surface,
                  justifyContent: "center",
                  paddingHorizontal: 14,
                }}
              >
                <Input
                  ref={(node) => {
                    inputRef = node;
                  }}
                  testID="typing-input"
                  accessibilityLabel={msg().typingInputA11y}
                  value={props.store.inputValue()}
                  placeholder={msg().typingPlaceholder}
                  autoFocus
                  caret={false}
                  autoCorrect={false}
                  autoCapitalize="none"
                  onChange={(e) => props.store.handleInputChange(e.value)}
                  onKeyPress={(e) => props.store.handleKeyPress(e.key)}
                  onCompositionChange={(e) =>
                    props.store.handleCompositionChange(e.composing, e.text)
                  }
                  style={{
                    flex: 1,
                    fontSize: 12,
                    color: palette().textMuted,
                    textAlign: "center",
                  }}
                />
              </View>

              {/* IME guard capsule / Wrong key notice / Example sentence */}
              <View style={{ minHeight: 30, alignItems: "center", justifyContent: "center", gap: 2 }}>
                {props.store.imeWarning() || props.store.composing() ? (
                  <View
                    testID="ime-warning-capsule"
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 4,
                      borderRadius: 999,
                      backgroundColor: palette().amberSoft,
                      borderWidth: 1,
                      borderColor: palette().amber,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: palette().amber }}>
                      {props.store.composingText()
                        ? msg().imeWarningWithText(props.store.composingText())
                        : msg().imeWarning}
                    </Text>
                  </View>
                ) : props.store.lastWrongChar() ? (
                  <View
                    testID="wrong-key-pill"
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 3,
                      borderRadius: 999,
                      backgroundColor: palette().dangerSoft,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: palette().danger }}>
                      {msg().wrongKey(props.store.lastWrongChar()!)}
                    </Text>
                  </View>
                ) : props.store.settings().showExample &&
                  props.store.activeMode() !== "listening" &&
                  props.store.activeMode() !== "cloze" &&
                  props.store.currentCard()!.exampleEn ? (
                  <View style={{ alignItems: "center", gap: 2, paddingHorizontal: 12 }}>
                    <Text
                      testID="example-sentence"
                      style={{
                        fontSize: 12,
                        color: palette().textMuted,
                        textAlign: "center",
                      }}
                    >
                      {displayedExampleEn()}
                    </Text>
                    {lang() === "zh" && props.store.currentCard()!.exampleZh ? (
                      <Text
                        testID="example-translation"
                        style={{
                          fontSize: 11,
                          color: palette().textMuted,
                          textAlign: "center",
                        }}
                      >
                        {props.store.currentCard()!.exampleZh}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </View>
          ) : (
            <View
              testID="deck-caught-up-panel"
              style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 24 }}
            >
              {props.store.activeMode() === "mistake" ? (
                <>
                  <Text style={{ fontSize: 16, fontWeight: "600", color: palette().textPrimary }}>
                    {msg().emptyMistakes}
                  </Text>
                  <Button
                    onPress={() => props.store.switchMode("dictation")}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 7,
                      borderRadius: 8,
                      backgroundColor: palette().accent,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>
                      {msg().backToDictation}
                    </Text>
                  </Button>
                </>
              ) : (props.store.activeDeckInfo()?.wordCount ?? 0) > 0 ? (
                <>
                  <Text style={{ fontSize: 16, fontWeight: "700", color: palette().emerald }}>
                    {msg().deckCaughtUpTitle}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12,
                      color: palette().textSecondary,
                      textAlign: "center",
                    }}
                  >
                    {msg().deckCaughtUpDesc(props.store.activeDeckInfo()!.wordCount)}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
                    <Button
                      testID="review-ahead-btn"
                      onPress={() => props.store.startReviewAhead()}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 7,
                        borderRadius: 8,
                        backgroundColor: palette().accent,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>
                        {msg().reviewAheadBtn}
                      </Text>
                    </Button>
                    <Button
                      testID="switch-deck-btn"
                      onPress={() => props.store.openView("decks")}
                      style={{
                        paddingHorizontal: 14,
                        paddingVertical: 7,
                        borderRadius: 8,
                        backgroundColor: palette().surfaceMuted,
                        borderWidth: 1,
                        borderColor: palette().border,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "600", color: palette().textPrimary }}>
                        {msg().switchDeckBtn}
                      </Text>
                    </Button>
                  </View>
                </>
              ) : (
                <>
                  <Text style={{ fontSize: 16, fontWeight: "600", color: palette().textPrimary }}>
                    {msg().emptyDeck}
                  </Text>
                  <Button
                    testID="switch-deck-btn"
                    onPress={() => props.store.openView("decks")}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 7,
                      borderRadius: 8,
                      backgroundColor: palette().accent,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: "#ffffff" }}>
                      {msg().switchDeckBtn}
                    </Text>
                  </Button>
                </>
              )}
            </View>
          )}

          {/* Bottom card status strip: FSRS 1-4 override & inline action hints */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              paddingTop: 10,
              borderTopWidth: 1,
              borderTopColor: palette().border,
            }}
          >
            {props.store.lastReview() ? (
              <View testID="fsrs-override-bar" style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                  {msg().lastReviewPrefix(
                    props.store.lastReview()!.spelling,
                    formatRatingLabel(props.store.lastReview()!.ratingLabel, lang()),
                  )}
                </Text>
                {[1, 2, 3, 4].map((code) => (
                  <Button
                    testID={`fsrs-rate-${code}`}
                    onPress={() => props.store.overrideLastReview(code)}
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 2,
                      borderRadius: 5,
                      backgroundColor:
                        props.store.lastReview()?.ratingCode === code
                          ? palette().accentSoft
                          : palette().surface,
                      borderWidth: 1,
                      borderColor:
                        props.store.lastReview()?.ratingCode === code
                          ? palette().accent
                          : palette().border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: "600",
                        color:
                          props.store.lastReview()?.ratingCode === code
                            ? palette().accent
                            : palette().textMuted,
                      }}
                    >
                      {code}
                    </Text>
                  </Button>
                ))}
              </View>
            ) : (
              <Text style={{ fontSize: 11, color: palette().textMuted }}>
                {msg().queueStatus(
                  props.store.queue().length,
                  Math.round(props.store.session().avgWpm7d),
                )}
              </Text>
            )}

            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Button
                testID="hint-btn"
                onPress={() => props.store.revealHint()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor: palette().surface,
                  borderWidth: 1,
                  borderColor: palette().border,
                }}
              >
                <Text style={{ fontSize: 11, color: palette().textSecondary }}>{msg().hintBtn}</Text>
                <HintBadge label={compactKey("alt+h")} />
              </Button>
              <Button
                testID="skip-btn"
                onPress={() => props.store.skipCurrentWord()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 9,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor: palette().surface,
                  borderWidth: 1,
                  borderColor: palette().border,
                }}
              >
                <Text style={{ fontSize: 11, color: palette().textSecondary }}>{msg().skipBtn}</Text>
                <HintBadge label={compactKey("mod+enter")} />
              </Button>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
