import type { Accessor, DefaultProps } from "@deck.gl/core";
import { ArcLayer, type ArcLayerProps } from "@deck.gl/layers";

/**
 * ArcLayer that draws itself in and carries light along each arc.
 *
 * Every arc gets a start time (seconds on the trace clock). From that moment it is drawn from
 * the source to the target over `drawSeconds`, with a bright head while it grows. Once drawn,
 * a short comet travels along it at a per-arc speed, so busier connections visibly carry more.
 * Both effects are done in the fragment shader from `uv.x` (0 at the source, 1 at the target),
 * so the arc geometry, picking and highlighting of the base layer are untouched.
 */

const uniformBlock = /* glsl */ `\
layout(std140) uniform flowUniforms {
  float clock;
  float reveal;
  float drawSeconds;
  float pulse;
} flow;
`;

const flowUniforms = {
  name: "flow",
  vs: uniformBlock,
  fs: uniformBlock,
  uniformTypes: {
    clock: "f32",
    reveal: "f32",
    drawSeconds: "f32",
    pulse: "f32",
  },
} as const;

const FS_MAIN_END = /* glsl */ `\
  float drawn = clamp((flow.reveal - vFlowStart) / flow.drawSeconds, 0.0, 1.0);
  drawn = 1.0 - pow(1.0 - drawn, 3.0);
  if (drawn <= 0.0 || uv.x > drawn) {
    discard;
  }
  if (picking.isActive < 0.5) {
    float head = drawn < 1.0 ? smoothstep(0.1, 0.0, drawn - uv.x) : 0.0;
    float p = fract(flow.clock * vFlowSpeed + vFlowStart * 0.618);
    float d = p - uv.x;
    float comet = (d >= 0.0 && d < 0.075) ? pow(1.0 - d / 0.075, 2.0) : 0.0;
    float glow = max(head, comet * flow.pulse * step(1.0, drawn));
    fragColor.rgb = mix(fragColor.rgb, vec3(1.0), glow * 0.6);
    fragColor.a = min(1.0, fragColor.a + glow * 0.55);
  }
`;

interface FlowArcProps<D> {
  /** Seconds, free-running: drives the comets. */
  clock?: number;
  /** Seconds on the trace clock: arcs with a start time before it are (being) drawn. */
  reveal?: number;
  drawSeconds?: number;
  /** 0 hides the comets, 1 shows them at full strength. */
  pulse?: number;
  getStartTime?: Accessor<D, number>;
  /** Comet laps per second. */
  getFlowSpeed?: Accessor<D, number>;
}

export type FlowArcLayerProps<D = unknown> = ArcLayerProps<D> & FlowArcProps<D>;

const defaultProps: DefaultProps<FlowArcLayerProps> = {
  clock: 0,
  reveal: 1e6,
  drawSeconds: 0.9,
  pulse: 1,
  getStartTime: { type: "accessor", value: 0 },
  getFlowSpeed: { type: "accessor", value: 0.22 },
};

// biome-ignore lint/complexity/noBannedTypes: mirrors deck.gl's own layer generics
export class FlowArcLayer<D = unknown, ExtraProps extends {} = {}> extends ArcLayer<
  D,
  ExtraProps & Required<FlowArcProps<D>>
> {
  static layerName = "FlowArcLayer";
  static defaultProps = defaultProps;

  getShaders() {
    const shaders = super.getShaders();
    return {
      ...shaders,
      modules: [...shaders.modules, flowUniforms],
      inject: {
        "vs:#decl": `in float instanceFlowStarts;
in float instanceFlowSpeeds;
out float vFlowStart;
out float vFlowSpeed;`,
        "vs:#main-end": `vFlowStart = instanceFlowStarts;
vFlowSpeed = instanceFlowSpeeds;`,
        "fs:#decl": `in float vFlowStart;
in float vFlowSpeed;`,
        "fs:#main-end": FS_MAIN_END,
      },
    };
  }

  initializeState() {
    super.initializeState();
    this.getAttributeManager()?.addInstanced({
      instanceFlowStarts: { size: 1, accessor: "getStartTime", defaultValue: 0 },
      instanceFlowSpeeds: { size: 1, accessor: "getFlowSpeed", defaultValue: 0.22 },
    });
  }

  draw(params: Parameters<ArcLayer<D>["draw"]>[0]) {
    const { clock, reveal, drawSeconds, pulse } = this.props;
    this.state.model?.shaderInputs.setProps({ flow: { clock, reveal, drawSeconds, pulse } });
    super.draw(params);
  }
}
