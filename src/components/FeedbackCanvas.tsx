import {
  Animated,
  Canvas,
  createAnimatedValue,
  Easing,
  effect,
  reduceMotion,
  Shader,
  shadersAvailable,
  signal,
  View,
} from "nsh";
import type { CompletionPulse } from "../store";
import type { EffectIntensity } from "../types";

interface FeedbackCanvasProps {
  pulse: () => CompletionPulse;
  intensity: () => EffectIntensity;
}

const RADIAL_GLOW_WGSL = `
struct Uniforms {
  progress: f32,
  strength: f32,
  is_gold: f32,
  _pad: f32,
};

fn shade(uv: vec2f) -> vec4f {
  let p = uniforms.progress;
  if (p <= 0.001 || p >= 0.999 || uniforms.strength <= 0.001) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  let center = vec2f(0.5, 0.56);
  let delta = (uv - center) * vec2f(1.35, 1.0);
  let dist = length(delta);
  let radius = 0.08 + p * 0.78;
  let ring = exp(-pow((dist - radius) * 9.5, 2.0));
  let core = exp(-dist * 4.2) * (1.0 - p);
  let fade = sin(p * 3.14159265) * (1.0 - p * 0.35);
  let alpha = clamp((ring * 0.42 + core * 0.28) * fade * uniforms.strength, 0.0, 0.45);
  let emerald = vec3f(0.18, 0.84, 0.60);
  let gold = vec3f(0.98, 0.75, 0.22);
  let color = mix(emerald, gold, uniforms.is_gold);
  return vec4f(color, alpha);
}
`;

interface ParticleSeed {
  angle: number;
  speed: number;
  size: number;
  hue: string;
}

const PARTICLE_SEEDS: ParticleSeed[] = Array.from({ length: 18 }, (_, idx) => {
  const angle = (Math.PI * 2 * idx) / 18 + (idx % 3) * 0.08;
  const speed = 46 + (idx % 5) * 18;
  const size = 2.2 + (idx % 3) * 1.1;
  const palette = ["#34d399", "#fbbf24", "#60a5fa", "#a7f3d0", "#fde68a"];
  return { angle, speed, size, hue: palette[idx % palette.length] };
});

export function FeedbackCanvas(props: FeedbackCanvasProps) {
  const glowProgress = createAnimatedValue(0);
  const particleProgress = createAnimatedValue(0);
  const isGold = signal(0);
  const activeGlow = signal(false);
  const activeParticles = signal(false);
  let lastSeq = 0;

  effect(() => {
    const current = props.pulse();
    if (current.seq === 0 || current.seq === lastSeq) {
      return;
    }
    lastSeq = current.seq;
    const level = props.intensity();
    if (reduceMotion() || level === "minimal") {
      return;
    }

    isGold.set(current.isMilestone || current.goalReached ? 1 : 0);
    activeGlow.set(true);
    glowProgress.set(0);
    Animated.timing(glowProgress, {
      toValue: 1,
      duration: level === "soft" ? 260 : 340,
      easing: Easing.out(Easing.cubic),
    })
      .start()
      .then(() => {
        activeGlow.set(false);
        glowProgress.set(0);
      });

    if (current.isMilestone || current.goalReached) {
      activeParticles.set(true);
      particleProgress.set(0);
      Animated.timing(particleProgress, {
        toValue: 1,
        duration: 540,
        easing: Easing.out(Easing.quad),
      })
        .start()
        .then(() => {
          activeParticles.set(false);
          particleProgress.set(0);
        });
    }
  });

  const strength = () => {
    const level = props.intensity();
    if (reduceMotion() || level === "minimal") return 0;
    return level === "soft" ? 0.55 : 0.95;
  };

  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        pointerEvents: "none",
        overflow: "hidden",
        borderRadius: 14,
      }}
    >
      {shadersAvailable() ? (
        <Shader
          source={RADIAL_GLOW_WGSL}
          uniforms={{
            progress: glowProgress,
            strength: strength(),
            is_gold: isGold(),
            _pad: 0,
          }}
          paused={!activeGlow()}
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
          }}
        />
      ) : activeGlow() ? (
        <Canvas
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
          }}
          draw={(cx, size) => {
            const centerX = size.width * 0.5;
            const centerY = size.height * 0.54;
            const maxR = Math.min(size.width, size.height) * 0.48;
            const r = glowProgress.interpolate({
              inputRange: [0, 1],
              outputRange: [18, maxR],
            });
            const alpha = glowProgress.interpolate({
              inputRange: [0, 0.35, 1],
              outputRange: [0.02, 0.28 * strength(), 0],
            });
            cx.clearRect(0, 0, size.width, size.height);
            cx.globalAlpha = alpha;
            cx.strokeStyle = isGold() > 0.5 ? "#fbbf24" : "#34d399";
            cx.lineWidth = 6;
            cx.beginPath();
            cx.arc(centerX, centerY, r, 0, Math.PI * 2);
            cx.stroke();
          }}
        />
      ) : null}

      {activeParticles() ? (
        <Canvas
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
          }}
          draw={(cx, size) => {
            const originX = size.width * 0.5;
            const originY = size.height * 0.45;
            const alpha = particleProgress.interpolate({
              inputRange: [0, 0.25, 1],
              outputRange: [0, 0.9, 0],
            });
            cx.clearRect(0, 0, size.width, size.height);
            cx.globalAlpha = alpha;
            for (const seed of PARTICLE_SEEDS) {
              const dx = Math.cos(seed.angle) * seed.speed;
              const dy = Math.sin(seed.angle) * seed.speed - 14;
              const px = particleProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [originX, originX + dx],
              });
              const py = particleProgress.interpolate({
                inputRange: [0, 1],
                outputRange: [originY, originY + dy],
              });
              cx.fillStyle = seed.hue;
              cx.beginPath();
              cx.arc(px, py, seed.size, 0, Math.PI * 2);
              cx.fill();
            }
          }}
        />
      ) : null}
    </View>
  );
}
